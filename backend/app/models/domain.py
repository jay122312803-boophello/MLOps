from sqlmodel import SQLModel, Field
from typing import Optional, Any
from datetime import datetime
from sqlalchemy import Column, JSON
import uuid


class TestSuite(SQLModel, table=True):
    __tablename__ = "test_suite"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    name: str
    description: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)


class GoldenQA(SQLModel, table=True):
    __tablename__ = "golden_qa"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    suite_id: str = Field(foreign_key="test_suite.id")
    query: str
    expected_answer: str
    reference_context: Optional[str] = None


class TestDocument(SQLModel, table=True):
    __tablename__ = "test_document"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    suite_id: str = Field(foreign_key="test_suite.id")
    filename: str
    stored_path: str
    file_size: int = Field(default=0)
    mime_type: Optional[str] = None
    uploaded_at: datetime = Field(default_factory=datetime.utcnow)


class TargetConfig(SQLModel, table=True):
    __tablename__ = "target_config"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    name: str
    api_url: str
    auth_token: Optional[str] = None
    schema_mapping: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))


class EvalRun(SQLModel, table=True):
    __tablename__ = "eval_run"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    suite_id: str = Field(foreign_key="test_suite.id")
    target_id: str = Field(foreign_key="target_config.id")
    run_id: str = Field(default_factory=lambda: f"RUN_{uuid.uuid4().hex[:10].upper()}")
    status: str = Field(default="PENDING")
    target_system_version: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    started_at: Optional[datetime] = None
    ended_at: Optional[datetime] = None


class Sandbox(SQLModel, table=True):
    __tablename__ = "sandbox"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    space_id: str
    target_id: str = Field(foreign_key="target_config.id")
    suite_id: str = Field(foreign_key="test_suite.id")
    status: str = Field(default="CREATING")  # CREATING, ACTIVE, DESTROYED, REMOTE_LOST
    doc_count: int = Field(default=0)
    chunk_count: int = Field(default=0)
    created_at: datetime = Field(default_factory=datetime.utcnow)
    updated_at: datetime = Field(default_factory=datetime.utcnow)


class ParseRun(SQLModel, table=True):
    __tablename__ = "parse_run"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    suite_id: str = Field(foreign_key="test_suite.id")
    target_id: str = Field(foreign_key="target_config.id")
    status: str = Field(default="RUNNING")
    doc_count: int = Field(default=0)
    chunk_count: int = Field(default=0)
    duration: int = Field(default=0)
    api_plan: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=datetime.utcnow)


class TraceSnapshot(SQLModel, table=True):
    __tablename__ = "trace_snapshot"
    id: Optional[str] = Field(default_factory=lambda: str(uuid.uuid4()), primary_key=True)
    run_id: str = Field(foreign_key="eval_run.id")
    qa_id: str = Field(foreign_key="golden_qa.id")
    query: str
    retrieved_chunks: list[str] = Field(default_factory=list, sa_column=Column(JSON))
    actual_answer: str
    raw_target_response: dict[str, Any] = Field(default_factory=dict, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=datetime.utcnow)
