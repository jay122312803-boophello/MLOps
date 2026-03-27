import json
import time
from urllib import request


BASE = "http://127.0.0.1:8000/api"


def get(path: str):
    with request.urlopen(f"{BASE}{path}") as resp:
        return json.loads(resp.read().decode("utf-8"))


def post(path: str, payload: dict):
    req = request.Request(
        f"{BASE}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
    )
    with request.urlopen(req) as resp:
        return json.loads(resp.read().decode("utf-8"))


def main():
    bootstrap = get("/assets/bootstrap")
    suite_id = bootstrap["suite_cards"][0]["id"]
    target_id = bootstrap["targets"][0]["id"]
    started = post(
        "/evals/run",
        {"suite_id": suite_id, "target_id": target_id, "target_system_version": "live-panel"},
    )
    run_id = started["run_id"]
    print("RUN_ID", run_id)
    for _ in range(6):
        time.sleep(1)
        process = get(f"/evals/runs/{run_id}/process")
        metrics = get(f"/evals/runs/{run_id}/live-metrics")
        print(
            "PROCESS",
            process["status"],
            [item["status"] for item in process["steps"]],
            "METRICS",
            metrics["evaluated_queries"],
            "/",
            metrics["total_queries"],
            metrics["distribution"],
        )
        if process["status"] in {"COMPLETED", "FAILED"}:
            break


if __name__ == "__main__":
    main()
