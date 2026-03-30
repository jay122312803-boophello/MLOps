from pydantic import BaseModel
from typing import Optional, Any

class TestSuiteCreate(BaseModel):
    name: str
    description: Optional[str] = None

class TestSuiteUpdate(BaseModel):
    name: str
    description: Optional[str] = None

class GoldenQACreate(BaseModel):
    suite_id: str
    query: str
    expected_answer: str
    reference_context: Optional[str] = None

class GoldenQAUpdate(BaseModel):
    query: str
    expected_answer: str
    reference_context: Optional[str] = None

class TargetConfigCreate(BaseModel):
    name: str
    api_url: str
    auth_token: Optional[str] = None
    schema_mapping: dict[str, Any] = {}

class TargetConfigUpdate(BaseModel):
    name: str
    api_url: str
    auth_token: Optional[str] = None
    schema_mapping: dict[str, Any] = {}

class EvalRunCreate(BaseModel):
    suite_id: str
    target_id: str
    target_system_version: Optional[str] = None

class ParseRunCreate(BaseModel):
    suite_id: str
    target_id: str
