import json
from pathlib import Path
from sqlmodel import Session, select
from .db.models import TestSuite, TargetConfig, GoldenQA


SEED_FILE = Path(__file__).parent / "static" / "seed_assets.json"


def load_seed_payload() -> dict:
    with SEED_FILE.open("r", encoding="utf-8") as f:
        return json.load(f)


def seed_assets_if_empty(session: Session) -> None:
    payload = load_seed_payload()
    suite_id_map: dict[str, str] = {}
    existing_suites = {
        item.name: item
        for item in session.exec(select(TestSuite)).all()
    }
    existing_targets = {
        item.name: item
        for item in session.exec(select(TargetConfig)).all()
    }

    for item in payload.get("suites", []):
        suite = existing_suites.get(item["name"])
        if not suite:
            suite = TestSuite(name=item["name"], description=item.get("description"))
            session.add(suite)
            session.flush()
        suite_id_map[item["key"]] = suite.id

    for item in payload.get("targets", []):
        if item["name"] in existing_targets:
            continue
        target = TargetConfig(
            name=item["name"],
            api_url=item["api_url"],
            auth_token=item.get("auth_token"),
            schema_mapping=item.get("schema_mapping", {}),
        )
        session.add(target)

    existing_qas = {
        (item.suite_id, item.query)
        for item in session.exec(select(GoldenQA)).all()
    }

    for item in payload.get("golden_qas", []):
        suite_id = suite_id_map.get(item["suite_key"])
        if not suite_id:
            continue
        if (suite_id, item["query"]) in existing_qas:
            continue
        qa = GoldenQA(
            suite_id=suite_id,
            query=item["query"],
            expected_answer=item["expected_answer"],
        )
        session.add(qa)

    session.commit()
