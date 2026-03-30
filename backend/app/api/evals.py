import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List
from sqlalchemy import func, delete as sa_delete

from app.core.database import get_session
from app.models.domain import TestSuite, TargetConfig, EvalRun, TraceSnapshot, GoldenQA
from app.schemas.domain import EvalRunCreate
from app.tasks import run_evaluation
from app.utils.target_capabilities import resolve_target_capability

router = APIRouter()

@router.post("/evals/run")
def start_eval(body: EvalRunCreate, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, body.suite_id)
    target = session.get(TargetConfig, body.target_id)
    if not suite or not target:
        raise HTTPException(status_code=404, detail="suite or target not found")

    if not body.target_system_version or body.target_system_version == 'new':
        raise HTTPException(status_code=400, detail="必须提供有效的评测沙箱 spaceId (不再支持新建临时沙箱)")

    from app.models.domain import Sandbox
    sandbox = session.exec(select(Sandbox).where(Sandbox.space_id == body.target_system_version)).first()
    if not sandbox or sandbox.status != "ACTIVE":
        raise HTTPException(status_code=400, detail=f"所选沙箱 {body.target_system_version} 不存在或不可用")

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
    else:
        query_e2e_api = resolve_target_capability(target, "inference", "query_e2e", required=False)
        retrieve_only_api = resolve_target_capability(target, "inference", "retrieve_only", required=False)
        generate_only_api = resolve_target_capability(target, "inference", "generate_only", required=False)
        if not query_e2e_api["url"] and not (retrieve_only_api["url"] and generate_only_api["url"]):
            raise HTTPException(status_code=400, detail="当前目标环境未配置可用的推理链路接口（query_e2e 或 retrieve_only+generate_only）")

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

@router.post("/evals/runs/{run_id}/retry")
def retry_eval_run(run_id: str, session: Session = Depends(get_session)):
    run = session.get(EvalRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="run not found")
    
    # Reset status
    run.status = "PENDING"
    run.error_message = None
    
    # Delete old snapshots
    session.exec(sa_delete(TraceSnapshot).where(TraceSnapshot.run_id == run_id))
    
    session.add(run)
    session.commit()
    session.refresh(run)
    
    task = run_evaluation.delay(run.id, run.suite_id, run.target_id)
    return {
        "ok": True,
        "run_id": run.id,
        "task_id": task.id
    }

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
        {"key": "init", "title": "沙箱连通性检查", "status": setup_status, "logs": [], "duration_seconds": 0},
        {"key": "evaluate", "title": f"执行问答评测 ({snapshots_done}/{qa_total})", "status": eval_status, "logs": [], "duration_seconds": 0},
        {"key": "cleanup", "title": "报告生成与入库", "status": teardown_status, "logs": [], "duration_seconds": 0},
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
