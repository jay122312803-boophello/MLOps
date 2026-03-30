from typing import Any
from urllib.parse import urlparse

from fastapi import HTTPException

from app.models.domain import TargetConfig


LEGACY_ROUTE_KEY_MAP: dict[tuple[str, str], str] = {
    ("ingestion", "create_sandbox"): "api_create_sandbox",
    ("ingestion", "upload_file"): "api_upload_file",
    ("inference", "query_e2e"): "api_query",
    ("lifecycle", "cleanup"): "api_cleanup",
}

LEGACY_TOKEN_KEY_MAP: dict[tuple[str, str], str] = {
    ("ingestion", "create_sandbox"): "api_create_sandbox_token",
    ("ingestion", "upload_file"): "api_upload_file_token",
    ("inference", "query_e2e"): "api_query_token",
    ("lifecycle", "cleanup"): "api_cleanup_token",
}


def _is_absolute_url(url: str) -> bool:
    parsed = urlparse(url)
    return parsed.scheme in {"http", "https"} and bool(parsed.netloc)


def build_final_url(base_url: str, route: str) -> str:
    if not route:
        return ""
    if _is_absolute_url(route):
        return route
    clean_base = (base_url or "").rstrip("/")
    clean_route = route.lstrip("/")
    if not clean_base:
        return f"/{clean_route}"
    return f"{clean_base}/{clean_route}"


def _pick_route(schema: dict[str, Any], group: str, action: str) -> str | None:
    capabilities = schema.get("capabilities", {}) if isinstance(schema, dict) else {}
    group_map = capabilities.get(group, {}) if isinstance(capabilities, dict) else {}
    route = group_map.get(action) if isinstance(group_map, dict) else None
    if isinstance(route, str) and route.strip():
        return route.strip()

    legacy_key = LEGACY_ROUTE_KEY_MAP.get((group, action))
    legacy_route = schema.get(legacy_key) if legacy_key else None
    if isinstance(legacy_route, str) and legacy_route.strip():
        return legacy_route.strip()

    if group == "ingestion" and action == "trigger_vectorize":
        upload_route = schema.get("api_upload_file")
        if isinstance(upload_route, str) and upload_route.strip():
            return upload_route.strip()

    return None


def _pick_token(schema: dict[str, Any], group: str, action: str, target: TargetConfig) -> str | None:
    overrides = schema.get("auth_overrides", {}) if isinstance(schema, dict) else {}
    group_map = overrides.get(group, {}) if isinstance(overrides, dict) else {}
    token = group_map.get(action) if isinstance(group_map, dict) else None
    if isinstance(token, str) and token.strip():
        return token.strip()

    legacy_key = LEGACY_TOKEN_KEY_MAP.get((group, action))
    legacy_token = schema.get(legacy_key) if legacy_key else None
    if isinstance(legacy_token, str) and legacy_token.strip():
        return legacy_token.strip()

    global_token = schema.get("global_token")
    if isinstance(global_token, str) and global_token.strip():
        return global_token.strip()

    if isinstance(target.auth_token, str) and target.auth_token.strip():
        return target.auth_token.strip()
    return None


def resolve_target_capability(target: TargetConfig, group: str, action: str, required: bool = False) -> dict[str, Any]:
    schema = target.schema_mapping if isinstance(target.schema_mapping, dict) else {}
    route = _pick_route(schema, group, action)
    if required and not route:
        raise HTTPException(
            status_code=400,
            detail=f"当前目标环境未配置独立的[{group}.{action}]接口"
        )
    base_url = schema.get("default_base_url") if isinstance(schema.get("default_base_url"), str) else target.api_url
    url = build_final_url(base_url, route) if route else None
    token = _pick_token(schema, group, action, target)
    return {
        "group": group,
        "action": action,
        "route": route,
        "url": url,
        "token": token,
    }
