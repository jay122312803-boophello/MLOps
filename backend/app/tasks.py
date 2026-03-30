import json
import time
from datetime import datetime
from pathlib import Path
from urllib import request
from .celery_app import celery_app
from sqlmodel import Session, select
from .db.database import engine
from .db.models import EvalRun, TraceSnapshot, GoldenQA, TargetConfig, ParseRun, TestDocument
from .file_storage import storage
from .internal_v1_adapter import InternalV1Adapter, InternalV1AdapterError, InternalV1Config
from .target_capabilities import resolve_target_capability

def execute_internal_v1_flow(
    *,
    run: EvalRun,
    suite_id: str,
    target: TargetConfig,
    qas: list[GoldenQA],
    session: Session
) -> None:
    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    internal_cfg = schema.get("internal_v1", {}) if isinstance(schema, dict) else {}
    management_url = internal_cfg.get("management_url") or schema.get("management_url")
    inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
    if not management_url or not inference_url:
        raise InternalV1AdapterError("目标环境缺少内部适配器地址配置")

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

    space_id = run.target_system_version
    is_new_sandbox = space_id.startswith("kb_") if space_id else True

    kn_ids = []
    simple_chunks: list[str] = []

    if is_new_sandbox:
        local_files = internal_cfg.get("upload_files") if isinstance(internal_cfg.get("upload_files"), list) else []
        setup = adapter.setup_environment(
            space_name=f"mlops-test-{run.id[:6]}",
            description=f"run-{run.run_id}",
            local_files=[str(file_item) for file_item in local_files],
            file_field=str(internal_cfg.get("upload_file_field", "file")),
        )
        space_id = str(setup.get("space_id", ""))
        kn_ids = [str(item) for item in (setup.get("kn_ids") or [])]
        
        for kn_id in kn_ids[:3]:
            chunk_nodes = adapter.fetch_chunks(kn_id)
            for node in chunk_nodes[:3]:
                for paragraph in node.get("paragraphs", []):
                    if isinstance(paragraph, str) and paragraph.strip():
                        simple_chunks.append(paragraph.strip())
    else:
        # Pre-flight Check: Verify spaceId still exists
        try:
            adapter.execute_diagnostic_step("step6_poll_file_list", {"target_space_id": space_id, "space_id": space_id})
        except Exception as exc:
            raise InternalV1AdapterError(f"沙箱在远端已丢失或不可访问: spaceId={space_id}, {exc}")

        # Fetch some chunks for display from MongoDB instead of remote to save time
        try:
            from app.db.mongo import MongoDBClient
            db = MongoDBClient.get_db()
            snapshot = db.chunk_snapshots.find_one({"space_id": space_id})
            if snapshot and "raw_data" in snapshot:
                for node in snapshot["raw_data"][:3]:
                    for paragraph in node.get("paragraphs", []):
                        if isinstance(paragraph, str) and paragraph.strip():
                            simple_chunks.append(paragraph.strip())
        except Exception:
            pass

    for qa in qas:
        qa_result = adapter.execute_qa(query=qa.query, space_id=space_id)
        retrieved_chunks = simple_chunks[:5]
        snapshot = TraceSnapshot(
            run_id=run.id,
            qa_id=qa.id,
            query=qa.query,
            retrieved_chunks=retrieved_chunks,
            actual_answer=str(qa_result.get("answer", "")),
            raw_target_response={
                "adapter": "internal_v1",
                "space_id": space_id,
                "kn_ids": kn_ids,
                "qa_result": qa_result,
            },
        )
        session.add(snapshot)
    session.commit()


def _parse_step_index(process_steps: list[dict], key: str) -> int:
    for i, step in enumerate(process_steps):
        if step.get("key") == key:
            return i
    return -1


def _set_parse_step(run: ParseRun, key: str, status: str, note: str | None = None):
    from sqlalchemy.orm.attributes import flag_modified
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    process_steps = list(api_plan.get("process_steps")) if isinstance(api_plan.get("process_steps"), list) else []
    new_steps = []
    for step in process_steps:
        step_copy = dict(step)
        if step_copy.get("key") == key:
            step_copy["status"] = status
            if note is not None:
                step_copy["note"] = note
        new_steps.append(step_copy)
    api_plan["process_steps"] = new_steps
    run.api_plan = api_plan
    flag_modified(run, "api_plan")


def _set_parse_step_result(run: ParseRun, key: str, payload: dict):
    from sqlalchemy.orm.attributes import flag_modified
    api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
    step_results = dict(api_plan.get("step_results")) if isinstance(api_plan.get("step_results"), dict) else {}
    step_results[key] = payload
    api_plan["step_results"] = step_results
    run.api_plan = api_plan
    flag_modified(run, "api_plan")


def _mark_parse_step_failed(run: ParseRun, key: str, message: str, trace: dict | None = None):
    _set_parse_step(run, key, "failed", note=message)
    payload: dict[str, object] = {"error_message": message}
    if trace:
        payload["trace"] = trace
    _set_parse_step_result(run, key, payload)


def _request_json(method: str, url: str, *, body: dict | None = None, token: str | None = None) -> dict:
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
        headers["token"] = token
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body, ensure_ascii=False).encode("utf-8")
    req = request.Request(url=url, method=method.upper(), headers=headers, data=data)
    with request.urlopen(req, timeout=120) as resp:
        text = resp.read().decode("utf-8")
    return json.loads(text) if text else {}


def _upload_file(url: str, file_path: Path, *, extra_fields: dict[str, str] | None = None, token: str | None = None, file_field: str = "file") -> dict:
    boundary = f"----MLOpsBoundary{int(time.time() * 1000)}"
    lines: list[bytes] = []
    for key, value in (extra_fields or {}).items():
        lines.extend(
            [
                f"--{boundary}\r\n".encode(),
                f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode(),
                f"{value}\r\n".encode(),
            ]
        )
    content = file_path.read_bytes()
    lines.extend(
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
    req = request.Request(url=url, method="POST", headers=headers, data=b"".join(lines))
    with request.urlopen(req, timeout=180) as resp:
        text = resp.read().decode("utf-8")
    return json.loads(text) if text else {}


@celery_app.task(name="app.tasks.run_parse_pipeline", bind=True, max_retries=0)
def run_parse_pipeline(self, parse_run_id: str):
    started = time.perf_counter()
    with Session(engine) as session:
        run = session.get(ParseRun, parse_run_id)
        if not run:
            return "Parse run not found"
        target = session.get(TargetConfig, run.target_id)
        if not target:
            run.status = "FAILED"
            run.api_plan = {**(run.api_plan or {}), "error": {"message": "target not found"}}
            session.add(run)
            session.commit()
            return "Target not found"
        docs = session.exec(select(TestDocument).where(TestDocument.suite_id == run.suite_id)).all()
        run.doc_count = len(docs)
        run.status = "RUNNING"
        session.add(run)
        session.commit()

        try:
            schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
            adapter_type = schema.get("adapter_type")
            if adapter_type == "internal_v1":
                internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
                management_url = internal_cfg.get("management_url") or schema.get("management_url")
                inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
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
                context: dict[str, object] = {"run_id": run.id[:8], "space_name": f"parse-{run.id[:6]}", "description": f"parse-{run.id}"}
                _set_parse_step(run, "step1_create_space", "running")
                session.add(run); session.commit()
                try:
                    step1 = adapter.execute_diagnostic_step("step1_create_space", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step1_create_space", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step1.get("context", context)
                _set_parse_step_result(run, "step1_create_space", {"trace": step1.get("trace"), "result": step1.get("result")})
                _set_parse_step(run, "step1_create_space", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step2_get_space_id", "running"); session.add(run); session.commit()
                try:
                    step2 = adapter.execute_diagnostic_step("step2_get_space_id", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step2_get_space_id", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step2.get("context", context)
                _set_parse_step_result(run, "step2_get_space_id", {"trace": step2.get("trace"), "result": step2.get("result")})
                _set_parse_step(run, "step2_get_space_id", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step3_upload_file", "running"); session.add(run); session.commit()
                upload_traces: list[dict] = []
                normalized_uploads: list[dict] = []
                for doc in docs:
                    if not doc.stored_path:
                        continue
                    try:
                        with storage.open_local_path(doc.stored_path) as local_path:
                            step3 = adapter.execute_diagnostic_step("step3_upload_file", context, {"probe_file_path": str(local_path), "upload_filename": doc.filename})
                    except Exception as exc:
                        trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                        _mark_parse_step_failed(run, "step3_upload_file", str(exc), trace)
                        session.add(run); session.commit()
                        raise
                    context = step3.get("context", context)  # update context
                    
                    result_obj = step3.get("result") if isinstance(step3.get("result"), dict) else {}
                    trace_body = ((((step3.get("trace") or {}).get("response") or {}).get("body")) or {})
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
                    
                    upload_traces.append({"file": actual_file_name, "trace": step3.get("trace"), "result": step3.get("result")})
                context["normalized_uploads"] = normalized_uploads
                _set_parse_step(run, "step3_upload_file", "done", note=f"已上传 {len(docs)} 个文件")
                _set_parse_step_result(run, "step3_upload_file", {"uploads": upload_traces})
                session.add(run); session.commit()

                _set_parse_step(run, "step4_check_file", "running"); session.add(run); session.commit()
                normalized_uploads = context.get("normalized_uploads", [])
                if normalized_uploads:
                    context["upload_check_list"] = [{"fileName": item.get("fileName", "")} for item in normalized_uploads if item.get("fileName")]
                else:
                    context["upload_check_list"] = [{"fileName": doc.filename} for doc in docs if doc.filename]
                
                try:
                    step4 = adapter.execute_diagnostic_step("step4_check_file", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step4_check_file", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step4.get("context", context)
                _set_parse_step_result(run, "step4_check_file", {"trace": step4.get("trace"), "result": step4.get("result")})
                _set_parse_step(run, "step4_check_file", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step5_save_file", "running"); session.add(run); session.commit()
                normalized_save_list = []
                for item in normalized_uploads:
                    if item.get("id") is not None and item.get("fileName"):
                        normalized_save_list.append({"id": item.get("id"), "fileName": item.get("fileName")})
                
                if not normalized_save_list:
                    normalized_save_list = [{"fileName": item.get("fileName")} for item in context.get("upload_check_list", []) if item.get("fileName")]
                    
                repeated_rows = []
                step4_result = step4.get("result") if isinstance(step4.get("result"), dict) else {}
                if step4_result.get("rows"):
                    repeated_rows.extend(step4_result.get("rows"))
                trace_body = (((step4.get("trace") or {}).get("response") or {}).get("body")) or {}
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
                
                # Check for repeated names mapping to our normalized save list
                # Since normalized_save_list might use the original name (mlops.txt) 
                # but repeated_rows might use the remote name (xxx_mlops.txt), 
                # we should match on suffixes as well if exact match fails.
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

                context["upload_save_list"] = normalized_save_list
                try:
                    step5 = adapter.execute_diagnostic_step("step5_save_file", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step5_save_file", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step5.get("context", context)
                _set_parse_step_result(run, "step5_save_file", {"trace": step5.get("trace"), "result": step5.get("result")})
                _set_parse_step(run, "step5_save_file", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step6_poll_file_list", "running"); session.add(run); session.commit()
                try:
                    step6 = adapter.execute_diagnostic_step("step6_poll_file_list", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step6_poll_file_list", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step6.get("context", context)
                _set_parse_step_result(run, "step6_poll_file_list", {"trace": step6.get("trace"), "result": step6.get("result")})
                _set_parse_step(run, "step6_poll_file_list", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step7_publish_file", "running"); session.add(run); session.commit()
                try:
                    step7 = adapter.execute_diagnostic_step("step7_publish_file", context, {})
                except Exception as exc:
                    trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                    _mark_parse_step_failed(run, "step7_publish_file", str(exc), trace)
                    session.add(run); session.commit()
                    raise
                context = step7.get("context", context)
                _set_parse_step_result(run, "step7_publish_file", {"trace": step7.get("trace"), "result": step7.get("result")})
                _set_parse_step(run, "step7_publish_file", "done")
                session.add(run); session.commit()

                _set_parse_step(run, "step8_fetch_chunks", "running"); session.add(run); session.commit()
                kn_ids = context.get("kn_ids") if isinstance(context.get("kn_ids"), list) else []
                chunk_count = 0
                file_chunks: list[dict] = []
                pages = ((step6.get("result") or {}).get("data", {}).get("pages") or (step6.get("result") or {}).get("pages") or []) if isinstance(step6.get("result"), dict) else []
                if not pages:
                    step6_trace_body = (((step6.get("trace") or {}).get("response") or {}).get("body")) or {}
                    if isinstance(step6_trace_body, dict):
                        data_part = step6_trace_body.get("data")
                        if isinstance(data_part, dict) and isinstance(data_part.get("pages"), list):
                            pages = data_part.get("pages") or []
                        elif isinstance(step6_trace_body.get("pages"), list):
                            pages = step6_trace_body.get("pages") or []
                file_name_map = {str(item.get("id")): item.get("name") for item in pages if isinstance(item, dict)}
                for kn_id in kn_ids:
                    try:
                        nodes = adapter.fetch_chunks(str(kn_id))
                    except Exception as exc:
                        trace = exc.trace if isinstance(exc, InternalV1AdapterError) and hasattr(exc, "trace") else None
                        _mark_parse_step_failed(run, "step8_fetch_chunks", str(exc), trace)
                        session.add(run); session.commit()
                        raise
                    
                    file_name = file_name_map.get(str(kn_id))
                    chunk_count += len(nodes)
                    
                    # Store raw JSON to MongoDB
                    try:
                        from app.db.mongo import MongoDBClient
                        from datetime import datetime
                        db = MongoDBClient.get_db()
                        db.chunk_snapshots.insert_one({
                            "run_id": run.id,
                            "space_id": context.get("target_space_id") or context.get("space_id"),
                            "kn_id": str(kn_id),
                            "file_name": file_name,
                            "raw_data": nodes,
                            "created_at": datetime.utcnow()
                        })
                    except Exception as mongo_exc:
                        print(f"Failed to save chunk snapshot to MongoDB: {mongo_exc}")

                    file_chunks.append(
                        {
                            "kn_id": str(kn_id),
                            "file_name": file_name,
                            "chunk_count": len(nodes),
                            "chunks": [], # Don't store huge JSON array in PostgreSQL anymore
                        }
                    )
                run.chunk_count = chunk_count
                _set_parse_step(run, "step8_fetch_chunks", "done", note=f"kn_ids={len(kn_ids)}")
                _set_parse_step_result(run, "step8_fetch_chunks", {"file_chunks": file_chunks})
                session.add(run); session.commit()

                from sqlalchemy.orm.attributes import flag_modified
                api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
                runtime = dict(api_plan.get("runtime")) if isinstance(api_plan.get("runtime"), dict) else {}
                runtime.update({"space_id": context.get("target_space_id") or context.get("space_id"), "kn_ids": kn_ids, "file_chunks": file_chunks})
                api_plan["runtime"] = runtime
                run.api_plan = api_plan
                flag_modified(run, "api_plan")
            else:
                upload_file_api = resolve_target_capability(target, "ingestion", "upload_file", required=True)
                trigger_vectorize_api = resolve_target_capability(target, "ingestion", "trigger_vectorize", required=False)
                parse_status_api = resolve_target_capability(target, "ingestion", "parse_status", required=False)
                token = upload_file_api.get("token") or trigger_vectorize_api.get("token") or parse_status_api.get("token")
                _set_parse_step(run, "upload_file", "running"); session.add(run); session.commit()
                upload_results: list[dict] = []
                for doc in docs:
                    if not doc.stored_path:
                        continue
                    with storage.open_local_path(doc.stored_path) as local_path:
                        upload_resp = _upload_file(upload_file_api["url"], Path(local_path), token=token)
                    upload_results.append({"file": doc.filename, "response": upload_resp})
                _set_parse_step(run, "upload_file", "done", note=f"已上传 {len(docs)} 个文件")
                _set_parse_step_result(run, "upload_file", {"uploads": upload_results})
                session.add(run); session.commit()
                if trigger_vectorize_api.get("url"):
                    _set_parse_step(run, "trigger_vectorize", "running"); session.add(run); session.commit()
                    trigger_resp = _request_json("POST", trigger_vectorize_api["url"], body={}, token=token)
                    _set_parse_step(run, "trigger_vectorize", "done")
                    _set_parse_step_result(run, "trigger_vectorize", {"response": trigger_resp})
                    session.add(run); session.commit()
                if parse_status_api.get("url"):
                    _set_parse_step(run, "parse_status", "running"); session.add(run); session.commit()
                    parse_status_resp = _request_json("POST", parse_status_api["url"], body={}, token=token)
                    _set_parse_step(run, "parse_status", "done")
                    _set_parse_step_result(run, "parse_status", {"response": parse_status_resp})
                    session.add(run); session.commit()

            run.status = "COMPLETED"
            
            # Generate Sandbox Record if we got a space_id
            if adapter_type == "internal_v1" and (context.get("target_space_id") or context.get("space_id")):
                from app.db.models import Sandbox
                sandbox = Sandbox(
                    space_id=str(context.get("target_space_id") or context.get("space_id")),
                    target_id=run.target_id,
                    suite_id=run.suite_id,
                    status="ACTIVE",
                    doc_count=run.doc_count,
                    chunk_count=run.chunk_count
                )
                session.add(sandbox)
                
        except Exception as exc:
            run.status = "FAILED"
            from sqlalchemy.orm.attributes import flag_modified
            api_plan = dict(run.api_plan) if isinstance(run.api_plan, dict) else {}
            api_plan["error"] = {"message": str(exc), "type": exc.__class__.__name__}
            process_steps = list(api_plan.get("process_steps")) if isinstance(api_plan.get("process_steps"), list) else []
            if process_steps and not any(step.get("status") in {"failed", "running", "done"} for step in process_steps if isinstance(step, dict)):
                step0 = dict(process_steps[0])
                step0["status"] = "failed"
                step0["note"] = str(exc)
                process_steps[0] = step0
                api_plan["process_steps"] = process_steps
            run.api_plan = api_plan
            flag_modified(run, "api_plan")
        finally:
            run.duration = int(max(0, time.perf_counter() - started))
            session.add(run)
            session.commit()
    return "Done"


@celery_app.task(name="app.tasks.run_evaluation", bind=True, max_retries=0)
def run_evaluation(self, run_id: str, suite_id: str, target_id: str):
    with Session(engine) as session:
        run = session.get(EvalRun, run_id)
        target = session.get(TargetConfig, target_id)
        if not run:
            return "Run not found"
        if not target:
            return "Target not found"
        run.status = "RUNNING"
        run.started_at = datetime.utcnow()
        session.commit()

        try:
            qas = session.exec(select(GoldenQA).where(GoldenQA.suite_id == suite_id)).all()
            schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
            adapter_type = schema.get("adapter_type")
            if adapter_type == "internal_v1":
                execute_internal_v1_flow(run=run, suite_id=suite_id, target=target, qas=qas, session=session)
            else:
                raise InternalV1AdapterError("当前已关闭模拟评测分支，请将目标环境切换为内部系统适配器并配置双 URL")
            run.status = "COMPLETED"
        except Exception as e:
            run.status = "FAILED"
            run.error_message = str(e)
        finally:
            run.ended_at = datetime.utcnow()
            session.commit()
    return "Done"
