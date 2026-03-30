from fastapi import APIRouter, Depends, HTTPException
from sqlmodel import Session, select
from typing import List, Dict, Any
from app.core.database import get_session
from app.models.domain import TargetConfig, Sandbox, TestSuite
from app.utils.target_capabilities import resolve_target_capability

router = APIRouter()

@router.get("/sandboxes")
def get_sandboxes(session: Session = Depends(get_session)):
    sandboxes = session.exec(select(Sandbox).order_by(Sandbox.created_at.desc())).all()
    suite_map = {item.id: item.name for item in session.exec(select(TestSuite)).all()}
    target_map = {item.id: item.name for item in session.exec(select(TargetConfig)).all()}
    
    result = []
    for sb in sandboxes:
        result.append(
            {
                "id": sb.id,
                "space_id": sb.space_id,
                "target_id": sb.target_id,
                "target_name": target_map.get(sb.target_id, "Unknown"),
                "suite_id": sb.suite_id,
                "suite_name": suite_map.get(sb.suite_id, "Unknown"),
                "created_at": sb.created_at.isoformat() if sb.created_at else None,
                "updated_at": sb.updated_at.isoformat() if sb.updated_at else None,
                "status": sb.status,
                "doc_count": sb.doc_count,
                "chunk_count": sb.chunk_count,
            }
        )
    return result

@router.post("/sandboxes/{sandbox_id}/sync")
def sync_sandbox(sandbox_id: str, session: Session = Depends(get_session)):
    sandbox = session.get(Sandbox, sandbox_id)
    if not sandbox:
        raise HTTPException(status_code=404, detail="sandbox not found")
        
    target = session.get(TargetConfig, sandbox.target_id)
    if not target:
        return {"ok": False, "status": sandbox.status, "message": "Target missing"}
        
    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    adapter_type = schema.get("adapter_type")
    if adapter_type == "internal_v1":
        internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
        management_url = internal_cfg.get("management_url") or schema.get("management_url")
        inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
        if management_url and inference_url:
            from app.utils.internal_v1_adapter import InternalV1Adapter, InternalV1Config
            adapter = InternalV1Adapter(
                InternalV1Config(
                    management_url=str(management_url),
                    inference_url=str(inference_url),
                    auth_token=target.auth_token,
                    management_headers=internal_cfg.get("management_headers") if isinstance(internal_cfg.get("management_headers"), dict) else {},
                    inference_headers=internal_cfg.get("inference_headers") if isinstance(internal_cfg.get("inference_headers"), dict) else {},
                    poll_max_retries=1,
                    poll_interval_seconds=1,
                    request_timeout_seconds=5,
                    templates=internal_cfg.get("templates") if isinstance(internal_cfg.get("templates"), dict) else None,
                )
            )
            try:
                # Use step6 to check if it exists
                adapter.execute_diagnostic_step("step6_poll_file_list", {"target_space_id": sandbox.space_id, "space_id": sandbox.space_id})
                if sandbox.status != "ACTIVE":
                    sandbox.status = "ACTIVE"
                    session.add(sandbox)
                    session.commit()
            except Exception:
                if sandbox.status == "ACTIVE":
                    sandbox.status = "REMOTE_LOST"
                    session.add(sandbox)
                    session.commit()
                    
    return {"ok": True, "status": sandbox.status}
def delete_sandbox(sandbox_id: str, session: Session = Depends(get_session)):
    sandbox = session.get(Sandbox, sandbox_id)
    if not sandbox:
        raise HTTPException(status_code=404, detail="sandbox not found")
        
    target = session.get(TargetConfig, sandbox.target_id)
    cleanup_api = None
    if target:
        cleanup_api = resolve_target_capability(target, "lifecycle", "cleanup", required=False).get("url")
        
    sandbox.status = "DESTROYED"
    session.add(sandbox)
    session.commit()
    return {"ok": True, "message": f"Sandbox {sandbox_id} deleted", "api_plan": {"lifecycle": {"cleanup": cleanup_api}}}
