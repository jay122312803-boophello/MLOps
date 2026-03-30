import uuid
from typing import Any

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlmodel import Session

from app.core.database import get_session
from app.models.domain import TargetConfig
from app.utils.file_storage import storage
from app.utils.internal_v1_adapter import InternalV1Adapter, InternalV1AdapterError, InternalV1Config

router = APIRouter()


class ExecuteStepBody(BaseModel):
    target_id: str
    step_key: str
    context: dict[str, Any] = {}
    overrides: dict[str, Any] = {}


def _create_adapter(target: TargetConfig) -> tuple[InternalV1Adapter, dict[str, Any]]:
    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    adapter_type = schema.get("adapter_type")
    if adapter_type != "internal_v1":
        raise HTTPException(status_code=400, detail="当前目标环境未启用内部系统适配器")
    internal_cfg = schema.get("internal_v1", {}) if isinstance(schema.get("internal_v1"), dict) else {}
    management_url = internal_cfg.get("management_url") or schema.get("management_url")
    inference_url = internal_cfg.get("inference_url") or schema.get("inference_url")
    if not management_url or not inference_url:
        raise HTTPException(status_code=400, detail="内部适配器缺少管理服务地址或推理服务地址")
    adapter = InternalV1Adapter(
        InternalV1Config(
            management_url=str(management_url),
            inference_url=str(inference_url),
            auth_token=target.auth_token,
            management_headers=internal_cfg.get("management_headers") if isinstance(internal_cfg.get("management_headers"), dict) else {},
            inference_headers=internal_cfg.get("inference_headers") if isinstance(internal_cfg.get("inference_headers"), dict) else {},
            poll_max_retries=int(internal_cfg.get("poll_max_retries", 60)),
            poll_interval_seconds=int(internal_cfg.get("poll_interval_seconds", 5)),
            request_timeout_seconds=int(internal_cfg.get("request_timeout_seconds", 60)),
            templates=internal_cfg.get("templates") if isinstance(internal_cfg.get("templates"), dict) else None,
        )
    )
    return adapter, internal_cfg


@router.post("/diagnostics/probe-file")
async def upload_probe_file(file: UploadFile = File(...)):
    safe_name = (file.filename or f"probe_{uuid.uuid4().hex}.txt").split("/")[-1].split("\\")[-1]
    probe_id = uuid.uuid4().hex
    object_key = storage.build_probe_key(probe_id, safe_name)
    try:
        size = storage.upload_upload_file(file, object_key)
    except ValueError:
        raise HTTPException(status_code=400, detail="empty probe file")
    return {"token": storage.to_locator(object_key), "filename": safe_name, "size": size}


@router.post("/diagnostics/execute-step")
def execute_step(body: ExecuteStepBody, session: Session = Depends(get_session)):
    target = session.get(TargetConfig, body.target_id)
    if not target:
        raise HTTPException(status_code=404, detail="target not found")
    adapter, _ = _create_adapter(target)
    context = dict(body.context or {})
    try:
        probe_locator = context.get("probe_file_path")
        if isinstance(probe_locator, str) and probe_locator:
            with storage.open_local_path(probe_locator) as local_path:
                context["probe_file_path"] = str(local_path)
                result = adapter.execute_diagnostic_step(body.step_key, context, body.overrides or {})
        else:
            result = adapter.execute_diagnostic_step(body.step_key, context, body.overrides or {})
    except InternalV1AdapterError as exc:
        return {
            "ok": False,
            "step_key": body.step_key,
            "error_message": str(exc),
            "context": context,
            "trace": exc.trace if hasattr(exc, "trace") else None,
        }
    return {"ok": True, **result}
