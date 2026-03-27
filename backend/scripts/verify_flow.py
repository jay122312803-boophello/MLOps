import json
import time
from urllib import request


BASE_URL = "http://127.0.0.1:8000/api"


def post(path: str, payload: dict) -> dict:
    req = request.Request(
        f"{BASE_URL}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def get(path: str) -> list | dict:
    with request.urlopen(f"{BASE_URL}{path}") as resp:
        return json.loads(resp.read().decode("utf-8"))


def main() -> None:
    suite = post("/suites/", {"name": "verify-suite", "description": "phase1"})
    target = post(
        "/targets/",
        {
            "name": "verify-target",
            "api_url": "http://mock-rag.local",
            "schema_mapping": {"answer_path": "$.answer", "chunks_path": "$.chunks[*]"},
        },
    )
    post(
        "/golden_qa/",
        {
            "suite_id": suite["id"],
            "query": "q1",
            "expected_answer": "a1",
        },
    )
    run = post(
        "/evals/run",
        {
            "suite_id": suite["id"],
            "target_id": target["id"],
            "target_system_version": "verify-1",
        },
    )

    run_id = run["run_id"]
    status = "PENDING"
    for _ in range(30):
        runs = get("/evals/runs")
        matched = next((r for r in runs if r["id"] == run_id), None)
        status = matched["status"] if matched else "MISSING"
        if status in {"COMPLETED", "FAILED"}:
            break
        time.sleep(1)

    snapshots = get(f"/evals/runs/{run_id}/snapshots")
    print("RUN_STATUS", status)
    print("SNAPSHOT_COUNT", len(snapshots))
    print("HAS_CHUNKS", bool(snapshots and snapshots[0].get("retrieved_chunks")))


if __name__ == "__main__":
    main()
