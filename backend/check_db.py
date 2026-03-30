from sqlmodel import Session, select
from app.core.database import engine
from app.models.domain import TraceSnapshot
import json

with Session(engine) as session:
    snapshots = session.exec(select(TraceSnapshot).order_by(TraceSnapshot.created_at.desc()).limit(1)).all()
    for s in snapshots:
        print("run_id:", s.run_id)
        print("query:", s.query)
        print("actual_answer:", s.actual_answer)
        print("retrieved_chunks:", s.retrieved_chunks)
        print("raw:", json.dumps(s.raw_target_response, ensure_ascii=False)[:500])
        print("---")
