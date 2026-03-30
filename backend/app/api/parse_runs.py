from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import Session, select
from sqlalchemy import func

from app.core.database import get_session
from app.models.domain import TestSuite, TargetConfig, ParseRun, TestDocument
from app.schemas.domain import ParseRunCreate
from app.tasks import run_parse_pipeline
from app.utils.target_capabilities import resolve_target_capability
from app.services.parse_service import build_parse_process_steps, execute_parse_step_logic

router = APIRouter()

class ParseExecuteStepBody(BaseModel):
    step_key: str
    context: dict = {}
    overrides: dict = {}
    preview: bool = False
    override_body: dict | None = None

@router.get("/parse-runs")
def get_parse_runs(session: Session = Depends(get_session)):
    runs = session.exec(select(ParseRun).order_by(ParseRun.created_at.desc())).all()
    suite_map = {item.id: item.name for item in session.exec(select(TestSuite)).all()}
    target_map = {item.id: item.name for item in session.exec(select(TargetConfig)).all()}
    return [
        {
            "id": run.id,
            "suite_id": run.suite_id,
            "suite_name": suite_map.get(run.suite_id),
            "target_id": run.target_id,
            "target_name": target_map.get(run.target_id),
            "status": run.status,
            "doc_count": run.doc_count,
            "chunk_count": run.chunk_count,
            "duration": run.duration,
            "created_at": run.created_at.isoformat() if run.created_at else None,
            "api_plan": run.api_plan,
        }
        for run in runs
    ]

@router.post("/parse-runs")
def create_parse_run(body: ParseRunCreate, background: bool = Query(False), session: Session = Depends(get_session)):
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

    docs_count = int(
        session.exec(
            select(func.count()).select_from(TestDocument).where(TestDocument.suite_id == body.suite_id)
        ).first()
        or 0
    )

    new_run = ParseRun(
        suite_id=body.suite_id,
        target_id=body.target_id,
        status="RUNNING",
        doc_count=docs_count,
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
            "process_steps": build_parse_process_steps(
                adapter_type or "generic",
                upload_file_api["url"],
                trigger_vectorize_api["url"],
                parse_status_api["url"],
                internal_cfg.get("management_url") if adapter_type == "internal_v1" else None,
                internal_cfg.get("inference_url") if adapter_type == "internal_v1" else None,
            ),
        },
    )
    session.add(new_run)
    session.commit()
    session.refresh(new_run)
    task_id = None
    if background:
        task = run_parse_pipeline.delay(new_run.id)
        task_id = task.id
    return {
        "id": new_run.id,
        "suite_id": new_run.suite_id,
        "suite_name": suite.name,
        "target_id": new_run.target_id,
        "target_name": target.name,
        "status": new_run.status,
        "doc_count": new_run.doc_count,
        "chunk_count": new_run.chunk_count,
        "duration": new_run.duration,
        "created_at": new_run.created_at.isoformat() if new_run.created_at else None,
        "api_plan": new_run.api_plan,
        "task_id": task_id,
    }


@router.get("/parse-runs/{run_id}")
def get_parse_run_detail(run_id: str, session: Session = Depends(get_session)):
    run = session.get(ParseRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="parse run not found")
    suite = session.get(TestSuite, run.suite_id)
    target = session.get(TargetConfig, run.target_id)
    docs = session.exec(select(TestDocument).where(TestDocument.suite_id == run.suite_id).order_by(TestDocument.uploaded_at.desc())).all()
    doc_items = [
        {
            "id": doc.id,
            "filename": doc.filename,
            "size": doc.file_size,
            "mime_type": doc.mime_type,
            "uploaded_at": doc.uploaded_at.isoformat() if doc.uploaded_at else None,
        }
        for doc in docs
    ]
    process_steps = (run.api_plan or {}).get("process_steps") or []
    step_results = (run.api_plan or {}).get("step_results") or {}
    runtime = (run.api_plan or {}).get("runtime") or {}
    return {
        "id": run.id,
        "status": run.status,
        "suite_id": run.suite_id,
        "suite_name": suite.name if suite else None,
        "target_id": run.target_id,
        "target_name": target.name if target else None,
        "doc_count": run.doc_count,
        "chunk_count": run.chunk_count,
        "duration": run.duration,
        "created_at": run.created_at.isoformat() if run.created_at else None,
        "api_plan": run.api_plan,
        "documents": doc_items,
        "process_steps": process_steps,
        "step_results": step_results,
        "runtime": runtime,
    }

@router.get("/parse-runs/{run_id}/chunks")
def get_parse_run_chunks(run_id: str, kn_id: str = Query(...), page: int = Query(1, ge=1), size: int = Query(50, ge=1, le=200)):
    try:
        from app.core.mongo import MongoDBClient
        db = MongoDBClient.get_db()
        # Find the specific chunk snapshot in MongoDB
        snapshot = db.chunk_snapshots.find_one({"run_id": run_id, "kn_id": str(kn_id)})
        
        if not snapshot or "raw_data" not in snapshot:
            return {"total": 0, "current_page": page, "chunks": []}
            
        raw_data = snapshot["raw_data"]
        if not isinstance(raw_data, list):
            raw_data = []
            
        # Data Dehydration: Extract only the plain text
        dehydrated_chunks = []
        chunk_index = 1
        for node in raw_data:
            if not isinstance(node, dict):
                continue
            paragraphs = node.get("paragraphs", [])
            if isinstance(paragraphs, list):
                for para in paragraphs:
                    if isinstance(para, str) and para.strip():
                        text = para.strip()
                        dehydrated_chunks.append({
                            "chunk_index": chunk_index,
                            "length": len(text),
                            "text": text
                        })
                        chunk_index += 1
                        
        total_chunks = len(dehydrated_chunks)
        
        # In-memory Pagination
        start_idx = (page - 1) * size
        end_idx = start_idx + size
        paginated_chunks = dehydrated_chunks[start_idx:end_idx]
        
        return {
            "total": total_chunks,
            "current_page": page,
            "size": size,
            "chunks": paginated_chunks
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to fetch chunks: {str(e)}")

@router.delete("/parse-runs/{run_id}")
def delete_parse_run(run_id: str, session: Session = Depends(get_session)):
    run = session.get(ParseRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="parse run not found")
    session.delete(run)
    session.commit()
    return {"ok": True}


@router.post("/parse-runs/{run_id}/retry")
def retry_parse_run(run_id: str, background: bool = True, session: Session = Depends(get_session)):
    run = session.get(ParseRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="parse run not found")
    
    from sqlalchemy.orm.attributes import flag_modified
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    process_steps = list(api_plan.get("process_steps")) if isinstance(api_plan.get("process_steps"), list) else []
    reset_steps = []
    for step in process_steps:
        if not isinstance(step, dict):
            continue
        cloned = dict(step)
        cloned["status"] = "pending"
        if "note" in cloned:
            cloned.pop("note")
        reset_steps.append(cloned)
    api_plan["process_steps"] = reset_steps
    api_plan["step_results"] = {}
    api_plan["runtime"] = {}
    if "error" in api_plan:
        api_plan.pop("error")

    run.status = "RUNNING"
    run.chunk_count = 0
    run.duration = 0
    run.api_plan = api_plan
    flag_modified(run, "api_plan")
    session.add(run)
    session.commit()
    
    task_id = None
    if background:
        task = run_parse_pipeline.delay(run.id)
        task_id = task.id
        
    return {"ok": True, "task_id": task_id, "run_id": run.id}


@router.post("/parse-runs/{run_id}/execute-step")
def execute_parse_step(run_id: str, body: ParseExecuteStepBody, session: Session = Depends(get_session)):
    run = session.get(ParseRun, run_id)
    if not run:
        raise HTTPException(status_code=404, detail="parse run not found")
    target = session.get(TargetConfig, run.target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")

    docs = session.exec(select(TestDocument).where(TestDocument.suite_id == run.suite_id).order_by(TestDocument.uploaded_at.asc())).all()
    
    return execute_parse_step_logic(
        run=run,
        target=target,
        docs=docs,
        step_key=body.step_key,
        context=body.context,
        overrides=body.overrides,
        preview=body.preview,
        override_body=body.override_body,
        session=session
    )
