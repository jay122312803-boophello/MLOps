from fastapi import APIRouter, Depends
from sqlmodel import Session, select
from app.db.database import get_session
from app.db.models import TestSuite, TargetConfig
from app.target_capabilities import resolve_target_capability

router = APIRouter()

MOCK_SANDBOXES = []

@router.get("/sandboxes")
def get_sandboxes(session: Session = Depends(get_session)):
    global MOCK_SANDBOXES
    
    if not MOCK_SANDBOXES:
        suites = session.exec(select(TestSuite)).all()
        targets = session.exec(select(TargetConfig)).all()
        
        suite_id = suites[0].id if suites else "suite_1"
        target_id = targets[0].id if targets else "target_1"
        
        MOCK_SANDBOXES = [
            {
                "id": "kb_mock_991",
                "target_id": target_id,
                "suite_id": suite_id,
                "created_at": "2026-03-29T10:00:00Z",
                "status": "alive"
            },
            {
                "id": "kb_mock_992",
                "target_id": targets[1].id if len(targets) > 1 else target_id,
                "suite_id": suites[1].id if len(suites) > 1 else suite_id,
                "created_at": "2026-03-29T11:30:00Z",
                "status": "indexing"
            },
            {
                "id": "kb_mock_993",
                "target_id": target_id,
                "suite_id": suites[2].id if len(suites) > 2 else suite_id,
                "created_at": "2026-03-28T10:00:00Z",
                "status": "error"
            },
            {
                "id": "kb_mock_994",
                "target_id": targets[1].id if len(targets) > 1 else target_id,
                "suite_id": suites[1].id if len(suites) > 1 else suite_id,
                "created_at": "2026-03-28T15:30:00Z",
                "status": "destroyed"
            }
        ]
        
    return MOCK_SANDBOXES

@router.delete("/sandboxes/{sandbox_id}")
def delete_sandbox(sandbox_id: str, session: Session = Depends(get_session)):
    global MOCK_SANDBOXES
    cleanup_api = None
    for sb in MOCK_SANDBOXES:
        if sb["id"] == sandbox_id:
            target = session.get(TargetConfig, sb["target_id"])
            if target:
                cleanup_api = resolve_target_capability(target, "lifecycle", "cleanup", required=True)["url"]
            sb["status"] = "destroyed"
            break
    return {"ok": True, "message": f"Sandbox {sandbox_id} deleted", "api_plan": {"lifecycle": {"cleanup": cleanup_api}}}
