import json
import time
from datetime import datetime
from pathlib import Path
from .celery_app import celery_app
from sqlmodel import Session, select
from .db.database import engine
from .db.models import EvalRun, TraceSnapshot, GoldenQA
from .settings import settings


MOCK_FILE = Path(__file__).parent / "static" / "target_mock.json"
PROCESS_FILE = Path(__file__).parent / "static" / "eval_process_template.json"


def load_mock_payload() -> dict:
    with MOCK_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def load_process_payload() -> dict:
    with PROCESS_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def create_temp_kb(run: EvalRun) -> str:
    return f"TEST_KB_{run.run_id}"


def wait_target_ready(timeout_seconds: int, interval_seconds: int) -> None:
    begin = time.time()
    while True:
        if time.time() - begin > timeout_seconds:
            raise TimeoutError(f"polling timeout over {timeout_seconds}s")
        if time.time() - begin >= interval_seconds * 2:
            return
        time.sleep(interval_seconds)


def ask_target_with_mock(query: str, payload: dict) -> dict:
    for item in payload.get("qa_cases", []):
        if item.get("query") == query:
            return item
    return payload.get("default_case", {"query": query, "answer": "", "chunks": []})


def cleanup_temp_kb(_kb_name: str) -> None:
    return None


@celery_app.task(name="app.tasks.run_evaluation", bind=True, max_retries=0)
def run_evaluation(self, run_id: str, suite_id: str, target_id: str):
    payload = load_mock_payload()
    process_payload = load_process_payload()
    kb_name = ""
    with Session(engine) as session:
        run = session.get(EvalRun, run_id)
        if not run:
            return "Run not found"
        run.status = "RUNNING"
        run.started_at = datetime.utcnow()
        session.commit()

        try:
            kb_name = create_temp_kb(run)
            steps = process_payload.get("steps", [])
            if steps:
                time.sleep(float(steps[0].get("duration_seconds", settings.poll_interval_seconds)))
            wait_target_ready(settings.poll_timeout_seconds, settings.poll_interval_seconds)
            if len(steps) > 1:
                time.sleep(float(steps[1].get("duration_seconds", settings.poll_interval_seconds)))
            qas = session.exec(select(GoldenQA).where(GoldenQA.suite_id == suite_id)).all()
            if len(steps) > 2:
                time.sleep(float(steps[2].get("duration_seconds", settings.poll_interval_seconds)))
            for qa in qas:
                mock_response = ask_target_with_mock(qa.query, payload)
                snapshot = TraceSnapshot(
                    run_id=run_id,
                    qa_id=qa.id,
                    query=qa.query,
                    retrieved_chunks=mock_response.get("chunks", []),
                    actual_answer=mock_response.get("answer", ""),
                    raw_target_response=mock_response,
                )
                session.add(snapshot)
                time.sleep(0.15)
            session.commit()
            if len(steps) > 3:
                time.sleep(float(steps[3].get("duration_seconds", settings.poll_interval_seconds)))
            run.status = "COMPLETED"
        except Exception as e:
            run.status = "FAILED"
            run.error_message = str(e)
        finally:
            if kb_name:
                cleanup_temp_kb(kb_name)
            if run.status == "COMPLETED" and len(process_payload.get("steps", [])) > 4:
                time.sleep(float(process_payload["steps"][4].get("duration_seconds", 0.5)))
            run.ended_at = datetime.utcnow()
            session.commit()
    return "Done"
