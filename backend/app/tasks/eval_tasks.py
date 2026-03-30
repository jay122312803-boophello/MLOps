import json
from datetime import datetime
from sqlmodel import Session, select
from app.core.celery_app import celery_app
from app.core.database import engine
from app.models.domain import EvalRun, TraceSnapshot, GoldenQA, TargetConfig
from app.utils.internal_v1_adapter import InternalV1Adapter, InternalV1AdapterError, InternalV1Config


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

    kn_ids = []
    simple_chunks: list[str] = []

    # Pre-flight Check: Verify spaceId still exists
    try:
        adapter.execute_diagnostic_step("step6_poll_file_list", {"target_space_id": space_id, "space_id": space_id})
    except Exception as exc:
        raise InternalV1AdapterError(f"该沙箱在远端测试环境中已被物理清理，无法进行评测: spaceId={space_id}")

    # Fetch some chunks for display from MongoDB instead of remote to save time
    try:
        from app.core.mongo import MongoDBClient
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
        
        # Extract real chunks with metadata from chat_trace
        retrieved_chunks = []
        try:
            trace_events = qa_result.get("trace", [])
            for event in trace_events:
                if event.get("event") == "chat_trace":
                    data = event.get("data", {})
                    if isinstance(data, str):
                        data = json.loads(data)
                    
                    # Extract from search_result -> context_items
                    search_result = data.get("search_result", {})
                    context_items = search_result.get("context_items", [])
                    
                    # Also try direct context_items just in case
                    if not context_items:
                        context_items = data.get("context_items", [])

                    for item in context_items:
                        # Handle both nested 'retrieved_file' and flat structures
                        retrieved_file = item.get("retrieved_file", {}) or item
                        
                        # Get document name
                        file_detail = retrieved_file.get("file_detail", {})
                        doc_name = file_detail.get("name") or retrieved_file.get("kn_id", "Unknown")
                        
                        # Get similarity score
                        score = retrieved_file.get("similarity", 0.0)
                        
                        # Get chunk text
                        context = item.get("context") or retrieved_file.get("raw_content", "") or item.get("text", "")
                        
                        if context:
                            retrieved_chunks.append({
                                "text": context,
                                "score": score,
                                "doc_name": doc_name
                            })
        except Exception:
            pass

        # Fallback to simple chunks if no real chunks found (e.g. non-rag query)
        if not retrieved_chunks:
            retrieved_chunks = [{"text": chunk, "score": 0.0, "doc_name": "Unknown"} for chunk in simple_chunks[:5]]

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
