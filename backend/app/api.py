import uuid
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlmodel import Session, select
from typing import List, Optional, Any
from datetime import datetime, timezone
import json
from pathlib import Path
from sqlalchemy import func
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from urllib.error import URLError, HTTPError
from .database import get_session
from .models import TestSuite, GoldenQA, TargetConfig, EvalRun, TraceSnapshot
from .tasks import run_evaluation

router = APIRouter()
PROCESS_FILE = Path(__file__).parent / "static" / "eval_process_template.json"

MOCK_SANDBOXES = []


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


class TestSuiteCreate(BaseModel):
    name: str
    description: Optional[str] = None


class GoldenQACreate(BaseModel):
    suite_id: str
    query: str
    expected_answer: str
    reference_context: Optional[str] = None


class GoldenQAUpdate(BaseModel):
    query: str
    expected_answer: str
    reference_context: Optional[str] = None


class TargetConfigCreate(BaseModel):
    name: str
    api_url: str
    auth_token: Optional[str] = None
    schema_mapping: dict[str, Any] = {}


class TargetConfigUpdate(BaseModel):
    name: str
    api_url: str
    auth_token: Optional[str] = None
    schema_mapping: dict[str, Any] = {}


class EvalRunCreate(BaseModel):
    suite_id: str
    target_id: str
    target_system_version: Optional[str] = None


@router.post("/suites/", response_model=TestSuite)
def create_suite(body: TestSuiteCreate, session: Session = Depends(get_session)):
    suite = TestSuite(name=body.name, description=body.description)
    session.add(suite)
    session.commit()
    session.refresh(suite)
    return suite

@router.get("/suites/", response_model=List[TestSuite])
def get_suites(session: Session = Depends(get_session)):
    return session.exec(select(TestSuite)).all()


@router.post("/golden_qa/", response_model=GoldenQA)
def create_golden_qa(body: GoldenQACreate, session: Session = Depends(get_session)):
    qa = GoldenQA(
        suite_id=body.suite_id,
        query=body.query,
        expected_answer=body.expected_answer,
        reference_context=body.reference_context
    )
    session.add(qa)
    session.commit()
    session.refresh(qa)
    return qa

@router.get("/suites/{suite_id}/golden_qa", response_model=List[GoldenQA])
def get_suite_qas(suite_id: str, session: Session = Depends(get_session)):
    return session.exec(select(GoldenQA).where(GoldenQA.suite_id == suite_id)).all()


# --- Mock Endpoints for New Features ---

@router.get("/suites/{suite_id}/docs")
def get_suite_docs(suite_id: str):
    """Mock endpoint for suite documents"""
    return [
        {
            "id": f"doc-{suite_id}-1",
            "filename": "mock_document_a.pdf",
            "size": "2.4 MB",
            "uploaded_at": "2026-03-29T10:00:00Z"
        },
        {
            "id": f"doc-{suite_id}-2",
            "filename": "mock_document_b.docx",
            "size": "1.1 MB",
            "uploaded_at": "2026-03-29T10:05:00Z"
        }
    ]

@router.get("/sandboxes")
def get_sandboxes(session: Session = Depends(get_session)):
    """Mock endpoint for sandboxes"""
    global MOCK_SANDBOXES
    
    if not MOCK_SANDBOXES:
        suites = session.exec(select(TestSuite)).all()
        targets = session.exec(select(TargetConfig)).all()
        
        suite_id = suites[0].id if suites else "suite_1"
        target_id = targets[0].id if targets else "target_1"
        
        MOCK_SANDBOXES = [
            {
                "id": "kb_mock_991",
                "target_id": target_id,
                "suite_id": suite_id,
                "created_at": "2026-03-29T10:00:00Z",
                "status": "alive"
            },
            {
                "id": "kb_mock_992",
                "target_id": targets[1].id if len(targets) > 1 else target_id,
                "suite_id": suites[1].id if len(suites) > 1 else suite_id,
                "created_at": "2026-03-29T11:30:00Z",
                "status": "indexing"
            },
            {
                "id": "kb_mock_993",
                "target_id": target_id,
                "suite_id": suites[2].id if len(suites) > 2 else suite_id,
                "created_at": "2026-03-28T10:00:00Z",
                "status": "error"
            },
            {
                "id": "kb_mock_994",
                "target_id": targets[1].id if len(targets) > 1 else target_id,
                "suite_id": suites[1].id if len(suites) > 1 else suite_id,
                "created_at": "2026-03-28T15:30:00Z",
                "status": "destroyed"
            }
        ]
        
    return MOCK_SANDBOXES

@router.delete("/sandboxes/{sandbox_id}")
def delete_sandbox(sandbox_id: str):
    """Mock endpoint for deleting a sandbox"""
    global MOCK_SANDBOXES
    for sb in MOCK_SANDBOXES:
        if sb["id"] == sandbox_id:
            sb["status"] = "destroyed"
            break
    return {"ok": True, "message": f"Sandbox {sandbox_id} deleted"}

class ParseRunCreate(BaseModel):
    suite_id: str
    target_id: str

@router.get("/parse-runs")
def get_parse_runs():
    """Mock endpoint for parsing runs"""
    return [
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

@router.post("/parse-runs")
def create_parse_run(body: ParseRunCreate):
    """Mock endpoint for starting a parsing run"""
    import uuid
    from datetime import datetime, timezone
    return {
        "id": f"parse_{uuid.uuid4().hex[:8]}",
        "suite_id": body.suite_id,
        "target_id": body.target_id,
        "status": "RUNNING",
        "doc_count": 0,
        "chunk_count": 0,
        "duration": 0,
        "created_at": datetime.now(timezone.utc).isoformat()
    }

# ---------------------------------------


@router.put("/golden_qa/{qa_id}", response_model=GoldenQA)
def update_golden_qa(qa_id: str, body: GoldenQAUpdate, session: Session = Depends(get_session)):
    qa = session.get(GoldenQA, qa_id)
    if not qa:
        raise HTTPException(status_code=404, detail="golden qa not found")
    qa.query = body.query
    qa.expected_answer = body.expected_answer
    if body.reference_context is not None:
        qa.reference_context = body.reference_context
    session.add(qa)
    session.commit()
    session.refresh(qa)
    return qa


@router.delete("/golden_qa/{qa_id}")
def delete_golden_qa(qa_id: str, session: Session = Depends(get_session)):
    qa = session.get(GoldenQA, qa_id)
    if not qa:
        raise HTTPException(status_code=404, detail="golden qa not found")
    session.delete(qa)
    session.commit()
    return {"ok": True}


@router.post("/targets/", response_model=TargetConfig)
def create_target(body: TargetConfigCreate, session: Session = Depends(get_session)):
    target = TargetConfig(
        name=body.name,
        api_url=body.api_url,
        auth_token=body.auth_token,
        schema_mapping=body.schema_mapping,
    )
    session.add(target)
    session.commit()
    session.refresh(target)
    return target

@router.get("/targets/", response_model=List[TargetConfig])
def get_targets(session: Session = Depends(get_session)):
    return session.exec(select(TargetConfig)).all()


@router.put("/targets/{target_id}", response_model=TargetConfig)
def update_target(target_id: str, body: TargetConfigUpdate, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    target.name = body.name
    target.api_url = body.api_url
    target.auth_token = body.auth_token
    target.schema_mapping = body.schema_mapping
    session.add(target)
    session.commit()
    session.refresh(target)
    return target


@router.delete("/targets/{target_id}")
def delete_target(target_id: str, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    used_count = int(
        session.exec(select(func.count()).select_from(EvalRun).where(EvalRun.target_id == target_id)).first()
        or 0
    )
    if used_count > 0:
        raise HTTPException(status_code=409, detail="target has related evaluation runs")
    session.delete(target)
    session.commit()
    return {"ok": True}


@router.post("/targets/{target_id}/ping")
def ping_target(target_id: str, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    parsed = urlparse(target.api_url)
    if parsed.scheme not in {"http", "https"} or not parsed.netloc:
        raise HTTPException(status_code=400, detail="invalid target api url")
    try:
        req = Request(target.api_url, method="HEAD")
        with urlopen(req, timeout=4) as resp:
            status_code = resp.getcode() or 200
    except HTTPError as exc:
        if exc.code in {405, 501}:
            try:
                req = Request(target.api_url, method="GET")
                with urlopen(req, timeout=4) as resp:
                    status_code = resp.getcode() or 200
            except Exception as err:
                raise HTTPException(status_code=502, detail=f"ping failed: {err}") from err
        else:
            raise HTTPException(status_code=502, detail=f"ping failed: {exc}") from exc
    except URLError as exc:
        raise HTTPException(status_code=502, detail=f"ping failed: {exc.reason}") from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"ping failed: {exc}") from exc
    return {"ok": True, "status_code": status_code}


@router.post("/evals/run")
def start_eval(body: EvalRunCreate, session: Session = Depends(get_session)):
    global MOCK_SANDBOXES
    
    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")
        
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
    return {"message": "Evaluation started", "run_id": run.id, "task_id": task.id}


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
    snapshots = session.exec(select(TraceSnapshot).where(TraceSnapshot.run_id == run_id)).all()
    for snapshot in snapshots:
        session.delete(snapshot)
    session.delete(run)
    session.commit()
    return {"ok": True}


@router.get("/assets/bootstrap")
def get_assets_bootstrap(session: Session = Depends(get_session)):
    suites = session.exec(select(TestSuite)).all()
    targets = session.exec(select(TargetConfig)).all()
    qas = session.exec(select(GoldenQA)).all()
    process_payload = load_process_payload()
    qa_count_map: dict[str, int] = {}
    for qa in qas:
        qa_count_map[qa.suite_id] = qa_count_map.get(qa.suite_id, 0) + 1
    suite_cards = [
        {
            "id": suite.id,
            "name": suite.name,
            "description": suite.description,
            "qa_count": qa_count_map.get(suite.id, 0),
            "created_at": suite.created_at,
        }
        for suite in suites
    ]
    return {
        "suite_cards": suite_cards,
        "targets": targets,
        "non_db_materials": process_payload.get("non_db_materials", {}),
    }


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
