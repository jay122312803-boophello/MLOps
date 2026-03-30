import uuid
import time
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlmodel import Session, select
from typing import List
from sqlalchemy import func, delete as sa_delete
from sqlalchemy.orm.attributes import flag_modified
from pathlib import Path
from urllib import request
import json

from app.db.database import get_session
from app.db.models import TestSuite, TargetConfig, EvalRun, TraceSnapshot, GoldenQA, ParseRun, TestDocument
from app.file_storage import storage
from app.schemas import EvalRunCreate, ParseRunCreate
from app.tasks import run_evaluation, run_parse_pipeline
from app.target_capabilities import resolve_target_capability
from app.internal_v1_adapter import InternalV1Adapter, InternalV1Config, InternalV1AdapterError

router = APIRouter()


class ParseExecuteStepBody(BaseModel):
    step_key: str
    context: dict = {}
    overrides: dict = {}
    preview: bool = False
    override_body: dict | None = None


def build_parse_process_steps(adapter_type: str, upload_file_url: str | None, trigger_vectorize_url: str | None, parse_status_url: str | None, management_url: str | None = None, inference_url: str | None = None):
    if adapter_type == "internal_v1":
        mgmt = (management_url or "").rstrip("/")
        infer = (inference_url or "").rstrip("/")
        return [
            {"key": "step1_create_space", "title": "1. 创建沙箱", "status": "pending", "endpoint": f"{mgmt}/web/knowledgeSpace/add" if mgmt else None},
            {"key": "step2_get_space_id", "title": "2. 获取空间ID", "status": "pending", "endpoint": f"{mgmt}/web/knowledgeSpace/spaceList" if mgmt else None},
            {"key": "step3_upload_file", "title": "3. 上传文件", "status": "pending", "endpoint": upload_file_url},
            {"key": "step4_check_file", "title": "4. 文件检查", "status": "pending", "endpoint": f"{mgmt}/web/knowledgeSpaceFile/checkFile" if mgmt else None},
            {"key": "step5_save_file", "title": "5. 保存并触发解析", "status": "pending", "endpoint": f"{mgmt}/web/knowledgeSpace/saveFile" if mgmt else None},
            {"key": "step6_poll_file_list", "title": "6. 查询解析状态", "status": "pending", "endpoint": parse_status_url},
            {"key": "step7_publish_file", "title": "7. 发布向量", "status": "pending", "endpoint": trigger_vectorize_url},
            {"key": "step8_fetch_chunks", "title": "8. 获取片段", "status": "pending", "endpoint": f"{infer}/v1/kn_json/{{kn_id}}/content" if infer else None},
        ]
    return [
        {"key": "upload_file", "title": "上传文件", "status": "pending", "endpoint": upload_file_url},
        {"key": "trigger_vectorize", "title": "触发解析", "status": "pending", "endpoint": trigger_vectorize_url},
        {"key": "parse_status", "title": "查询解析状态", "status": "pending", "endpoint": parse_status_url},
    ]


def _update_parse_step(run: ParseRun, step_key: str, status: str, note: str | None = None):
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    steps = list(api_plan.get("process_steps")) if isinstance(api_plan.get("process_steps"), list) else []
    matched = False
    new_steps = []
    for step in steps:
        if isinstance(step, dict):
            step_copy = dict(step)
            if step_copy.get("key") == step_key:
                matched = True
                step_copy["status"] = status
                if note is not None:
                    step_copy["note"] = note
            new_steps.append(step_copy)
    if not matched:
        appended = {"key": step_key, "title": step_key, "status": status}
        if note is not None:
            appended["note"] = note
        new_steps.append(appended)
    api_plan["process_steps"] = new_steps
    run.api_plan = api_plan
    flag_modified(run, "api_plan")

def _save_parse_step_result(run: ParseRun, step_key: str, payload: dict):
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    step_results = dict(api_plan.get("step_results")) if isinstance(api_plan.get("step_results"), dict) else {}
    step_results[step_key] = payload
    api_plan["step_results"] = step_results
    run.api_plan = api_plan
    flag_modified(run, "api_plan")

def _save_parse_runtime(run: ParseRun, runtime_updates: dict):
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    runtime = dict(api_plan.get("runtime")) if isinstance(api_plan.get("runtime"), dict) else {}
    runtime.update(runtime_updates)
    api_plan["runtime"] = runtime
    run.api_plan = api_plan
    flag_modified(run, "api_plan")


def _refresh_parse_run_status(run: ParseRun):
    api_plan = run.api_plan if isinstance(run.api_plan, dict) else {}
    steps = api_plan.get("process_steps") if isinstance(api_plan.get("process_steps"), list) else []
    statuses = [str(step.get("status") or "").lower() for step in steps if isinstance(step, dict)]
    if any(status == "failed" for status in statuses):
        run.status = "FAILED"
        return
    if statuses and all(status == "done" for status in statuses):
        run.status = "COMPLETED"
        return
    run.status = "RUNNING"


def _upload_file(url: str, file_path: Path, *, token: str | None = None, file_field: str = "file", extra_fields: dict[str, str] | None = None) -> dict:
    boundary = f"----MLOpsBoundary{uuid.uuid4().hex}"
    body: list[bytes] = []
    for key, value in (extra_fields or {}).items():
        body.extend(
            [
                f"--{boundary}\r\n".encode(),
                f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode(),
                f"{value}\r\n".encode(),
            ]
        )
    content = file_path.read_bytes()
    body.extend(
        [
            f"--{boundary}\r\n".encode(),
            f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode(),
            b"Content-Type: application/octet-stream\r\n\r\n",
            content,
            b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
    )
    headers = {"Accept": "application/json", "Content-Type": f"multipart/form-data; boundary={boundary}"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["token"] = token
    req = request.Request(url=url, method="POST", data=b"".join(body), headers=headers)
    with request.urlopen(req, timeout=180) as resp:
        text = resp.read().decode("utf-8")
        code = resp.getcode() or 200
    data = json.loads(text) if text else {}
    return {
        "trace": {"request": {"method": "POST", "url": url, "body": {"file": file_path.name, **(extra_fields or {})}}, "response": {"status_code": code, "body": data}},
        "data": data,
    }


def _request_json(method: str, url: str, *, body: dict | None = None, token: str | None = None) -> dict:
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["token"] = token
    payload = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = request.Request(url=url, method=method.upper(), data=payload, headers=headers)
    with request.urlopen(req, timeout=120) as resp:
        text = resp.read().decode("utf-8")
        code = resp.getcode() or 200
    data = json.loads(text) if text else {}
    return {
        "trace": {"request": {"method": method.upper(), "url": url, "body": body}, "response": {"status_code": code, "body": data}},
        "data": data,
    }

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
    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    adapter_type = schema.get("adapter_type")
    step_key = body.step_key
    context = body.context or {}
    overrides = body.overrides or {}
    preview = body.preview
    override_body = body.override_body

    if not preview:
        _update_parse_step(run, step_key, "running")
        run.status = "RUNNING"
        session.add(run)
        session.commit()

    try:
        if adapter_type == "internal_v1":
            internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
            management_url = internal_cfg.get("management_url") or schema.get("management_url")
            inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
            if not management_url or not inference_url:
                raise HTTPException(status_code=400, detail="内部系统适配器缺少管理服务地址或推理服务地址")
            adapter = InternalV1Adapter(
                InternalV1Config(
                    management_url=str(management_url),
                    inference_url=str(inference_url),
                    auth_token=target.auth_token,
                    management_headers=internal_cfg.get("management_headers") if isinstance(internal_cfg.get("management_headers"), dict) else {},
                    inference_headers=internal_cfg.get("inference_headers") if isinstance(internal_cfg.get("inference_headers"), dict) else {},
                    poll_max_retries=int(internal_cfg.get("poll_max_retries", 60)),
                    poll_interval_seconds=int(internal_cfg.get("poll_interval_seconds", 5)),
                    request_timeout_seconds=int(internal_cfg.get("request_timeout_seconds", 60)),
                    templates=internal_cfg.get("templates") if isinstance(internal_cfg.get("templates"), dict) else None,
                )
            )
            merged_context = dict(context)
            if not merged_context.get("run_id"):
                merged_context["run_id"] = run.id[:8]
            if not merged_context.get("space_name"):
                merged_context["space_name"] = f"parse-{run.id[:6]}"
            if not merged_context.get("description"):
                merged_context["description"] = f"parse-{run.id}"
            if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                runtime_space_id = (((run.api_plan or {}).get("runtime") or {}).get("space_id"))
                if runtime_space_id:
                    merged_context["space_id"] = str(runtime_space_id)
                    merged_context["target_space_id"] = str(runtime_space_id)
            if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                step2_cached = ((run.api_plan or {}).get("step_results") or {}).get("step2_get_space_id") or {}
                step2_result = step2_cached.get("result") if isinstance(step2_cached.get("result"), dict) else {}
                cached_space_id = step2_result.get("space_id") if isinstance(step2_result, dict) else None
                if cached_space_id:
                    merged_context["space_id"] = str(cached_space_id)
                    merged_context["target_space_id"] = str(cached_space_id)

            if step_key in {"step6_poll_file_list", "step7_publish_file", "step8_fetch_chunks"} and not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                try:
                    auto_step2 = adapter.execute_diagnostic_step("step2_get_space_id", merged_context, overrides)
                    merged_context = auto_step2.get("context", merged_context)
                    _save_parse_step_result(run, "step2_get_space_id", {"trace": auto_step2.get("trace"), "result": auto_step2.get("result")})
                    _update_parse_step(run, "step2_get_space_id", "done", note="自动补执行")
                    session.add(run)
                    session.commit()
                except Exception:
                    pass
                if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                    step2_cached = ((run.api_plan or {}).get("step_results") or {}).get("step2_get_space_id") or {}
                    step2_trace_body = (((step2_cached.get("trace") or {}).get("response") or {}).get("body") or {})
                    pages = (((step2_trace_body.get("data") or {}).get("pages")) or []) if isinstance(step2_trace_body, dict) else []
                    expected_name = str(merged_context.get("space_name") or "")
                    matched = None
                    if expected_name:
                        matched = next((item for item in pages if isinstance(item, dict) and str(item.get("name") or "") == expected_name and item.get("id") is not None and str(item.get("id")) != "-1"), None)
                    if not matched:
                        matched = next((item for item in pages if isinstance(item, dict) and item.get("id") is not None and str(item.get("id")) != "-1"), None)
                    if matched is not None:
                        merged_context["space_id"] = str(matched.get("id"))
                        merged_context["target_space_id"] = str(matched.get("id"))

            if step_key in {"step4_check_file", "step5_save_file"}:
                if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                    try:
                        auto_step2 = adapter.execute_diagnostic_step("step2_get_space_id", merged_context, overrides)
                        merged_context = auto_step2.get("context", merged_context)
                        _save_parse_step_result(run, "step2_get_space_id", {"trace": auto_step2.get("trace"), "result": auto_step2.get("result")})
                        _update_parse_step(run, "step2_get_space_id", "done", note="自动补执行")
                        session.add(run)
                        session.commit()
                    except Exception:
                        pass
                uploaded_files = merged_context.get("uploaded_files") if isinstance(merged_context.get("uploaded_files"), list) else []
                if not uploaded_files:
                    step3_cached = ((run.api_plan or {}).get("step_results") or {}).get("step3_upload_file") or {}
                    cached_result = step3_cached.get("result") if isinstance(step3_cached.get("result"), dict) else {}
                    cached_items = cached_result.get("items") if isinstance(cached_result.get("items"), list) else []
                    if cached_items:
                        uploaded_files = [item for item in cached_items if isinstance(item, dict)]
                        merged_context["uploaded_files"] = uploaded_files
                    uploads = cached_result.get("uploads") if isinstance(cached_result.get("uploads"), list) else []
                    if not uploaded_files:
                        recovered = []
                        for item in uploads:
                            if not isinstance(item, dict):
                                continue
                            original_name = item.get("file")
                            result_obj = item.get("result") if isinstance(item.get("result"), dict) else {}
                            trace_body = ((((item.get("trace") or {}).get("response") or {}).get("body")) or {})
                            data_obj = trace_body.get("data") if isinstance(trace_body, dict) and isinstance(trace_body.get("data"), dict) else {}
                            file_id = result_obj.get("id") if result_obj.get("id") is not None else data_obj.get("id")
                            remote_file_name = result_obj.get("fileName") if result_obj.get("fileName") else data_obj.get("fileName")
                            file_name = original_name or result_obj.get("fileName") or data_obj.get("fileName")
                            if file_name:
                                recovered.append({"id": file_id, "fileName": file_name, "remoteFileName": remote_file_name})
                        uploaded_files = recovered
                        if uploaded_files:
                            merged_context["uploaded_files"] = uploaded_files

                if not merged_context.get("upload_check_list"):
                    normalized_uploads = merged_context.get("normalized_uploads", [])
                    if normalized_uploads:
                        merged_context["upload_check_list"] = [{"fileName": item.get("fileName", "")} for item in normalized_uploads if item.get("fileName")]
                    elif uploaded_files:
                        merged_context["upload_check_list"] = [{"fileName": item.get("fileName", "")} for item in uploaded_files if item.get("fileName")]
                    else:
                        merged_context["upload_check_list"] = [{"fileName": doc.filename} for doc in docs if doc.filename]
                if not merged_context.get("upload_save_list"):
                    normalized_uploads = merged_context.get("normalized_uploads", [])
                    if normalized_uploads:
                        merged_context["upload_save_list"] = [
                            {"id": item.get("id"), "fileName": item.get("fileName")}
                            for item in normalized_uploads
                            if item.get("id") is not None and item.get("fileName")
                        ]
                    else:
                        merged_context["upload_save_list"] = [
                            {"id": item.get("id"), "fileName": item.get("fileName")}
                            for item in uploaded_files
                            if item.get("id") is not None and item.get("fileName")
                        ]
                if step_key == "step5_save_file":
                    normalized_save_list = []
                    source_uploaded = merged_context.get("uploaded_files") if isinstance(merged_context.get("uploaded_files"), list) else []
                    if not source_uploaded:
                        step3_cached = ((run.api_plan or {}).get("step_results") or {}).get("step3_upload_file") or {}
                        cached_result = step3_cached.get("result") if isinstance(step3_cached.get("result"), dict) else {}
                        cached_items = cached_result.get("items") if isinstance(cached_result.get("items"), list) else []
                        if cached_items:
                            source_uploaded = [item for item in cached_items if isinstance(item, dict)]
                        uploads = cached_result.get("uploads") if isinstance(cached_result.get("uploads"), list) else []
                        if not source_uploaded:
                            rebuilt = []
                            for item in uploads:
                                if not isinstance(item, dict):
                                    continue
                                original_name = item.get("file")
                                result_obj = item.get("result") if isinstance(item.get("result"), dict) else {}
                                trace_body = ((((item.get("trace") or {}).get("response") or {}).get("body")) or {})
                                data_obj = trace_body.get("data") if isinstance(trace_body, dict) and isinstance(trace_body.get("data"), dict) else {}
                                file_id = result_obj.get("id") if result_obj.get("id") is not None else data_obj.get("id")
                                remote_file_name = result_obj.get("fileName") if result_obj.get("fileName") else data_obj.get("fileName")
                                file_name = original_name or result_obj.get("fileName") or data_obj.get("fileName")
                                if file_name:
                                    rebuilt.append({"id": file_id, "fileName": file_name, "remoteFileName": remote_file_name})
                            source_uploaded = rebuilt
                    for item in source_uploaded:
                        if not isinstance(item, dict):
                            continue
                        file_name = item.get("fileName")
                        file_id = item.get("id")
                        if file_name and file_id is not None:
                            normalized_save_list.append({"id": file_id, "fileName": file_name})
                    if not normalized_save_list:
                        normalized_uploads = merged_context.get("normalized_uploads", [])
                        if normalized_uploads:
                            for item in normalized_uploads:
                                if not isinstance(item, dict):
                                    continue
                                file_name = item.get("fileName")
                                file_id = item.get("id")
                                if file_name and file_id is not None:
                                    normalized_save_list.append({"id": file_id, "fileName": file_name})
                    if not normalized_save_list:
                        save_list = merged_context.get("upload_save_list") if isinstance(merged_context.get("upload_save_list"), list) else []
                        for item in save_list:
                            if not isinstance(item, dict):
                                continue
                            file_name = item.get("fileName")
                            file_id = item.get("id")
                            if file_name and file_id is not None:
                                normalized_save_list.append({"id": file_id, "fileName": file_name})
                    if not normalized_save_list:
                        check_list = merged_context.get("upload_check_list") if isinstance(merged_context.get("upload_check_list"), list) else []
                        normalized_save_list = [{"fileName": item.get("fileName")} for item in check_list if isinstance(item, dict) and item.get("fileName")]
                    if not any(isinstance(item, dict) and item.get("id") is not None for item in normalized_save_list):
                        normalized_uploads = merged_context.get("normalized_uploads", [])
                        if normalized_uploads:
                            for item in normalized_uploads:
                                if not isinstance(item, dict):
                                    continue
                                file_name = item.get("fileName")
                                file_id = item.get("id")
                                if file_name and file_id is not None:
                                    normalized_save_list.append({"id": file_id, "fileName": file_name})
                    
                    if not any(isinstance(item, dict) and item.get("id") is not None for item in normalized_save_list):
                        recovered_uploads = []
                        for doc in docs:
                            if not doc.stored_path:
                                continue
                            with storage.open_local_path(doc.stored_path) as local_path:
                                one = adapter.execute_diagnostic_step("step3_upload_file", merged_context, {**overrides, "probe_file_path": str(local_path), "upload_filename": doc.filename})
                            merged_context = one.get("context", merged_context)
                            result_obj = one.get("result") if isinstance(one.get("result"), dict) else {}
                            trace_body = ((((one.get("trace") or {}).get("response") or {}).get("body")) or {})
                            data_obj = trace_body.get("data") if isinstance(trace_body, dict) and isinstance(trace_body.get("data"), dict) else {}
                            upload_item = {}
                            if isinstance(result_obj, dict):
                                upload_item.update(result_obj)
                            if isinstance(data_obj, dict):
                                upload_item.update(data_obj)
                            if upload_item:
                                recovered_uploads.append(upload_item)
                        if recovered_uploads:
                            merged_context["uploaded_files"] = recovered_uploads
                            normalized_save_list = [
                                {"id": item.get("id"), "fileName": item.get("fileName")}
                                for item in recovered_uploads
                                if item.get("id") is not None and item.get("fileName")
                            ]
                    step4_cached = ((run.api_plan or {}).get("step_results") or {}).get("step4_check_file") or {}
                    step4_result = step4_cached.get("result") if isinstance(step4_cached.get("result"), dict) else {}
                    repeated_rows: list[dict] = []
                    result_rows = step4_result.get("rows") if isinstance(step4_result.get("rows"), list) else []
                    if result_rows:
                        repeated_rows.extend([item for item in result_rows if isinstance(item, dict)])
                    trace_body = (((step4_cached.get("trace") or {}).get("response") or {}).get("body")) or {}
                    trace_data = trace_body.get("data") if isinstance(trace_body, dict) else None
                    if isinstance(trace_data, list):
                        repeated_rows.extend([item for item in trace_data if isinstance(item, dict)])
                    elif isinstance(trace_data, dict):
                        nested_rows = trace_data.get("rows") if isinstance(trace_data.get("rows"), list) else []
                        if nested_rows:
                            repeated_rows.extend([item for item in nested_rows if isinstance(item, dict)])
                        elif trace_data.get("fileName"):
                            repeated_rows.append(trace_data)
                    repeated_names = {
                        str(item.get("fileName"))
                        for item in repeated_rows
                        if isinstance(item, dict) and bool(item.get("repeated")) and item.get("fileName")
                    }
                    if repeated_names:
                        for item in normalized_save_list:
                            item_name = str(item.get("fileName") or "")
                            if not item_name: continue
                            
                            is_repeated = False
                            if item_name in repeated_names:
                                is_repeated = True
                            else:
                                for r_name in repeated_names:
                                    if r_name.endswith("_" + item_name) or item_name.endswith("_" + r_name):
                                        is_repeated = True
                                        break
                                        
                            if is_repeated:
                                item["operationType"] = 2
                    merged_context["upload_save_list"] = normalized_save_list
                if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                    endpoint_map = {step.get("key"): step.get("endpoint") for step in ((run.api_plan or {}).get("process_steps") or []) if isinstance(step, dict)}
                    target_url = endpoint_map.get(step_key)
                    raise InternalV1AdapterError(
                        "缺少 space_id，无法执行文件检查/保存步骤。",
                        trace={
                            "request": {
                                "method": "POST",
                                "url": target_url,
                                "body": {
                                    "spaceId": None,
                                    "uploadList": merged_context.get("upload_check_list"),
                                },
                            },
                            "response": {"status_code": None, "body": {"message": "space_id missing"}},
                        },
                    )

            if step_key in {"step7_publish_file", "step8_fetch_chunks"}:
                if not isinstance(merged_context.get("publish_ids"), list) or len(merged_context.get("publish_ids") or []) == 0:
                    step6_cached = ((run.api_plan or {}).get("step_results") or {}).get("step6_poll_file_list") or {}
                    step6_result = step6_cached.get("result") if isinstance(step6_cached.get("result"), dict) else {}
                    pages = step6_result.get("data", {}).get("pages") or step6_result.get("pages") or []
                    if not isinstance(pages, list):
                        pages = []
                    if not pages and isinstance(((step6_cached.get("trace") or {}).get("response") or {}).get("body"), dict):
                        body_data = (((step6_cached.get("trace") or {}).get("response") or {}).get("body") or {}).get("data") or {}
                        pages = body_data.get("pages") if isinstance(body_data.get("pages"), list) else []
                    if pages:
                        target_names = {
                            str(item.get("fileName"))
                            for item in (merged_context.get("upload_check_list") if isinstance(merged_context.get("upload_check_list"), list) else [])
                            if isinstance(item, dict) and item.get("fileName")
                        }
                        candidate_pages = [
                            item for item in pages
                            if isinstance(item, dict)
                            and item.get("id") is not None
                            and str(item.get("resolveStatus") or "") == "解析成功"
                            and str(item.get("publishStatus") or "") == "未发布"
                            and (not target_names or any(
                                str(item.get("name") or "") == t_name or str(item.get("name") or "").endswith("_" + t_name) or t_name.endswith("_" + str(item.get("name") or ""))
                                for t_name in target_names
                            ))
                        ]
                        merged_context["publish_ids"] = [item.get("id") for item in candidate_pages if isinstance(item.get("id"), int)]
                        merged_context["kn_ids"] = [str(item.get("id")) for item in candidate_pages if item.get("id") is not None]

                need_poll = (
                    step_key == "step7_publish_file" and (not isinstance(merged_context.get("publish_ids"), list) or len(merged_context.get("publish_ids")) == 0)
                ) or (
                    step_key == "step8_fetch_chunks" and (not overrides.get("kn_id")) and (not isinstance(merged_context.get("kn_ids"), list) or len(merged_context.get("kn_ids")) == 0)
                )
                if need_poll and (merged_context.get("space_id") or merged_context.get("target_space_id")):
                    try:
                        auto_step6 = adapter.execute_diagnostic_step("step6_poll_file_list", merged_context, overrides)
                        merged_context = auto_step6.get("context", merged_context)
                        _save_parse_step_result(run, "step6_poll_file_list", {"trace": auto_step6.get("trace"), "result": auto_step6.get("result")})
                        _update_parse_step(run, "step6_poll_file_list", "done", note="自动补执行")
                        session.add(run)
                        session.commit()
                    except Exception:
                        pass

            if step_key == "step3_upload_file":
                if not (merged_context.get("space_id") or merged_context.get("target_space_id")):
                    try:
                        auto_step2 = adapter.execute_diagnostic_step("step2_get_space_id", merged_context, overrides)
                        merged_context = auto_step2.get("context", merged_context)
                        _save_parse_step_result(run, "step2_get_space_id", {"trace": auto_step2.get("trace"), "result": auto_step2.get("result")})
                        _update_parse_step(run, "step2_get_space_id", "done", note="自动补执行")
                        session.add(run)
                        session.commit()
                    except Exception:
                        pass
                    step2_cached = ((run.api_plan or {}).get("step_results") or {}).get("step2_get_space_id") or {}
                    step2_trace_body = (((step2_cached.get("trace") or {}).get("response") or {}).get("body") or {})
                    pages = (((step2_trace_body.get("data") or {}).get("pages")) or []) if isinstance(step2_trace_body, dict) else []
                    expected_name = str(merged_context.get("space_name") or "")
                    matched = None
                    if expected_name:
                        matched = next(
                            (item for item in pages if isinstance(item, dict) and str(item.get("name") or "") == expected_name and item.get("id") is not None and str(item.get("id")) != "-1"),
                            None,
                        )
                    if not matched:
                        matched = next((item for item in pages if isinstance(item, dict) and item.get("id") is not None and str(item.get("id")) != "-1"), None)
                    if matched is not None:
                        merged_context["space_id"] = str(matched.get("id"))
                        merged_context["target_space_id"] = str(matched.get("id"))
                upload_traces: list[dict] = []
                normalized_uploads: list[dict] = []
                for doc in docs:
                    if not doc.stored_path:
                        continue
                    with storage.open_local_path(doc.stored_path) as local_path:
                        one = adapter.execute_diagnostic_step(step_key, merged_context, {**overrides, "probe_file_path": str(local_path), "upload_filename": doc.filename}, preview=preview, override_body=override_body)
                    merged_context = one.get("context", merged_context)
                    result_obj = one.get("result") if isinstance(one.get("result"), dict) else {}
                    trace_body = ((((one.get("trace") or {}).get("response") or {}).get("body")) or {})
                    data_obj = trace_body.get("data") if isinstance(trace_body, dict) and isinstance(trace_body.get("data"), dict) else {}
                    
                    file_id = result_obj.get("id") if result_obj.get("id") is not None else data_obj.get("id")
                    remote_file_name = result_obj.get("fileName") if result_obj.get("fileName") else data_obj.get("fileName")
                    
                    actual_file_name = doc.filename
                    if remote_file_name and "_" in remote_file_name and len(remote_file_name) > 32:
                         actual_file_name = remote_file_name

                    normalized_uploads.append(
                        {
                            "id": file_id,
                            "fileName": actual_file_name,
                            "remoteFileName": remote_file_name,
                        }
                    )
                    upload_traces.append({"file": actual_file_name, "trace": one.get("trace"), "result": one.get("result")})
                merged_context["uploaded_files"] = normalized_uploads
                merged_context["normalized_uploads"] = normalized_uploads
                result_payload = {"uploads": upload_traces, "items": normalized_uploads}
                trace_payload = {
                    "request": {
                        "method": "POST",
                        "url": (run.api_plan or {}).get("ingestion", {}).get("upload_file"),
                        "body": {
                            "spaceId": merged_context.get("space_id") or merged_context.get("target_space_id"),
                            "files": [d.filename for d in docs],
                        },
                    },
                    "response": {"status_code": 200, "body": result_payload},
                }
            elif step_key == "step8_fetch_chunks":
                step6 = ((run.api_plan or {}).get("step_results") or {}).get("step6_poll_file_list") or {}
                step6_result = step6.get("result") if isinstance(step6.get("result"), dict) else {}
                pages = step6_result.get("data", {}).get("pages") or step6_result.get("pages") or []
                if not isinstance(pages, list):
                    pages = []
                if not pages:
                    trace_body = (((step6.get("trace") or {}).get("response") or {}).get("body")) or {}
                    if isinstance(trace_body, dict):
                        data_part = trace_body.get("data")
                        if isinstance(data_part, dict) and isinstance(data_part.get("pages"), list):
                            pages = data_part.get("pages") or []
                        elif isinstance(trace_body.get("pages"), list):
                            pages = trace_body.get("pages") or []
                file_name_map = {str(item.get("id")): item.get("name") for item in pages if isinstance(item, dict)}
                target_names = {
                    str(item.get("fileName"))
                    for item in (merged_context.get("upload_check_list") if isinstance(merged_context.get("upload_check_list"), list) else [])
                    if isinstance(item, dict) and item.get("fileName")
                }
                published_kn_ids = [
                    str(item.get("id"))
                    for item in pages
                    if isinstance(item, dict)
                    and item.get("id") is not None
                    and str(item.get("publishStatus") or "") == "已发布"
                    and (not target_names or any(
                        str(item.get("name") or "") == t_name or str(item.get("name") or "").endswith("_" + t_name) or t_name.endswith("_" + str(item.get("name") or ""))
                        for t_name in target_names
                    ))
                ]
                kn_ids = published_kn_ids or (merged_context.get("kn_ids") if isinstance(merged_context.get("kn_ids"), list) else [])
                if overrides.get("kn_id"):
                    kn_ids = [str(overrides.get("kn_id"))]
                file_chunks = []
                chunk_count = 0
                inference_url = ((run.api_plan or {}).get("endpoints") or {}).get("inference_url")
                chunk_urls = []
                for kn_id in kn_ids:
                    nodes = adapter.fetch_chunks(str(kn_id), preview=preview)
                    file_name = file_name_map.get(str(kn_id))
                    chunk_count += len(nodes)
                    
                    if not preview:
                        try:
                            from app.db.mongo import MongoDBClient
                            from datetime import datetime
                            db = MongoDBClient.get_db()
                            db.chunk_snapshots.insert_one({
                                "run_id": run.id,
                                "space_id": merged_context.get("target_space_id") or merged_context.get("space_id"),
                                "kn_id": str(kn_id),
                                "file_name": file_name,
                                "raw_data": nodes,
                                "created_at": datetime.utcnow()
                            })
                        except Exception as mongo_exc:
                            print(f"Failed to save chunk snapshot to MongoDB: {mongo_exc}")

                    file_chunks.append({"kn_id": str(kn_id), "file_name": file_name, "chunk_count": len(nodes), "chunks": nodes if preview else []})
                    if inference_url:
                        chunk_urls.append(f"{str(inference_url).rstrip('/')}/v1/kn_json/{kn_id}/content")
                if preview:
                    run.chunk_count = chunk_count
                    result_payload = {"file_chunks": file_chunks}
                    trace_payload = {
                        "request": {
                            "method": "GET",
                            "url": chunk_urls[0] if len(chunk_urls) == 1 else None,
                            "urls": chunk_urls,
                            "kn_ids": kn_ids,
                        },
                        "response": {
                            "status_code": 200,
                            "body": {
                                "kn_ids": kn_ids,
                                "chunk_count": chunk_count,
                                "file_chunks": file_chunks,
                                "message": "Preview mode, no request sent."
                            },
                        },
                    }
                    return {"ok": True, "step_key": step_key, "context": merged_context, "trace": trace_payload, "result": result_payload}
                run.chunk_count = chunk_count
                _save_parse_runtime(run, {"kn_ids": kn_ids, "file_chunks": file_chunks, "context": merged_context})
                result_payload = {"file_chunks": file_chunks}
                trace_payload = {
                    "request": {
                        "method": "GET",
                        "url": chunk_urls[0] if len(chunk_urls) == 1 else None,
                        "urls": chunk_urls,
                        "kn_ids": kn_ids,
                    },
                    "response": {
                        "status_code": 200,
                        "body": {
                            "kn_ids": kn_ids,
                            "chunk_count": chunk_count,
                            "file_chunks": file_chunks,
                        },
                    },
                }
            else:
                if step_key == "step1_create_space":
                    try:
                        one = adapter.execute_diagnostic_step(step_key, merged_context, overrides, preview=preview, override_body=override_body)
                    except InternalV1AdapterError as exc:
                        msg = str(exc)
                        if "知识空间名称已存在" in msg or "名称已存在" in msg:
                            warn_trace = getattr(exc, "trace", None)
                            one = {
                                "context": merged_context,
                                "trace": warn_trace,
                                "result": {"warning": "空间已存在，继续复用同名空间。", "space_name": merged_context.get("space_name")},
                            }
                        else:
                            raise
                elif step_key == "step4_check_file":
                    attempts = 0
                    one = None
                    while attempts < 5:
                        try:
                            one = adapter.execute_diagnostic_step(step_key, merged_context, overrides, preview=preview, override_body=override_body)
                            break
                        except InternalV1AdapterError as exc:
                            attempts += 1
                            if attempts >= 5 or preview:
                                raise
                            time.sleep(min(1.5 * attempts, 6))
                    if one is None:
                        raise InternalV1AdapterError("步骤4执行失败且达到重试上限")
                elif step_key == "step6_poll_file_list":
                    target_names = {
                        str(item.get("fileName"))
                        for item in (merged_context.get("upload_check_list") if isinstance(merged_context.get("upload_check_list"), list) else [])
                        if isinstance(item, dict) and item.get("fileName")
                    }
                    attempts = 0
                    one = None
                    while attempts < 8:
                        one_try = adapter.execute_diagnostic_step(step_key, merged_context, overrides, preview=preview, override_body=override_body)
                        ctx_try = one_try.get("context", merged_context)
                        res_try = one_try.get("result") if isinstance(one_try.get("result"), dict) else {}
                        pages_try = res_try.get("data", {}).get("pages") or res_try.get("pages") or []
                        if not isinstance(pages_try, list):
                            pages_try = []
                        matched = [
                            item for item in pages_try
                            if isinstance(item, dict) and (not target_names or any(
                                str(item.get("name") or "") == t_name or str(item.get("name") or "").endswith("_" + t_name) or t_name.endswith("_" + str(item.get("name") or ""))
                                for t_name in target_names
                            ))
                        ]
                        ready = all(str(item.get("resolveStatus") or "") == "解析成功" for item in matched) if matched else False
                        one = one_try
                        merged_context = ctx_try
                        if ready or preview:
                            break
                        attempts += 1
                        time.sleep(min(1.5 * (attempts + 1), 8))
                    if one is None:
                        raise InternalV1AdapterError("步骤6未返回有效状态结果")
                else:
                    one = adapter.execute_diagnostic_step(step_key, merged_context, overrides, preview=preview, override_body=override_body)
                merged_context = one.get("context", merged_context)
                result_payload = one.get("result") or {}
                trace_payload = one.get("trace") or {}
                if step_key == "step2_get_space_id":
                    result_payload = {
                        **(result_payload if isinstance(result_payload, dict) else {}),
                        "space_id": merged_context.get("space_id") or merged_context.get("target_space_id"),
                        "space_name": merged_context.get("space_name"),
                    }
            if preview:
                return {"ok": True, "step_key": step_key, "context": merged_context, "trace": trace_payload, "result": result_payload}
                _save_parse_runtime(run, {"context": merged_context, "space_id": merged_context.get("space_id") or merged_context.get("target_space_id"), "kn_ids": merged_context.get("kn_ids") if isinstance(merged_context.get("kn_ids"), list) else []})
                _save_parse_step_result(run, step_key, {"trace": trace_payload, "result": result_payload})
                _update_parse_step(run, step_key, "done")
                
                # Check if this is the last step and run is completed
                _refresh_parse_run_status(run)
                is_completed = (run.status == "COMPLETED")
                if is_completed and step_key == "step8_fetch_chunks" and (merged_context.get("target_space_id") or merged_context.get("space_id")):
                    from app.db.models import Sandbox
                    # Check if sandbox already exists to avoid duplicates on retry
                    existing_sandbox = session.exec(select(Sandbox).where(Sandbox.space_id == str(merged_context.get("target_space_id") or merged_context.get("space_id")))).first()
                    if not existing_sandbox:
                        sandbox = Sandbox(
                            space_id=str(merged_context.get("target_space_id") or merged_context.get("space_id")),
                            target_id=run.target_id,
                            suite_id=run.suite_id,
                            status="ACTIVE",
                            doc_count=run.doc_count,
                            chunk_count=run.chunk_count
                        )
                        session.add(sandbox)
                        
                session.add(run)
                session.commit()
                return {"ok": True, "step_key": step_key, "context": merged_context, "trace": trace_payload, "result": result_payload}
        else:
            upload_file_api = resolve_target_capability(target, "ingestion", "upload_file", required=True)
            trigger_vectorize_api = resolve_target_capability(target, "ingestion", "trigger_vectorize", required=False)
            parse_status_api = resolve_target_capability(target, "ingestion", "parse_status", required=False)
            token = upload_file_api.get("token") or trigger_vectorize_api.get("token") or parse_status_api.get("token")
            if step_key == "upload_file":
                upload_items = []
                for doc in docs:
                    if not doc.stored_path:
                        continue
                    with storage.open_local_path(doc.stored_path) as local_path:
                        upload_items.append(_upload_file(upload_file_api["url"], Path(local_path), token=token))
                payload = {"uploads": upload_items}
                trace_payload = {"request": {"method": "POST", "url": upload_file_api["url"], "body": {"files": [d.filename for d in docs]}}, "response": {"status_code": 200, "body": payload}}
            elif step_key == "trigger_vectorize":
                payload = _request_json("POST", trigger_vectorize_api["url"], body={}, token=token)["data"] if trigger_vectorize_api.get("url") else {}
                trace_payload = {"request": {"method": "POST", "url": trigger_vectorize_api.get("url"), "body": {}}, "response": {"status_code": 200, "body": payload}}
            else:
                payload = _request_json("POST", parse_status_api["url"], body={}, token=token)["data"] if parse_status_api.get("url") else {}
                trace_payload = {"request": {"method": "POST", "url": parse_status_api.get("url"), "body": {}}, "response": {"status_code": 200, "body": payload}}
            _save_parse_step_result(run, step_key, {"trace": trace_payload, "result": payload})
            _update_parse_step(run, step_key, "done")
            _refresh_parse_run_status(run)
            session.add(run)
            session.commit()
            return {"ok": True, "step_key": step_key, "context": context, "trace": trace_payload, "result": payload}
    except InternalV1AdapterError as exc:
        _update_parse_step(run, step_key, "failed", note=str(exc))
        _save_parse_step_result(run, step_key, {"error_message": str(exc), "trace": getattr(exc, "trace", None)})
        _refresh_parse_run_status(run)
        session.add(run)
        session.commit()
        return {"ok": False, "step_key": step_key, "error_message": str(exc), "context": context, "trace": getattr(exc, "trace", None)}
    except Exception as exc:
        _update_parse_step(run, step_key, "failed", note=str(exc))
        _save_parse_step_result(run, step_key, {"error_message": str(exc)})
        _refresh_parse_run_status(run)
        session.add(run)
        session.commit()
        return {"ok": False, "step_key": step_key, "error_message": str(exc), "context": context}
