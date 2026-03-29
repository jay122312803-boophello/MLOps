import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List
from sqlalchemy import func, delete as sa_delete

from app.db.database import get_session
from app.db.models import TestSuite, TargetConfig, EvalRun, TraceSnapshot, GoldenQA, ParseRun
from app.schemas import EvalRunCreate, ParseRunCreate
from app.tasks import run_evaluation
from app.target_capabilities import resolve_target_capability

router = APIRouter()

@router.post("/evals/run")
def start_eval(body: EvalRunCreate, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")

    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    adapter_type = schema.get("adapter_type")
    internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
    if adapter_type == "internal_v1":
        management_url = internal_cfg.get("management_url") or schema.get("management_url")
        inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
        if not management_url or not inference_url:
            raise HTTPException(status_code=400, detail="内部系统适配器缺少管理服务地址或推理服务地址")
        query_e2e_api = {"url": f"{str(inference_url).rstrip('/')}/api/v1/qa/chat_v2"}
        retrieve_only_api = {"url": None}
        generate_only_api = {"url": None}
        create_sandbox_api = {"url": f"{str(management_url).rstrip('/')}/web/knowledgeSpace/add"}
    else:
        query_e2e_api = resolve_target_capability(target, "inference", "query_e2e", required=False)
        retrieve_only_api = resolve_target_capability(target, "inference", "retrieve_only", required=False)
        generate_only_api = resolve_target_capability(target, "inference", "generate_only", required=False)
        if not query_e2e_api["url"] and not (retrieve_only_api["url"] and generate_only_api["url"]):
            raise HTTPException(status_code=400, detail="当前目标环境未配置可用的推理链路接口（query_e2e 或 retrieve_only+generate_only）")

        create_sandbox_api = resolve_target_capability(target, "ingestion", "create_sandbox", required=False)
        if (not body.target_system_version or body.target_system_version == 'new') and not create_sandbox_api["url"]:
            raise HTTPException(status_code=400, detail="当前目标环境未配置独立的[ingestion.create_sandbox]接口")

    if not body.target_system_version or body.target_system_version == 'new':
        body.target_system_version = f"kb_{uuid.uuid4().hex[:8]}"
        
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
            "adapter_type": adapter_type or "generic",
            "ingestion": {
                "create_sandbox": create_sandbox_api["url"],
            },
            "inference": {
                "query_e2e": query_e2e_api["url"],
                "retrieve_only": retrieve_only_api["url"],
                "generate_only": generate_only_api["url"],
            },
            "endpoints": {
                "management_url": internal_cfg.get("management_url") if adapter_type == "internal_v1" else None,
                "inference_url": internal_cfg.get("inference_url") if adapter_type == "internal_v1" else None,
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
    snapshots_done = int(
        session.exec(
            select(func.count()).select_from(TraceSnapshot).where(TraceSnapshot.run_id == run.id)
        ).first()
        or 0
    )
    qa_total = int(
        session.exec(
            select(func.count()).select_from(GoldenQA).where(GoldenQA.suite_id == run.suite_id)
        ).first()
        or 0
    )
    setup_status = "done" if run.status in {"RUNNING", "COMPLETED"} else ("failed" if run.status == "FAILED" else "waiting")
    eval_status = "waiting"
    if run.status == "RUNNING":
        eval_status = "running"
    elif run.status == "COMPLETED":
        eval_status = "done"
    elif run.status == "FAILED":
        eval_status = "failed"
    teardown_status = "done" if run.status == "COMPLETED" else ("failed" if run.status == "FAILED" else "waiting")
    progress = [
        {"key": "setup", "title": "环境初始化", "status": setup_status, "logs": [], "duration_seconds": 0},
        {"key": "evaluate", "title": f"执行问答评测 ({snapshots_done}/{qa_total})", "status": eval_status, "logs": [], "duration_seconds": 0},
        {"key": "teardown", "title": "收尾清理", "status": teardown_status, "logs": [], "duration_seconds": 0},
    ]
    return {
        "run_id": run.run_id,
        "status": run.status,
        "target_system_version": run.target_system_version,
        "steps": progress,
        "non_db_materials": {},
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
    total_queries = raw_total_queries
    evaluated = int(
        session.exec(
            select(func.count()).select_from(TraceSnapshot).where(TraceSnapshot.run_id == run.id)
        ).first()
        or 0
    )
    evaluated = min(evaluated, total_queries)
    success = evaluated if run.status == "COMPLETED" else 0
    hallucination = evaluated - success
    missed = max(0, total_queries - evaluated)
    distribution = {"success": success, "hallucination": hallucination, "missed": missed}
    progress_ratio = (evaluated / total_queries) if total_queries > 0 else 0
    if run.status == "COMPLETED":
        progress_ratio = 1
    return {
        "run_id": run.run_id,
        "status": run.status,
        "total_queries": total_queries,
        "evaluated_queries": evaluated,
        "distribution": distribution,
        "score_progress": int(progress_ratio * 100),
    }

@router.get("/parse-runs")
def get_parse_runs(session: Session = Depends(get_session)):
    return session.exec(select(ParseRun).order_by(ParseRun.created_at.desc())).all()

@router.post("/parse-runs")
def create_parse_run(body: ParseRunCreate, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")

    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    adapter_type = schema.get("adapter_type")
    internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
    if adapter_type == "internal_v1":
        management_url = internal_cfg.get("management_url") or schema.get("management_url")
        inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
        if not management_url or not inference_url:
            raise HTTPException(status_code=400, detail="内部系统适配器缺少管理服务地址或推理服务地址")
        upload_file_api = {"url": f"{str(management_url).rstrip('/')}/web/knowledgeSpace/fileUpload"}
        trigger_vectorize_api = {"url": f"{str(management_url).rstrip('/')}/web/knowledgeSpace/publishFile"}
        parse_status_api = {"url": f"{str(management_url).rstrip('/')}/web/knowledgeSpace/getFileList"}
    else:
        upload_file_api = resolve_target_capability(target, "ingestion", "upload_file", required=True)
        trigger_vectorize_api = resolve_target_capability(target, "ingestion", "trigger_vectorize", required=False)
        parse_status_api = resolve_target_capability(target, "ingestion", "parse_status", required=False)

    new_run = ParseRun(
        suite_id=body.suite_id,
        target_id=body.target_id,
        status="RUNNING",
        doc_count=0,
        chunk_count=0,
        duration=0,
        api_plan={
            "adapter_type": adapter_type or "generic",
            "ingestion": {
                "upload_file": upload_file_api["url"],
                "trigger_vectorize": trigger_vectorize_api["url"],
                "parse_status": parse_status_api["url"],
            },
            "endpoints": {
                "management_url": internal_cfg.get("management_url") if adapter_type == "internal_v1" else None,
                "inference_url": internal_cfg.get("inference_url") if adapter_type == "internal_v1" else None,
            },
        },
    )
    session.add(new_run)
    session.commit()
    session.refresh(new_run)
    return new_run

@router.delete("/parse-runs/{run_id}")
def delete_parse_run(run_id: str, session: Session = Depends(get_session)):
    run = session.get(ParseRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="parse run not found")
    session.delete(run)
    session.commit()
    return {"ok": True}
