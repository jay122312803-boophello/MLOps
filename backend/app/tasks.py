from datetime import datetime
from .celery_app import celery_app
from sqlmodel import Session, select
from .db.database import engine
from .db.models import EvalRun, TraceSnapshot, GoldenQA, TargetConfig
from .internal_v1_adapter import InternalV1Adapter, InternalV1AdapterError, InternalV1Config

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

    local_files = internal_cfg.get("upload_files") if isinstance(internal_cfg.get("upload_files"), list) else []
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
    setup = adapter.setup_environment(
        space_name=f"mlops-test-{run.id[:6]}",
        description=f"run-{run.run_id}",
        local_files=[str(file_item) for file_item in local_files],
        file_field=str(internal_cfg.get("upload_file_field", "file")),
    )
    space_id = str(setup.get("space_id", ""))
    kn_ids = [str(item) for item in (setup.get("kn_ids") or [])]
    simple_chunks: list[str] = []
    for kn_id in kn_ids[:3]:
        chunk_nodes = adapter.fetch_chunks(kn_id)
        for node in chunk_nodes[:3]:
            for paragraph in node.get("paragraphs", []):
                if isinstance(paragraph, str) and paragraph.strip():
                    simple_chunks.append(paragraph.strip())
    for qa in qas:
        qa_result = adapter.execute_qa(query=qa.query, space_id=space_id)
        retrieved_chunks = []
        for item in qa_result.get("chunks", []):
            raw_content = item.get("raw_content")
            similarity = item.get("similarity")
            if isinstance(raw_content, str) and raw_content.strip():
                score_text = f"{float(similarity):.4f}" if isinstance(similarity, (int, float)) else "n/a"
                retrieved_chunks.append(f"[score={score_text}] {raw_content}")
        if not retrieved_chunks and simple_chunks:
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
