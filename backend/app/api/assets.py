from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List
from sqlalchemy import delete as sa_delete
from app.db.database import get_session
from app.db.models import TestSuite, GoldenQA, TargetConfig, EvalRun, TraceSnapshot, ParseRun
from app.schemas import TestSuiteCreate, TestSuiteUpdate, GoldenQACreate, GoldenQAUpdate

router = APIRouter()

@router.get("/assets/bootstrap")
def get_assets_bootstrap(session: Session = Depends(get_session)):
    suites = session.exec(select(TestSuite)).all()
    targets = session.exec(select(TargetConfig)).all()
    qas = session.exec(select(GoldenQA)).all()
    qa_count_map: dict[str, int] = {}
    for qa in qas:
        qa_count_map[qa.suite_id] = qa_count_map.get(qa.suite_id, 0) + 1
    suite_cards = [
        {
            "id": suite.id,
            "name": suite.name,
            "description": suite.description,
            "qa_count": qa_count_map.get(suite.id, 0),
            "created_at": suite.created_at,
        }
        for suite in suites
    ]
    return {
        "suite_cards": suite_cards,
        "targets": targets,
        "non_db_materials": {},
    }

@router.post("/suites/", response_model=TestSuite)
def create_suite(body: TestSuiteCreate, session: Session = Depends(get_session)):
    suite = TestSuite(name=body.name, description=body.description)
    session.add(suite)
    session.commit()
    session.refresh(suite)
    return suite

@router.get("/suites/", response_model=List[TestSuite])
def get_suites(session: Session = Depends(get_session)):
    return session.exec(select(TestSuite)).all()

@router.put("/suites/{suite_id}", response_model=TestSuite)
def update_suite(suite_id: str, body: TestSuiteUpdate, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, suite_id)
    if not suite:
        raise HTTPException(status_code=404, detail="suite not found")
    suite.name = body.name
    suite.description = body.description
    session.add(suite)
    session.commit()
    session.refresh(suite)
    return suite

@router.delete("/suites/{suite_id}")
def delete_suite(suite_id: str, session: Session = Depends(get_session)):
    suite = session.get(TestSuite, suite_id)
    if not suite:
        raise HTTPException(status_code=404, detail="suite not found")
    run_ids = session.exec(select(EvalRun.id).where(EvalRun.suite_id == suite_id)).all()
    if run_ids:
        session.exec(sa_delete(TraceSnapshot).where(TraceSnapshot.run_id.in_(run_ids)))
    session.exec(sa_delete(EvalRun).where(EvalRun.suite_id == suite_id))
    session.exec(sa_delete(ParseRun).where(ParseRun.suite_id == suite_id))
    session.exec(sa_delete(GoldenQA).where(GoldenQA.suite_id == suite_id))
    session.delete(suite)
    session.commit()
    return {"ok": True}

@router.post("/golden_qa/", response_model=GoldenQA)
def create_golden_qa(body: GoldenQACreate, session: Session = Depends(get_session)):
    qa = GoldenQA(
        suite_id=body.suite_id,
        query=body.query,
        expected_answer=body.expected_answer,
        reference_context=body.reference_context
    )
    session.add(qa)
    session.commit()
    session.refresh(qa)
    return qa

@router.get("/suites/{suite_id}/golden_qa", response_model=List[GoldenQA])
def get_suite_qas(suite_id: str, session: Session = Depends(get_session)):
    return session.exec(select(GoldenQA).where(GoldenQA.suite_id == suite_id)).all()

@router.put("/golden_qa/{qa_id}", response_model=GoldenQA)
def update_golden_qa(qa_id: str, body: GoldenQAUpdate, session: Session = Depends(get_session)):
    qa = session.get(GoldenQA, qa_id)
    if not qa:
        raise HTTPException(status_code=404, detail="golden qa not found")
    qa.query = body.query
    qa.expected_answer = body.expected_answer
    if body.reference_context is not None:
        qa.reference_context = body.reference_context
    session.add(qa)
    session.commit()
    session.refresh(qa)
    return qa

@router.delete("/golden_qa/{qa_id}")
def delete_golden_qa(qa_id: str, session: Session = Depends(get_session)):
    qa = session.get(GoldenQA, qa_id)
    if not qa:
        raise HTTPException(status_code=404, detail="golden qa not found")
    session.delete(qa)
    session.commit()
    return {"ok": True}

@router.get("/suites/{suite_id}/docs")
def get_suite_docs(suite_id: str):
    return []
