import json
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any
from urllib import parse, request


class InternalV1AdapterError(Exception):
    pass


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


class InternalV1Adapter:
    def __init__(self, config: InternalV1Config):
        self.config = config

    def _join_url(self, base: str, path: str) -> str:
        return f"{base.rstrip('/')}/{path.lstrip('/')}"

    def _build_headers(self, custom_headers: dict[str, str] | None) -> dict[str, str]:
        headers = {"Accept": "application/json"}
        if self.config.auth_token:
            headers["Authorization"] = f"Bearer {self.config.auth_token}"
        if custom_headers:
            headers.update(custom_headers)
        return headers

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

    def _build_multipart_body(self, fields: dict[str, str], file_path: Path, file_field: str = "file") -> tuple[bytes, str]:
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
                f'Content-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\n'.encode(),
                b"Content-Type: application/octet-stream\r\n\r\n",
                content,
                b"\r\n",
                f"--{boundary}--\r\n".encode(),
            ]
        )
        return b"".join(lines), boundary

    def _upload_file(self, space_id: str, file_path: Path, file_field: str = "file") -> dict[str, Any]:
        if not file_path.exists():
            raise InternalV1AdapterError(f"上传文件不存在: {file_path}")
        url = self._join_url(self.config.management_url, "/web/knowledgeSpace/fileUpload")
        body, boundary = self._build_multipart_body({"spaceId": str(space_id)}, file_path, file_field=file_field)
        headers = self._build_headers(self.config.management_headers)
        headers["Content-Type"] = f"multipart/form-data; boundary={boundary}"
        req = request.Request(url=url, method="POST", data=body, headers=headers)
        try:
            with request.urlopen(req, timeout=max(self.config.request_timeout_seconds, 180)) as resp:
                text = resp.read().decode("utf-8")
        except Exception as exc:
            raise InternalV1AdapterError(f"文件上传失败: {file_path.name} - {exc}") from exc
        data = json.loads(text)
        if data.get("code") != 0:
            raise InternalV1AdapterError(f"文件上传失败: {data.get('msg')}")
        return data.get("data") or {}

    def _create_space(self, name: str, description: str) -> None:
        self._request_json(
            "POST",
            self.config.management_url,
            "/web/knowledgeSpace/add",
            body={"name": name, "attribute": 2, "label": "20", "description": description, "parentId": None},
            headers=self.config.management_headers
        )

    def _find_space_id(self, name: str) -> str:
        resp = self._request_json(
            "GET",
            self.config.management_url,
            "/web/knowledgeSpace/spaceList",
            params={"pageSize": 10, "pageNumber": 1},
            headers=self.config.management_headers
        )
        pages = ((resp.get("data") or {}).get("pages") or [])
        for item in pages:
            if item.get("name") == name:
                return str(item.get("id"))
        raise InternalV1AdapterError(f"未找到知识库: {name}")

    def setup_environment(
        self,
        *,
        space_name: str,
        description: str,
        local_files: list[str],
        file_field: str = "file"
    ) -> dict[str, Any]:
        self._create_space(space_name, description)
        space_id = self._find_space_id(space_name)
        uploaded_files: list[dict[str, Any]] = []
        if local_files:
            for file_item in local_files:
                uploaded = self._upload_file(space_id, Path(file_item), file_field=file_field)
                uploaded_files.append(uploaded)
            self._request_json(
                "POST",
                self.config.management_url,
                "/web/knowledgeSpaceFile/checkFile",
                body={"spaceId": str(space_id), "uploadList": [{"fileName": item.get("fileName", "")} for item in uploaded_files]},
                headers=self.config.management_headers
            )
            self._request_json(
                "POST",
                self.config.management_url,
                "/web/knowledgeSpace/saveFile",
                body={
                    "spaceId": str(space_id),
                    "uploadList": [{"id": item.get("id"), "fileName": item.get("fileName")} for item in uploaded_files]
                },
                headers=self.config.management_headers
            )
        retries = 0
        publish_ids: list[int] = []
        kn_ids: list[str] = []
        while retries < self.config.poll_max_retries:
            list_resp = self._request_json(
                "POST",
                self.config.management_url,
                "/web/knowledgeSpace/getFileList",
                body={"pageSize": 10, "pageNumber": 1, "keywords": "", "spaceId": str(space_id)},
                headers=self.config.management_headers
            )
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
            self._request_json(
                "POST",
                self.config.management_url,
                "/web/knowledgeSpace/publishFile",
                body={"spaceId": str(space_id), "event": "PUBLISHED", "ids": publish_ids},
                headers=self.config.management_headers
            )
        return {
            "space_id": str(space_id),
            "publish_ids": publish_ids,
            "kn_ids": kn_ids,
            "uploaded_files": uploaded_files,
        }

    def fetch_chunks(self, kn_id: str) -> list[dict[str, Any]]:
        resp = self._request_json(
            "GET",
            self.config.inference_url,
            f"/v1/kn_json/{kn_id}/content",
            headers=self.config.inference_headers
        )
        data = resp.get("data")
        return data if isinstance(data, list) else []

    def execute_qa(self, *, query: str, space_id: str, vector_limit: int = 10) -> dict[str, Any]:
        payload = {
            "query": query,
            "session_id": f"mlops_{uuid.uuid4().hex[:8]}",
            "user_id": "mlops_eval",
            "retrieval_way": "dense",
            "if_rag": True,
            "vector_filter_cond": {"filter_ext_1": [str(space_id)]},
            "vector_limit": vector_limit,
            "rerank_score_threshold": 0.1,
        }
        url = self._join_url(self.config.inference_url, "/api/v1/qa/chat_v2")
        headers = self._build_headers(self.config.inference_headers)
        headers["Content-Type"] = "application/json"
        headers["Accept"] = "text/event-stream"
        req = request.Request(url=url, method="POST", data=json.dumps(payload).encode("utf-8"), headers=headers)
        answer_parts: list[str] = []
        chunks: list[dict[str, Any]] = []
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
                    if current_event == "chat_trace":
                        for item in data_obj.get("context_items", []):
                            retrieved = item.get("retrieved_file") or {}
                            raw_content = retrieved.get("raw_content")
                            if raw_content:
                                chunks.append(
                                    {
                                        "raw_content": raw_content,
                                        "similarity": retrieved.get("similarity"),
                                        "related_imgs": retrieved.get("related_imgs") or [],
                                        "kn_id": retrieved.get("kn_id"),
                                    }
                                )
                    elif current_event == "chat_response_chunk":
                        content = data_obj.get("content")
                        if content:
                            answer_parts.append(content)
                    elif current_event == "chat_end":
                        break
        except Exception as exc:
            raise InternalV1AdapterError(f"SSE 问答失败: {exc}") from exc
        return {
            "answer": "".join(answer_parts),
            "chunks": chunks,
        }
