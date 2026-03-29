import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List
from datetime import datetime, timezone
import json
from pathlib import Path
from sqlalchemy import func, delete as sa_delete

from app.db.database import get_session
from app.db.models import TestSuite, TargetConfig, EvalRun, TraceSnapshot, GoldenQA
from app.schemas import EvalRunCreate, ParseRunCreate
from app.tasks import run_evaluation
from app.api.sandboxes import MOCK_SANDBOXES
from app.target_capabilities import resolve_target_capability

router = APIRouter()

PROCESS_FILE = Path(__file__).parent.parent / "static" / "eval_process_template.json"
PARSE_RUNS = [
    {
        "id": "parse_mock_881",
        "suite_id": "suite_1",
        "target_id": "target_1",
        "status": "COMPLETED",
        "doc_count": 5,
        "chunk_count": 124,
        "duration": 45,
        "created_at": "2026-03-29T10:15:00Z"
    }
]

def load_process_payload() -> dict:
    with PROCESS_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)

def calc_live_distribution(total: int, done: int) -> dict:
    if done <= 0:
        return {"success": 0, "hallucination": 0, "missed": 0}
    if done == 1:
        return {"success": 1, "hallucination": 0, "missed": 0}
    success = int(done * 0.72)
    hallucination = int(done * 0.16)
    missed = done - success - hallucination
    if success + hallucination + missed > total:
        overflow = success + hallucination + missed - total
        missed = max(0, missed - overflow)
    return {"success": success, "hallucination": hallucination, "missed": missed}

@router.post("/evals/run")
def start_eval(body: EvalRunCreate, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")

    query_e2e_api = resolve_target_capability(target, "inference", "query_e2e", required=False)
    retrieve_only_api = resolve_target_capability(target, "inference", "retrieve_only", required=False)
    generate_only_api = resolve_target_capability(target, "inference", "generate_only", required=False)
    if not query_e2e_api["url"] and not (retrieve_only_api["url"] and generate_only_api["url"]):
        raise HTTPException(status_code=400, detail="当前目标环境未配置可用的推理链路接口（query_e2e 或 retrieve_only+generate_only）")

    create_sandbox_api = resolve_target_capability(target, "ingestion", "create_sandbox", required=False)
    if (not body.target_system_version or body.target_system_version == 'new') and not create_sandbox_api["url"]:
        raise HTTPException(status_code=400, detail="当前目标环境未配置独立的[ingestion.create_sandbox]接口")

    if not body.target_system_version or body.target_system_version == 'new':
        new_sb_id = f"kb_mock_{uuid.uuid4().hex[:4]}"
        new_sb = {
            "id": new_sb_id,
            "target_id": body.target_id,
            "suite_id": body.suite_id,
            "created_at": datetime.now(timezone.utc).isoformat(),
            "status": "indexing"
        }
        MOCK_SANDBOXES.insert(0, new_sb)
        body.target_system_version = new_sb_id
        
    run = EvalRun(
        suite_id=body.suite_id,
        target_id=body.target_id,
        target_system_version=body.target_system_version,
    )
    session.add(run)
    session.commit()
    session.refresh(run)
    task = run_evaluation.delay(run.id, body.suite_id, body.target_id)
    return {
        "message": "Evaluation started",
        "run_id": run.id,
        "task_id": task.id,
        "api_plan": {
            "ingestion": {
                "create_sandbox": create_sandbox_api["url"],
            },
            "inference": {
                "query_e2e": query_e2e_api["url"],
                "retrieve_only": retrieve_only_api["url"],
                "generate_only": generate_only_api["url"],
            },
        },
    }

@router.get("/evals/runs", response_model=List[EvalRun])
def get_eval_runs(session: Session = Depends(get_session)):
    return session.exec(select(EvalRun).order_by(EvalRun.created_at.desc())).all()

@router.get("/evals/runs/{run_id}/snapshots", response_model=List[TraceSnapshot])
def get_run_snapshots(run_id: str, session: Session = Depends(get_session)):
    return session.exec(select(TraceSnapshot).where(TraceSnapshot.run_id == run_id)).all()

@router.delete("/evals/runs/{run_id}")
def delete_eval_run(run_id: str, session: Session = Depends(get_session)):
    run = session.get(EvalRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="run not found")
    session.exec(sa_delete(TraceSnapshot).where(TraceSnapshot.run_id == run_id))
    session.flush()
    session.delete(run)
    session.commit()
    return {"ok": True}

@router.get("/evals/runs/{run_id}/process")
def get_eval_process(run_id: str, session: Session = Depends(get_session)):
    run = session.get(EvalRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="run not found")
    process_payload = load_process_payload()
    steps = process_payload.get("steps", [])
    now = datetime.now(timezone.utc)
    elapsed = 0.0
    if run.started_at:
        elapsed = max(0.0, (now - run.started_at.replace(tzinfo=timezone.utc)).total_seconds())
    progress = []
    consumed = 0.0
    for idx, step in enumerate(steps):
        duration = float(step.get("duration_seconds", 1))
        status = "waiting"
        if run.status == "COMPLETED":
            status = "done"
        elif run.status == "FAILED":
            status = "done" if idx < 2 else ("failed" if idx == 2 else "waiting")
        elif run.status == "RUNNING":
            if elapsed >= consumed + duration:
                status = "done"
            elif elapsed >= consumed:
                status = "running"
            else:
                status = "waiting"
        progress.append(
            {
                "key": step.get("key"),
                "title": step.get("title"),
                "status": status,
                "logs": step.get("logs", []),
                "duration_seconds": duration,
            }
        )
        consumed += duration
    return {
        "run_id": run.run_id,
        "status": run.status,
        "target_system_version": run.target_system_version,
        "steps": progress,
        "non_db_materials": process_payload.get("non_db_materials", {}),
        "error_message": run.error_message,
    }

@router.get("/evals/runs/{run_id}/live-metrics")
def get_eval_live_metrics(run_id: str, session: Session = Depends(get_session)):
    run = session.get(EvalRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="run not found")
    raw_total_queries = int(
        session.exec(
            select(func.count()).select_from(GoldenQA).where(GoldenQA.suite_id == run.suite_id)
        ).first()
        or 0
    )
    total_queries = max(raw_total_queries, 100)
    process_payload = load_process_payload()
    steps = process_payload.get("steps", [])
    total_duration = sum(float(step.get("duration_seconds", 1)) for step in steps) or 1.0
    now = datetime.now(timezone.utc)
    elapsed = 0.0
    if run.started_at:
        elapsed = max(0.0, (now - run.started_at.replace(tzinfo=timezone.utc)).total_seconds())
    progress_ratio = min(1.0, elapsed / total_duration)
    if run.status == "COMPLETED":
        progress_ratio = 1.0
    elif run.status == "FAILED":
        progress_ratio = min(progress_ratio, 0.86)
    evaluated = int(total_queries * progress_ratio)
    if run.status == "COMPLETED":
        evaluated = total_queries
    distribution = calc_live_distribution(total_queries, evaluated)
    return {
        "run_id": run.run_id,
        "status": run.status,
        "total_queries": total_queries,
        "evaluated_queries": evaluated,
        "distribution": distribution,
        "score_progress": int(progress_ratio * 100),
    }

@router.get("/parse-runs")
def get_parse_runs():
    return PARSE_RUNS

@router.post("/parse-runs")
def create_parse_run(body: ParseRunCreate, session: Session = Depends(get_session)):
    import uuid
    from datetime import datetime, timezone

    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")

    upload_file_api = resolve_target_capability(target, "ingestion", "upload_file", required=True)
    trigger_vectorize_api = resolve_target_capability(target, "ingestion", "trigger_vectorize", required=False)
    parse_status_api = resolve_target_capability(target, "ingestion", "parse_status", required=False)

    new_run = {
        "id": f"parse_{uuid.uuid4().hex[:8]}",
        "suite_id": body.suite_id,
        "target_id": body.target_id,
        "status": "RUNNING",
        "doc_count": 0,
        "chunk_count": 0,
        "duration": 0,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "api_plan": {
            "ingestion": {
                "upload_file": upload_file_api["url"],
                "trigger_vectorize": trigger_vectorize_api["url"],
                "parse_status": parse_status_api["url"],
            }
        }
    }
    PARSE_RUNS.insert(0, new_run)
    return new_run

@router.delete("/parse-runs/{run_id}")
def delete_parse_run(run_id: str):
    for idx, run in enumerate(PARSE_RUNS):
        if run["id"] == run_id:
            PARSE_RUNS.pop(idx)
            return {"ok": True}
    raise HTTPException(status_code=404, detail="parse run not found")
