from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from app.db.database import get_session
from app.db.models import TargetConfig, EvalRun
from app.target_capabilities import resolve_target_capability

router = APIRouter()

@router.get("/sandboxes")
def get_sandboxes(session: Session = Depends(get_session)):
    runs = session.exec(select(EvalRun).where(EvalRun.target_system_version.is_not(None)).order_by(EvalRun.created_at.desc())).all()
    sandboxes = []
    for run in runs:
        if not run.target_system_version:
            continue
        status = "alive"
        if run.status == "RUNNING":
            status = "indexing"
        elif run.status == "FAILED":
            status = "error"
        sandboxes.append(
            {
                "id": run.target_system_version,
                "target_id": run.target_id,
                "suite_id": run.suite_id,
                "created_at": run.created_at.isoformat() if run.created_at else None,
                "status": status,
            }
        )
    return sandboxes

@router.delete("/sandboxes/{sandbox_id}")
def delete_sandbox(sandbox_id: str, session: Session = Depends(get_session)):
    run = session.exec(
        select(EvalRun)
        .where(EvalRun.target_system_version == sandbox_id)
        .order_by(EvalRun.created_at.desc())
    ).first()
    if not run:
        raise HTTPException(status_code=404, detail="sandbox not found")
    target = session.get(TargetConfig, run.target_id)
    cleanup_api = None
    if target:
        cleanup_api = resolve_target_capability(target, "lifecycle", "cleanup", required=False)["url"]
    run.target_system_version = None
    session.add(run)
    session.commit()
    return {"ok": True, "message": f"Sandbox {sandbox_id} deleted", "api_plan": {"lifecycle": {"cleanup": cleanup_api}}}
