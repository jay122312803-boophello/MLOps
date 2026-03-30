import json
import re
import time
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib import parse, request
try:
    from jsonpath_ng.ext import parse as jsonpath_parse
except Exception:
    jsonpath_parse = None


class InternalV1AdapterError(Exception):
    def __init__(self, message: str, trace: dict[str, Any] | None = None):
        super().__init__(message)
        self.trace = trace


@dataclass
class InternalV1Config:
    management_url: str
    inference_url: str
    auth_token: str | None = None
    management_headers: dict[str, str] | None = None
    inference_headers: dict[str, str] | None = None
    poll_max_retries: int = 60
    poll_interval_seconds: int = 5
    request_timeout_seconds: int = 60
    templates: dict[str, Any] | None = None


class InternalV1Adapter:
    def __init__(self, config: InternalV1Config):
        self.config = config
        self.templates = self._merge_templates(self._default_templates(), config.templates or {})

    def _join_url(self, base: str, path: str) -> str:
        return f"{base.rstrip('/')}/{path.lstrip('/')}"

    def _build_headers(self, custom_headers: dict[str, str] | None) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        lower_custom_keys = {k.lower() for k in (custom_headers or {}).keys()}
        use_default_bearer = "token" not in lower_custom_keys and "authorization" not in lower_custom_keys
        if self.config.auth_token and use_default_bearer:
            headers["Authorization"] = f"Bearer {self.config.auth_token}"
        if custom_headers:
            headers.update(custom_headers)
        return headers

    def _safe_headers(self, headers: dict[str, str]) -> dict[str, str]:
        safe = dict(headers)
        if "Authorization" in safe:
            safe["Authorization"] = "***"
        if "Cookie" in safe:
            safe["Cookie"] = "***"
        return safe

    def _default_templates(self) -> dict[str, Any]:
        return {
            "adapter_version": "internal_v1.0",
            "global_headers": {"Content-Type": "application/json", "Authorization": "Bearer {{global_token}}"},
            "endpoints": {
                "step1_create_space": {
                    "base": "management",
                    "request": {
                        "method": "POST",
                        "path": "/web/knowledgeSpace/add",
                        "body": {"name": "{{space_name}}", "attribute": 2, "label": "20", "description": "{{description}}", "parentId": None},
                    },
                    "response": {"expect_status": 200},
                },
                "step2_get_space_id": {
                    "base": "management",
                    "request": {"method": "GET", "path": "/web/knowledgeSpace/spaceList", "params": {"pageSize": 50, "pageNumber": 1}},
                    "response": {"expect_status": 200, "extract": {"target_space_id": "$.data.pages[?(@.name=='{{space_name}}')].id"}},
                },
                "step3_upload_file": {
                    "base": "management",
                    "request": {"method": "POST", "path": "/web/knowledgeSpace/fileUpload", "formData": {"spaceId": "{{target_space_id}}", "file": "{{current_file_path}}"}},
                    "response": {"expect_status": 200, "extract": {"uploaded_file_id": "$.data.id", "uploaded_file_name": "$.data.fileName"}},
                },
                "step4_check_file": {
                    "base": "management",
                    "request": {"method": "POST", "path": "/web/knowledgeSpaceFile/checkFile", "body": {"spaceId": "{{target_space_id}}", "uploadList": "{{upload_check_list}}"}},
                    "response": {"expect_status": 200},
                },
                "step5_save_file": {
                    "base": "management",
                    "request": {"method": "POST", "path": "/web/knowledgeSpace/saveFile", "body": {"spaceId": "{{target_space_id}}", "uploadList": "{{upload_save_list}}"}},
                    "response": {"expect_status": 200},
                },
                "step6_poll_file_list": {
                    "base": "management",
                    "request": {"method": "POST", "path": "/web/knowledgeSpace/getFileList", "body": {"pageSize": 10, "pageNumber": 1, "keywords": "", "spaceId": "{{target_space_id}}"}},
                    "response": {"expect_status": 200},
                },
                "step7_publish_file": {
                    "base": "management",
                    "request": {"method": "POST", "path": "/web/knowledgeSpace/publishFile", "body": {"spaceId": "{{target_space_id}}", "event": "PUBLISHED", "ids": "{{publish_ids}}"}},
                    "response": {"expect_status": 200},
                },
                "step8_fetch_chunks": {
                    "base": "inference",
                    "request": {"method": "GET", "path": "/v1/kn_json/{{kn_id}}/content"},
                    "response": {"expect_status": 200},
                },
                "step9_execute_qa": {
                    "base": "inference",
                    "request": {
                        "method": "POST",
                        "path": "/api/v1/qa/chat_v2",
                        "body": {
                            "query": "{{query}}",
                            "session_id": "mlops_{{run_id}}",
                            "user_id": "mlops_eval",
                            "retrieval_way": "dense",
                            "if_rag": True,
                            "vector_filter_cond": {"filter_ext_1": ["{{target_space_id}}"]},
                            "vector_limit": 10,
                            "rerank_score_threshold": 0.1,
                        },
                    },
                    "response": {"expect_status": 200},
                },
            },
        }

    def _deep_merge(self, base: Any, override: Any) -> Any:
        if isinstance(base, dict) and isinstance(override, dict):
            merged = dict(base)
            for key, value in override.items():
                merged[key] = self._deep_merge(merged.get(key), value) if key in merged else value
            return merged
        return override if override is not None else base

    def _merge_templates(self, defaults: dict[str, Any], custom: dict[str, Any]) -> dict[str, Any]:
        return self._deep_merge(defaults, custom)

    def _render_value(self, value: Any, context: dict[str, Any]) -> Any:
        if isinstance(value, str):
            full = re.fullmatch(r"\{\{([a-zA-Z0-9_]+)\}\}", value.strip())
            if full:
                return context.get(full.group(1))

            full_single = re.fullmatch(r"\{([a-zA-Z0-9_]+)\}", value.strip())
            if full_single:
                return context.get(full_single.group(1))

            def repl(match: re.Match[str]) -> str:
                key = match.group(1)
                return str(context.get(key, ""))

            rendered = re.sub(r"\{\{([a-zA-Z0-9_]+)\}\}", repl, value)
            rendered = re.sub(r"(?<!\{)\{([a-zA-Z0-9_]+)\}(?!\})", repl, rendered)
            return rendered
        if isinstance(value, dict):
            return {k: self._render_value(v, context) for k, v in value.items()}
        if isinstance(value, list):
            return [self._render_value(v, context) for v in value]
        return value

    def _apply_extract(self, extract_rules: dict[str, str], response_body: dict[str, Any], context: dict[str, Any]) -> dict[str, Any]:
        extracted: dict[str, Any] = {}
        for key, expr in extract_rules.items():
            rendered_expr = self._render_value(expr, context)
            if not isinstance(rendered_expr, str):
                continue
            try:
                if jsonpath_parse is not None:
                    matches = [m.value for m in jsonpath_parse(rendered_expr).find(response_body)]
                else:
                    matches = self._simple_jsonpath_find(response_body, rendered_expr)
            except Exception as exc:
                raise InternalV1AdapterError(f"JSONPath 解析失败: {key} -> {rendered_expr}, {exc}") from exc
            if not matches:
                extracted[key] = None
            elif len(matches) == 1:
                extracted[key] = matches[0]
            else:
                extracted[key] = matches
        return extracted

    def _simple_jsonpath_find(self, data: Any, expr: str) -> list[Any]:
        if expr == "$.data.id":
            value = ((data or {}).get("data") or {}).get("id") if isinstance(data, dict) else None
            return [value] if value is not None else []
        if expr == "$.data.fileName":
            value = ((data or {}).get("data") or {}).get("fileName") if isinstance(data, dict) else None
            return [value] if value is not None else []
        m = re.fullmatch(r"\$\.data\.pages\[\?\(@\.name==['\"](.+)['\"]\)\]\.id", expr)
        if m and isinstance(data, dict):
            expected_name = m.group(1)
            pages = ((data.get("data") or {}).get("pages") or [])
            values = [item.get("id") for item in pages if isinstance(item, dict) and item.get("name") == expected_name and item.get("id") is not None]
            return values
        raise InternalV1AdapterError(f"当前运行环境缺少 jsonpath-ng，且表达式不在内置支持范围: {expr}")

    def _request_json(
        self,
        method: str,
        base_url: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        body: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None
    ) -> dict[str, Any]:
        url = self._join_url(base_url, path)
        if params:
            url = f"{url}?{parse.urlencode(params)}"
        request_headers = self._build_headers(headers)
        payload = None
        if body is not None:
            request_headers["Content-Type"] = "application/json"
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = request.Request(url=url, method=method.upper(), data=payload, headers=request_headers)
        try:
            with request.urlopen(req, timeout=self.config.request_timeout_seconds) as resp:
                text = resp.read().decode("utf-8")
        except Exception as exc:
            raise InternalV1AdapterError(f"请求失败: {method} {url} - {exc}") from exc
        try:
            data = json.loads(text)
        except Exception as exc:
            raise InternalV1AdapterError(f"响应不是 JSON: {method} {url}") from exc
        code = data.get("code")
        if code is not None and code != 0:
            raise InternalV1AdapterError(f"接口返回失败: {method} {url} - {data.get('msg')}")
        return data

    def _request_json_with_trace(
        self,
        method: str,
        base_url: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        body: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        url = self._join_url(base_url, path)
        if params:
            url = f"{url}?{parse.urlencode(params)}"
        request_headers = self._build_headers(headers)
        payload = None
        if body is not None:
            request_headers["Content-Type"] = "application/json"
            payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
        req = request.Request(url=url, method=method.upper(), data=payload, headers=request_headers)
        start = time.perf_counter()
        started_at = datetime.now(timezone.utc).isoformat()
        request_trace = {
            "method": method.upper(),
            "url": url,
            "headers": self._safe_headers(request_headers),
            "params": params or {},
            "body": body,
            "started_at": started_at,
        }
        try:
            with request.urlopen(req, timeout=self.config.request_timeout_seconds) as resp:
                text = resp.read().decode("utf-8")
                status_code = resp.getcode() or 200
        except request.HTTPError as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
            error_text = exc.read().decode("utf-8", errors="ignore")
            try:
                error_body: Any = json.loads(error_text) if error_text else {"message": str(exc)}
            except Exception:
                error_body = {"raw": error_text or str(exc)}
            trace = {
                "request": request_trace,
                "response": {"status_code": exc.code, "body": error_body},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"请求失败: {method} {url} - HTTP {exc.code}", trace=trace) from exc
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
            trace = {
                "request": request_trace,
                "response": {"status_code": None, "body": {"message": str(exc)}},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"请求失败: {method} {url} - {exc}", trace=trace) from exc
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        try:
            data = json.loads(text)
        except Exception as exc:
            raise InternalV1AdapterError(f"响应不是 JSON: {method} {url}") from exc
        code = data.get("code")
        if code is not None and code != 0:
            trace = {
                "request": request_trace,
                "response": {"status_code": status_code, "body": data},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"接口返回失败: {method} {url} - {data.get('msg')}", trace=trace)
        trace = {
            "request": request_trace,
            "response": {
                "status_code": status_code,
                "body": data,
            },
            "elapsed_ms": elapsed_ms,
        }
        return data, trace

    def _request_multipart_with_trace(
        self,
        base_url: str,
        path: str,
        *,
        fields: dict[str, Any],
        file_field: str,
        file_path: Path,
        upload_filename: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        if not file_path.exists():
            raise InternalV1AdapterError(f"上传文件不存在: {file_path}")
        body, boundary = self._build_multipart_body(
            {k: str(v) for k, v in fields.items()},
            file_path,
            file_field=file_field,
            upload_filename=upload_filename,
        )
        url = self._join_url(base_url, path)
        request_headers = self._build_headers(headers)
        request_headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        req = request.Request(url=url, method="POST", data=body, headers=request_headers)
        start = time.perf_counter()
        started_at = datetime.now(timezone.utc).isoformat()
        request_trace = {
            "method": "POST",
            "url": url,
            "headers": self._safe_headers(request_headers),
            "params": {},
            "body": {"fields": fields, file_field: upload_filename or file_path.name},
            "started_at": started_at,
        }
        try:
            with request.urlopen(req, timeout=max(self.config.request_timeout_seconds, 180)) as resp:
                text = resp.read().decode("utf-8")
                status_code = resp.getcode() or 200
        except request.HTTPError as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
            error_text = exc.read().decode("utf-8", errors="ignore")
            try:
                error_body: Any = json.loads(error_text) if error_text else {"message": str(exc)}
            except Exception:
                error_body = {"raw": error_text or str(exc)}
            trace = {
                "request": request_trace,
                "response": {"status_code": exc.code, "body": error_body},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"文件上传失败: {file_path.name} - HTTP {exc.code}", trace=trace) from exc
        except Exception as exc:
            elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
            trace = {
                "request": request_trace,
                "response": {"status_code": None, "body": {"message": str(exc)}},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"文件上传失败: {file_path.name} - {exc}", trace=trace) from exc
        elapsed_ms = round((time.perf_counter() - start) * 1000, 2)
        data = json.loads(text)
        code = data.get("code")
        if code is not None and code != 0:
            trace = {
                "request": request_trace,
                "response": {"status_code": status_code, "body": data},
                "elapsed_ms": elapsed_ms,
            }
            raise InternalV1AdapterError(f"接口返回失败: POST {url} - {data.get('msg')}", trace=trace)
        trace = {
            "request": request_trace,
            "response": {"status_code": status_code, "body": data},
            "elapsed_ms": elapsed_ms,
        }
        return data, trace

    def _execute_endpoint(self, step_key: str, context: dict[str, Any]) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
        endpoint = ((self.templates.get("endpoints") or {}).get(step_key) or {})
        if not endpoint:
            raise InternalV1AdapterError(f"缺少步骤模板: {step_key}")
        request_cfg = endpoint.get("request") or {}
        response_cfg = endpoint.get("response") or {}
        global_headers_cfg = self._render_value(self.templates.get("global_headers") or {}, context)
        base_name = endpoint.get("base", "management")
        base_url = self.config.management_url if base_name == "management" else self.config.inference_url
        method = str(request_cfg.get("method", "GET")).upper()
        path = self._render_value(request_cfg.get("path", ""), context)
        if not isinstance(path, str) or not path:
            raise InternalV1AdapterError(f"{step_key} 缺少有效 path")
        headers = self._render_value(request_cfg.get("headers") or {}, context)
        merged_headers: dict[str, Any] = {}
        if isinstance(global_headers_cfg, dict):
            merged_headers.update(global_headers_cfg)
        if isinstance(headers, dict):
            merged_headers.update(headers)
        params = self._render_value(request_cfg.get("params") or {}, context)
        body = self._render_value(request_cfg.get("body") if "body" in request_cfg else None, context)

        if "formData" in request_cfg:
            form_data = self._render_value(request_cfg.get("formData") or {}, context)
            if not isinstance(form_data, dict):
                raise InternalV1AdapterError(f"{step_key} formData 必须为对象")
            file_field = None
            file_value = None
            fields: dict[str, Any] = {}
            for k, v in form_data.items():
                if isinstance(v, str) and Path(v).exists() and file_field is None:
                    file_field = k
                    file_value = v
                else:
                    fields[k] = v
            if not file_field or not file_value:
                raise InternalV1AdapterError(f"{step_key} formData 缺少有效文件字段")
            data, trace = self._request_multipart_with_trace(
                base_url,
                path,
                fields=fields,
                file_field=file_field,
                file_path=Path(str(file_value)),
                upload_filename=str(context.get("upload_filename") or context.get("file_name") or Path(str(file_value)).name),
                headers=merged_headers if isinstance(merged_headers, dict) else {},
            )
        else:
            data, trace = self._request_json_with_trace(
                method,
                base_url,
                path,
                params=params if isinstance(params, dict) else None,
                body=body if isinstance(body, dict) else None,
                headers=merged_headers if isinstance(merged_headers, dict) else None,
            )
        expected_status = response_cfg.get("expect_status")
        if expected_status and trace.get("response", {}).get("status_code") != expected_status:
            raise InternalV1AdapterError(f"{step_key} HTTP 状态异常: {trace.get('response', {}).get('status_code')}, expect={expected_status}")
        extracted = self._apply_extract(response_cfg.get("extract") or {}, data, context) if isinstance(response_cfg.get("extract"), dict) else {}
        return data, trace, extracted

    def _build_multipart_body(
        self,
        fields: dict[str, str],
        file_path: Path,
        file_field: str = "file",
        upload_filename: str | None = None,
    ) -> tuple[bytes, str]:
        boundary = f"----MLOpsBoundary{uuid.uuid4().hex}"
        lines: list[bytes] = []
        for key, value in fields.items():
            lines.extend(
                [
                    f"--{boundary}\r\n".encode(),
                    f'Content-Disposition: form-data; name="{key}"\r\n\r\n'.encode(),
                    f"{value}\r\n".encode(),
                ]
            )
        content = file_path.read_bytes()
        lines.extend(
            [
                f"--{boundary}\r\n".encode(),
                f'Content-Disposition: form-data; name="{file_field}"; filename="{upload_filename or file_path.name}"\r\n'.encode(),
                b"Content-Type: application/octet-stream\r\n\r\n",
                content,
                b"\r\n",
                f"--{boundary}--\r\n".encode(),
            ]
        )
        return b"".join(lines), boundary

    def _upload_file(self, space_id: str, file_path: Path, file_field: str = "file") -> dict[str, Any]:
        context = {
            "target_space_id": str(space_id),
            "space_id": str(space_id),
            "current_file_path": str(file_path),
            "file_field": file_field,
            "global_token": self.config.auth_token or "",
        }
        data, _, _ = self._execute_endpoint("step3_upload_file", context)
        return data.get("data") or {}

    def _create_space(self, name: str, description: str) -> None:
        context = {"space_name": name, "description": description, "global_token": self.config.auth_token or ""}
        self._execute_endpoint("step1_create_space", context)

    def _find_space_id(self, name: str) -> str:
        context = {"space_name": name, "global_token": self.config.auth_token or ""}
        _, _, extracted = self._execute_endpoint("step2_get_space_id", context)
        space_id = extracted.get("target_space_id")
        if isinstance(space_id, list):
            space_id = space_id[0] if space_id else None
        if space_id is None:
            raise InternalV1AdapterError(f"未找到知识库: {name}")
        return str(space_id)

    def setup_environment(
        self,
        *,
        space_name: str,
        description: str,
        local_files: list[str],
        file_field: str = "file"
    ) -> dict[str, Any]:
        context: dict[str, Any] = {
            "run_id": uuid.uuid4().hex[:8],
            "space_name": space_name,
            "description": description,
            "global_token": self.config.auth_token or "",
        }
        _, _, ext1 = self._execute_endpoint("step1_create_space", context)
        context.update(ext1)
        _, _, ext2 = self._execute_endpoint("step2_get_space_id", context)
        context.update(ext2)
        space_value = context.get("target_space_id") or context.get("space_id")
        if isinstance(space_value, list):
            space_value = space_value[0] if space_value else None
        space_id = str(space_value or "")
        if not space_id:
            raise InternalV1AdapterError("创建后未能获取 space_id")
        context["target_space_id"] = space_id
        context["space_id"] = space_id
        uploaded_files: list[dict[str, Any]] = []
        if local_files:
            for file_item in local_files:
                context["current_file_path"] = str(file_item)
                context["file_field"] = file_field
                upload_resp, _, ext3 = self._execute_endpoint("step3_upload_file", context)
                context.update(ext3)
                uploaded = upload_resp.get("data") or {}
                uploaded_files.append(uploaded)
            context["upload_check_list"] = [{"fileName": item.get("fileName", "")} for item in uploaded_files]
            context["upload_save_list"] = [{"id": item.get("id"), "fileName": item.get("fileName")} for item in uploaded_files]
            self._execute_endpoint("step4_check_file", context)
            self._execute_endpoint("step5_save_file", context)
        retries = 0
        publish_ids: list[int] = []
        kn_ids: list[str] = []
        while retries < self.config.poll_max_retries:
            list_resp, _, _ = self._execute_endpoint("step6_poll_file_list", context)
            pages = ((list_resp.get("data") or {}).get("pages") or [])
            if not pages and not uploaded_files:
                break
            all_done = True
            publish_ids = []
            kn_ids = []
            for item in pages:
                status = item.get("resolveStatus")
                if status != "解析成功":
                    all_done = False
                item_id = item.get("id")
                if isinstance(item_id, int):
                    publish_ids.append(item_id)
                if item_id is not None:
                    kn_ids.append(str(item_id))
            if all_done:
                break
            retries += 1
            time.sleep(self.config.poll_interval_seconds)
        if retries >= self.config.poll_max_retries:
            raise InternalV1AdapterError("解析轮询超时")
        if publish_ids:
            context["publish_ids"] = publish_ids
            self._execute_endpoint("step7_publish_file", context)
        return {
            "space_id": str(space_id),
            "publish_ids": publish_ids,
            "kn_ids": kn_ids,
            "uploaded_files": uploaded_files,
        }

    def fetch_chunks(self, kn_id: str, preview: bool = False) -> list[dict[str, Any]]:
        context = {"kn_id": kn_id, "global_token": self.config.auth_token or ""}
        if preview:
            return []
        resp, _, _ = self._execute_endpoint("step8_fetch_chunks", context)
        data = resp.get("data")
        return data if isinstance(data, list) else []

    def execute_qa(self, *, query: str, space_id: str, vector_limit: int = 10) -> dict[str, Any]:
        context = {
            "query": query,
            "target_space_id": str(space_id),
            "space_id": str(space_id),
            "global_token": self.config.auth_token or "",
            "run_id": uuid.uuid4().hex[:8],
            "vector_limit": vector_limit,
        }
        endpoint = ((self.templates.get("endpoints") or {}).get("step9_execute_qa") or {})
        request_cfg = endpoint.get("request") or {}
        payload = self._render_value(request_cfg.get("body") or {}, context)
        if not isinstance(payload, dict):
            raise InternalV1AdapterError("step9_execute_qa 请求体模板无效")
        url = self._join_url(self.config.inference_url, str(self._render_value(request_cfg.get("path", "/api/v1/qa/chat_v2"), context)))
        headers = self._build_headers(self.config.inference_headers)
        headers["Content-Type"] = "application/json"
        headers["Accept"] = "text/event-stream"
        req = request.Request(url=url, method="POST", data=json.dumps(payload).encode("utf-8"), headers=headers)
        answer_parts: list[str] = []
        answer_chunks: list[str] = []
        try:
            with request.urlopen(req, timeout=max(self.config.request_timeout_seconds, 180)) as resp:
                current_event = ""
                for raw_line in resp:
                    line = raw_line.decode("utf-8").strip()
                    if not line:
                        continue
                    if line.startswith("event:"):
                        current_event = line.split(":", 1)[1].strip()
                        continue
                    if not line.startswith("data:"):
                        continue
                    data_str = line.split(":", 1)[1].strip()
                    data_obj = json.loads(data_str) if data_str else {}
                    if current_event == "chat_response_chunk":
                        content = data_obj.get("content")
                        if content is None:
                            content = data_obj.get("chunk")
                        if isinstance(content, str):
                            answer_parts.append(content)
                            answer_chunks.append(content)
                    elif current_event == "chat_end":
                        break
        except Exception as exc:
            raise InternalV1AdapterError(f"SSE 问答失败: {exc}") from exc
        answer_text = "".join(answer_parts)
        request_view = {
            "url": url,
            "method": "POST",
            "headers": self._safe_headers(headers),
            "body": payload,
        }
        return {
            "answer": answer_text,
            "answer_chunks": answer_chunks,
            "request": request_view,
        }

    def _extract_repeated_file_names(self, response: dict[str, Any]) -> set[str]:
        payload = response.get("data")
        if isinstance(payload, list):
            rows = payload
        elif isinstance(payload, dict):
            if isinstance(payload.get("rows"), list):
                rows = payload.get("rows") or []
            elif isinstance(payload.get("data"), list):
                rows = payload.get("data") or []
            elif payload.get("fileName"):
                rows = [payload]
            else:
                rows = []
        else:
            rows = []
        return {
            str(item.get("fileName"))
            for item in rows
            if isinstance(item, dict) and bool(item.get("repeated")) and item.get("fileName")
        }

    def execute_diagnostic_step(self, step_key: str, context: dict[str, Any], overrides: dict[str, Any] | None = None, preview: bool = False, override_body: dict[str, Any] | None = None) -> dict[str, Any]:
        overrides = overrides or {}
        next_context = dict(context or {})
        next_context["global_token"] = self.config.auth_token or ""
        step = step_key.strip().lower()

        if step == "step10_cleanup":
            trace = {
                "request": {"method": "N/A", "url": "N/A", "body": None},
                "response": {"status_code": 200, "body": {"message": "当前系统未开放删除知识库接口，cleanup 已跳过"}},
                "elapsed_ms": 0,
            }
            return {"step_key": step, "ok": True, "trace": trace, "context": next_context}

        if step == "step1_create_space" and not next_context.get("space_name"):
            next_context["space_name"] = f"mlops-diagnostic-{uuid.uuid4().hex[:6]}"
        if step == "step1_create_space" and not next_context.get("description"):
            next_context["description"] = "mlops diagnostic"

        if "space_id" in overrides and "target_space_id" not in overrides:
            overrides["target_space_id"] = overrides["space_id"]
        if "target_space_id" in overrides and "space_id" not in overrides:
            overrides["space_id"] = overrides["target_space_id"]

        if step == "step3_upload_file":
            probe_file_path = str(overrides.get("probe_file_path") or next_context.get("probe_file_path") or "")
            if not probe_file_path:
                raise InternalV1AdapterError("缺少 probe_file_path，无法上传文件")
            space_id = overrides.get("space_id") or overrides.get("target_space_id") or next_context.get("space_id") or next_context.get("target_space_id")
            if not space_id:
                upload_url = None
                endpoint = ((self.templates.get("endpoints") or {}).get("step3_upload_file") or {})
                req_cfg = endpoint.get("request") if isinstance(endpoint.get("request"), dict) else {}
                base_name = endpoint.get("base", "management")
                base_url = self.config.management_url if base_name == "management" else self.config.inference_url
                path = req_cfg.get("path")
                if isinstance(path, str) and path:
                    upload_url = self._join_url(base_url, path)
                raise InternalV1AdapterError(
                    "缺少 space_id，无法上传文件。请先执行步骤2获取空间ID。",
                    trace={
                        "request": {
                            "method": "POST",
                            "url": upload_url,
                            "body": {"fields": {"spaceId": None}, "file": Path(probe_file_path).name},
                        },
                        "response": {"status_code": None, "body": {"message": "space_id missing"}},
                    },
                )
            overrides["space_id"] = str(space_id)
            overrides["target_space_id"] = str(space_id)
            overrides["current_file_path"] = probe_file_path
            overrides["file_field"] = str(overrides.get("file_field") or next_context.get("file_field") or "file")
            overrides["upload_filename"] = str(overrides.get("upload_filename") or next_context.get("upload_filename") or Path(probe_file_path).name)
        if step == "step8_fetch_chunks":
            kn_id = overrides.get("kn_id") or next_context.get("kn_id")
            if not kn_id:
                kn_ids = next_context.get("kn_ids") or []
                if isinstance(kn_ids, list) and kn_ids:
                    kn_id = kn_ids[0]
            if not kn_id:
                raise InternalV1AdapterError("缺少 kn_id，无法获取片段。请先执行步骤6或手动填写 kn_id。")
            overrides["kn_id"] = str(kn_id)
            next_context["kn_id"] = str(kn_id)
        if step == "step9_execute_qa":
            space_id = overrides.get("space_id") or overrides.get("target_space_id") or next_context.get("space_id") or next_context.get("target_space_id")
            if not space_id:
                raise InternalV1AdapterError("缺少 space_id，无法执行问答。请先执行步骤2或手动填写 spaceId。")
            space_id_str = str(space_id)
            overrides["space_id"] = space_id_str
            overrides["target_space_id"] = space_id_str
            next_context["space_id"] = space_id_str
            next_context["target_space_id"] = space_id_str
            if not (overrides.get("run_id") or next_context.get("run_id")):
                generated_run_id = uuid.uuid4().hex[:8]
                overrides["run_id"] = generated_run_id
                next_context["run_id"] = generated_run_id
        if step == "step5_save_file":
            save_list = overrides.get("upload_save_list") if isinstance(overrides.get("upload_save_list"), list) else (
                next_context.get("upload_save_list") if isinstance(next_context.get("upload_save_list"), list) else []
            )
            check_list = next_context.get("upload_check_list") if isinstance(next_context.get("upload_check_list"), list) else []
            if not check_list and save_list:
                check_list = [
                    {"fileName": item.get("fileName")}
                    for item in save_list
                    if isinstance(item, dict) and item.get("fileName")
                ]
            repeated_names = {
                str(name)
                for name in (next_context.get("repeated_file_names") if isinstance(next_context.get("repeated_file_names"), list) else [])
                if name
            }
            space_id = overrides.get("space_id") or overrides.get("target_space_id") or next_context.get("space_id") or next_context.get("target_space_id")
            if check_list and space_id:
                precheck_context = dict(next_context)
                precheck_context.update(overrides)
                precheck_context["space_id"] = str(space_id)
                precheck_context["target_space_id"] = str(space_id)
                precheck_context["upload_check_list"] = check_list
                check_data, _, check_extracted = self._execute_endpoint("step4_check_file", precheck_context)
                next_context.update(check_extracted)
                repeated_names = repeated_names | self._extract_repeated_file_names(check_data)
            next_context["repeated_file_names"] = sorted(repeated_names) if repeated_names else []
            if save_list:
                normalized: list[dict[str, Any]] = []
                for item in save_list:
                    if not isinstance(item, dict):
                        continue
                    one = dict(item)
                    if str(one.get("fileName") or "") in repeated_names:
                        one["operationType"] = 2
                    normalized.append(one)
                overrides["upload_save_list"] = normalized

        run_context = dict(next_context)
        run_context.update(overrides)
        if step == "step9_execute_qa":
            query = str(run_context.get("query") or "请总结知识库核心内容")
            space_for_qa = str(run_context.get("target_space_id") or run_context.get("space_id") or "")
            qa_result = self.execute_qa(query=query, space_id=space_for_qa)
            trace = {
                "request": qa_result.get("request") or {},
                "response": {
                    "status_code": 200,
                    "body": {
                        "answer": qa_result.get("answer", ""),
                        "answer_chunks": qa_result.get("answer_chunks", []),
                    },
                },
                "elapsed_ms": None,
            }
            return {
                "step_key": step,
                "ok": True,
                "trace": trace,
                "context": next_context,
                "result": {
                    "answer": qa_result.get("answer", ""),
                    "answer_chunks": qa_result.get("answer_chunks", []),
                },
            }

        if preview:
            endpoint = ((self.templates.get("endpoints") or {}).get(step_key) or {})
            request_cfg = endpoint.get("request") or {}
            base_name = endpoint.get("base", "management")
            base_url = self.config.management_url if base_name == "management" else self.config.inference_url
            method = str(request_cfg.get("method", "GET")).upper()
            path = self._render_value(request_cfg.get("path", ""), run_context)
            url = self._join_url(base_url, str(path))
            
            headers = self._render_value(request_cfg.get("headers") or {}, run_context)
            global_headers_cfg = self._render_value(self.templates.get("global_headers") or {}, run_context)
            merged_headers: dict[str, Any] = {}
            if isinstance(global_headers_cfg, dict):
                merged_headers.update(global_headers_cfg)
            if isinstance(headers, dict):
                merged_headers.update(headers)
            
            body = self._render_value(request_cfg.get("body") if "body" in request_cfg else None, run_context)
            if "formData" in request_cfg:
                 form_data = self._render_value(request_cfg.get("formData") or {}, run_context)
                 if isinstance(form_data, dict):
                     file_field = None
                     file_value = None
                     fields: dict[str, Any] = {}
                     for k, v in form_data.items():
                         if isinstance(v, str) and Path(v).exists() and file_field is None:
                             file_field = k
                             file_value = v
                         else:
                             fields[k] = v
                     if file_field and file_value:
                         body = {"fields": fields, file_field: str(run_context.get("upload_filename") or run_context.get("file_name") or Path(str(file_value)).name)}
            
            trace = {
                "request": {
                    "method": method,
                    "url": url,
                    "headers": self._safe_headers(self._build_headers(merged_headers if isinstance(merged_headers, dict) else {})),
                    "body": body
                },
                "response": {"status_code": 200, "body": {"message": "Preview mode, no request sent."}},
                "elapsed_ms": 0,
            }
            return {"step_key": step, "ok": True, "trace": trace, "context": next_context}
            
        if override_body is not None:
            # We need to hack the template to use override_body for this execution
            original_body = None
            has_body = False
            try:
                if "endpoints" in self.templates and step_key in self.templates["endpoints"] and "request" in self.templates["endpoints"][step_key]:
                    if "body" in self.templates["endpoints"][step_key]["request"]:
                        original_body = self.templates["endpoints"][step_key]["request"]["body"]
                        has_body = True
                    self.templates["endpoints"][step_key]["request"]["body"] = override_body
                data, trace, extracted = self._execute_endpoint(step, run_context)
            finally:
                if "endpoints" in self.templates and step_key in self.templates["endpoints"] and "request" in self.templates["endpoints"][step_key]:
                    if has_body:
                        self.templates["endpoints"][step_key]["request"]["body"] = original_body
                    else:
                        self.templates["endpoints"][step_key]["request"].pop("body", None)
        else:
            data, trace, extracted = self._execute_endpoint(step, run_context)
        next_context.update(extracted)

        if step == "step2_get_space_id":
            space_id = next_context.get("target_space_id") or next_context.get("space_id")
            if isinstance(space_id, list):
                space_id = space_id[0] if space_id else None
            if not space_id:
                pages = ((data.get("data") or {}).get("pages") or [])
                expected_name = str(run_context.get("space_name") or "")
                valid_pages = [
                    item for item in pages
                    if isinstance(item, dict) and item.get("id") is not None and str(item.get("id")) != "-1"
                ]
                matched = None
                if expected_name:
                    matched = next(
                        (
                            item for item in valid_pages
                            if str(item.get("name") or "") == expected_name
                        ),
                        None,
                    )
                if not matched and valid_pages:
                    matched = sorted(valid_pages, key=lambda x: str(x.get("createTime") or ""), reverse=True)[0]
                if matched is not None:
                    space_id = matched.get("id")
            if not space_id:
                raise InternalV1AdapterError("步骤2未获取到 space_id，请检查 spaceList 返回与 space_name 是否一致。", trace=trace)
            next_context["target_space_id"] = str(space_id)
            next_context["space_id"] = str(space_id)

        if "target_space_id" in next_context and "space_id" not in next_context:
            next_context["space_id"] = next_context["target_space_id"]

        if step == "step3_upload_file":
            uploaded = data.get("data") or {}
            prev = next_context.get("uploaded_files") or []
            if not isinstance(prev, list):
                prev = []
            next_context["uploaded_files"] = [*prev, uploaded]
            next_context["upload_check_list"] = [{"fileName": item.get("fileName", "")} for item in next_context["uploaded_files"]]
            next_context["upload_save_list"] = [{"id": item.get("id"), "fileName": item.get("fileName")} for item in next_context["uploaded_files"]]
        if step == "step4_check_file":
            repeated_names = self._extract_repeated_file_names(data)
            next_context["repeated_file_names"] = sorted(repeated_names) if repeated_names else []
            if repeated_names:
                save_list = next_context.get("upload_save_list") if isinstance(next_context.get("upload_save_list"), list) else []
                normalized: list[dict[str, Any]] = []
                for item in save_list:
                    if not isinstance(item, dict):
                        continue
                    one = dict(item)
                    if str(one.get("fileName") or "") in repeated_names:
                        one["operationType"] = 2
                    normalized.append(one)
                next_context["upload_save_list"] = normalized
        if step == "step5_save_file":
            repeated_names = {
                str(name)
                for name in (next_context.get("repeated_file_names") if isinstance(next_context.get("repeated_file_names"), list) else [])
                if name
            }
            if repeated_names:
                save_list = next_context.get("upload_save_list") if isinstance(next_context.get("upload_save_list"), list) else []
                normalized: list[dict[str, Any]] = []
                for item in save_list:
                    if not isinstance(item, dict):
                        continue
                    one = dict(item)
                    if str(one.get("fileName") or "") in repeated_names:
                        one["operationType"] = 2
                    normalized.append(one)
                next_context["upload_save_list"] = normalized
        if step == "step6_poll_file_list":
            pages = ((data.get("data") or {}).get("pages") or [])
            publish_ids = [item.get("id") for item in pages if isinstance(item.get("id"), int)]
            kn_ids = [str(item.get("id")) for item in pages if item.get("id") is not None]
            next_context["publish_ids"] = publish_ids
            next_context["kn_ids"] = kn_ids
            return {"step_key": step, "ok": True, "trace": trace, "context": next_context, "result": {"pages": pages}}
        if step == "step8_fetch_chunks":
            return {"step_key": step, "ok": True, "trace": trace, "context": next_context, "result": {"chunks": data.get("data")}}

        return {"step_key": step, "ok": True, "trace": trace, "context": next_context}
