from fastapi import APIRouter, Depends, HTTPException
from fastapi import UploadFile, File
from sqlmodel import Session, select
from typing import List
from sqlalchemy import delete as sa_delete
from pathlib import Path
import os
import uuid
from app.db.database import get_session
from app.db.models import TestSuite, GoldenQA, TargetConfig, EvalRun, TraceSnapshot, ParseRun, TestDocument
from app.schemas import TestSuiteCreate, TestSuiteUpdate, GoldenQACreate, GoldenQAUpdate

router = APIRouter()
STORAGE_ROOT = Path(__file__).resolve().parents[2] / "storage" / "test_docs"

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

@router.get("/suites/")
def get_suites(session: Session = Depends(get_session)):
    suites = session.exec(select(TestSuite)).all()
    qas = session.exec(select(GoldenQA)).all()
    docs = session.exec(select(TestDocument)).all()
    qa_count_map: dict[str, int] = {}
    doc_count_map: dict[str, int] = {}
    for qa in qas:
        qa_count_map[qa.suite_id] = qa_count_map.get(qa.suite_id, 0) + 1
    for doc in docs:
        doc_count_map[doc.suite_id] = doc_count_map.get(doc.suite_id, 0) + 1
    return [
        {
            "id": suite.id,
            "name": suite.name,
            "description": suite.description,
            "created_at": suite.created_at,
            "qa_count": qa_count_map.get(suite.id, 0),
            "doc_count": doc_count_map.get(suite.id, 0),
        }
        for suite in suites
    ]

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
    docs = session.exec(select(TestDocument).where(TestDocument.suite_id == suite_id)).all()
    for doc in docs:
        if doc.stored_path:
            try:
                os.remove(doc.stored_path)
            except FileNotFoundError:
                pass
    session.exec(sa_delete(TestDocument).where(TestDocument.suite_id == suite_id))
    session.delete(suite)
    session.commit()
    suite_dir = STORAGE_ROOT / suite_id
    if suite_dir.exists():
        try:
            suite_dir.rmdir()
        except OSError:
            pass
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
def get_suite_docs(suite_id: str, session: Session = Depends(get_session)):
    docs = session.exec(
        select(TestDocument).where(TestDocument.suite_id == suite_id).order_by(TestDocument.uploaded_at.desc())
    ).all()
    return [
        {
            "id": doc.id,
            "filename": doc.filename,
            "size": f"{round(doc.file_size / 1024, 1)} KB" if doc.file_size < 1024 * 1024 else f"{round(doc.file_size / (1024 * 1024), 2)} MB",
            "uploaded_at": doc.uploaded_at.isoformat(),
            "mime_type": doc.mime_type,
            "file_size": doc.file_size,
        }
        for doc in docs
    ]


@router.post("/suites/{suite_id}/docs")
async def upload_suite_doc(
    suite_id: str,
    file: UploadFile = File(...),
    session: Session = Depends(get_session)
):
    suite = session.get(TestSuite, suite_id)
    if not suite:
        raise HTTPException(status_code=404, detail="suite not found")
    safe_name = Path(file.filename or f"file_{uuid.uuid4().hex}").name
    suite_dir = STORAGE_ROOT / suite_id
    suite_dir.mkdir(parents=True, exist_ok=True)
    stored_name = f"{uuid.uuid4().hex}_{safe_name}"
    stored_path = suite_dir / stored_name
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="empty file")
    with stored_path.open("wb") as f:
        f.write(content)
    doc = TestDocument(
        suite_id=suite_id,
        filename=safe_name,
        stored_path=str(stored_path),
        file_size=len(content),
        mime_type=file.content_type,
    )
    session.add(doc)
    session.commit()
    session.refresh(doc)
    return {
        "id": doc.id,
        "filename": doc.filename,
        "size": f"{round(doc.file_size / 1024, 1)} KB" if doc.file_size < 1024 * 1024 else f"{round(doc.file_size / (1024 * 1024), 2)} MB",
        "uploaded_at": doc.uploaded_at.isoformat(),
        "mime_type": doc.mime_type,
        "file_size": doc.file_size,
    }


@router.delete("/suites/{suite_id}/docs/{doc_id}")
def delete_suite_doc(suite_id: str, doc_id: str, session: Session = Depends(get_session)):
    doc = session.get(TestDocument, doc_id)
    if not doc or doc.suite_id != suite_id:
        raise HTTPException(status_code=404, detail="doc not found")
    if doc.stored_path:
        try:
            os.remove(doc.stored_path)
        except FileNotFoundError:
            pass
    session.delete(doc)
    session.commit()
    return {"ok": True}
