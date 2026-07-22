"""Extract plain text from lecture material PDFs (Gói 3 — task 3.3)."""

from __future__ import annotations

import json
import logging
import os
import tempfile
from datetime import datetime, timezone

import httpx
from markitdown import MarkItDown

from src.config import get_settings
from src.services.db import get_db_cursor

logger = logging.getLogger(__name__)

_EXTRACT_STATUS_PROCESSING = "processing"
_EXTRACT_STATUS_COMPLETED = "completed"
_EXTRACT_STATUS_FAILED = "failed"


def _download_material_pdf(storage_path: str) -> str:
    """Tải file PDF từ Supabase Storage về file tạm."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise RuntimeError("Supabase configuration is missing in backend settings")

    headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
    }
    url = f"{settings.supabase_url}/storage/v1/object/authenticated/lectures/{storage_path}"
    suffix = os.path.splitext(storage_path)[1] or ".pdf"

    with httpx.Client(timeout=120.0) as client:
        response = client.get(url, headers=headers)
        response.raise_for_status()
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_file.write(response.content)
            return temp_file.name


def extract_text_from_pdf(file_path: str) -> str:
    """Trích xuất text từ file PDF local bằng markitdown."""
    if not os.path.isfile(file_path):
        raise FileNotFoundError(f"Không tìm thấy file PDF: {file_path}")

    result = MarkItDown().convert(file_path)
    text = (result.text_content or "").strip()
    if not text:
        raise ValueError(
            "PDF không trích xuất được text (có thể là file scan/ảnh — OCR chưa hỗ trợ MVP)."
        )
    return text


def extract_material_text(storage_path: str) -> str:
    """Tải PDF từ Storage và trả về text đã extract."""
    if not storage_path:
        raise ValueError("storage_path rỗng — không thể extract PDF.")

    temp_file_path: str | None = None
    try:
        temp_file_path = _download_material_pdf(storage_path)
        return extract_text_from_pdf(temp_file_path)
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _update_material_extract_metadata(material_id: str, patch: dict) -> None:
    """Merge patch vào lecture_materials.metadata."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            UPDATE public.lecture_materials
            SET metadata = COALESCE(metadata, '{}'::jsonb) || %s::jsonb
            WHERE id = %s;
            """,
            (json.dumps(patch), material_id),
        )


def _fetch_pdf_material(material_id: str, lecture_id: str, user_id: str) -> tuple[str, dict | None]:
    """Lấy storage_path và metadata của material PDF thuộc lecture/user."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT m.storage_path, m.metadata
            FROM public.lecture_materials m
            JOIN public.lectures l ON m.lecture_id = l.id
            WHERE m.id = %s AND m.lecture_id = %s AND l.user_id = %s AND m.type = 'pdf';
            """,
            (material_id, lecture_id, user_id),
        )
        row = cur.fetchone()

    if not row:
        raise ValueError(
            f"Không tìm thấy tài liệu PDF {material_id} thuộc bài giảng {lecture_id}."
        )

    storage_path, metadata = row[0], row[1]
    if not storage_path:
        raise ValueError(f"Tài liệu {material_id} không có storage_path.")

    if isinstance(metadata, str):
        metadata = json.loads(metadata)

    return storage_path, metadata


def extract_material(material_id: str, lecture_id: str, user_id: str) -> str:
    """Extract text PDF cho một material — cập nhật metadata trạng thái extract."""
    logger.info(
        "Bắt đầu extract PDF material %s (lecture=%s, user=%s)",
        material_id,
        lecture_id,
        user_id,
    )

    storage_path, existing_metadata = _fetch_pdf_material(material_id, lecture_id, user_id)
    file_name = (existing_metadata or {}).get("file_name")

    _update_material_extract_metadata(
        material_id,
        {
            "extract_status": _EXTRACT_STATUS_PROCESSING,
            "extract_started_at": _utc_now_iso(),
        },
    )

    try:
        text = extract_material_text(storage_path)
        _update_material_extract_metadata(
            material_id,
            {
                "extract_status": _EXTRACT_STATUS_COMPLETED,
                "extracted_char_count": len(text),
                "extracted_at": _utc_now_iso(),
                "extract_error": None,
            },
        )
        logger.info(
            "Extract PDF material %s hoàn tất (%d ký tự, file=%s).",
            material_id,
            len(text),
            file_name or storage_path,
        )
        return text
    except Exception as exc:
        logger.error("Lỗi extract PDF material %s: %s", material_id, exc)
        _update_material_extract_metadata(
            material_id,
            {
                "extract_status": _EXTRACT_STATUS_FAILED,
                "extract_error": str(exc),
                "extract_failed_at": _utc_now_iso(),
            },
        )
        raise
