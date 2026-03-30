from __future__ import annotations

import os
import tempfile
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator
from urllib.parse import urlparse

from fastapi import UploadFile

from minio import Minio

from app.core.settings import settings


class FileStorageService:
    def __init__(self) -> None:
        self._client: Minio | None = None

    @property
    def bucket(self) -> str:
        return settings.minio_bucket

    @property
    def client(self) -> Minio:
        if self._client is None:
            self._client = Minio(
                settings.minio_endpoint,
                access_key=settings.minio_access_key,
                secret_key=settings.minio_secret_key,
                secure=settings.minio_secure,
            )
        return self._client

    def ensure_ready(self) -> None:
        if not self.client.bucket_exists(self.bucket):
            self.client.make_bucket(self.bucket)

    def build_suite_doc_key(self, suite_id: str, doc_id: str, filename: str) -> str:
        safe_name = Path(filename).name
        return f"test-suites/{suite_id}/documents/{doc_id}/{safe_name}"

    def build_probe_key(self, probe_id: str, filename: str) -> str:
        safe_name = Path(filename).name
        return f"diagnostics/probes/{probe_id}/{safe_name}"

    def to_locator(self, object_key: str) -> str:
        return f"minio://{self.bucket}/{object_key}"

    def parse_locator(self, locator: str) -> tuple[str, str] | None:
        if not locator.startswith("minio://"):
            return None
        parsed = urlparse(locator)
        bucket = parsed.netloc
        key = parsed.path.lstrip("/")
        if not bucket or not key:
            return None
        return bucket, key

    def upload_upload_file(self, upload_file: UploadFile, object_key: str) -> int:
        stream = upload_file.file
        stream.seek(0, os.SEEK_END)
        size = stream.tell()
        stream.seek(0)
        if size <= 0:
            raise ValueError("empty upload file")
        self.client.put_object(
            self.bucket,
            object_key,
            stream,
            length=size,
            content_type=upload_file.content_type or "application/octet-stream",
        )
        return size

    def delete_locator(self, locator: str) -> None:
        parsed = self.parse_locator(locator)
        if parsed:
            bucket, key = parsed
            try:
                self.client.remove_object(bucket, key)
            except Exception:
                return

    @contextmanager
    def open_local_path(self, locator: str) -> Iterator[Path]:
        parsed = self.parse_locator(locator)
        if not parsed:
            raise ValueError(f"Invalid locator: {locator}")
        bucket, key = parsed
        suffix = Path(key).suffix
        fd, temp_name = tempfile.mkstemp(prefix="mlops-storage-", suffix=suffix)
        os.close(fd)
        temp_path = Path(temp_name)
        try:
            self.client.fget_object(bucket, key, str(temp_path))
            yield temp_path
        finally:
            if temp_path.exists():
                temp_path.unlink()


storage = FileStorageService()
