from sqlmodel import Session, select
from app.core.database import engine
from app.models.domain import TargetConfig
import json

with Session(engine) as session:
    targets = session.exec(select(TargetConfig)).all()
    for t in targets:
        schema = t.schema_mapping
        if isinstance(schema, dict) and "internal_v1" in schema:
            templates = schema["internal_v1"].get("templates", {})
            endpoints = templates.get("endpoints", {})
            step9 = endpoints.get("step9_execute_qa", {})
            req = step9.get("request", {})
            body = req.get("body", {})
            print("DB Body:", body)
