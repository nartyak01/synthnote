"""RAG readiness checks shared by Quiz and Q&A."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException, status

from src.services.db import get_db_cursor

logger = logging.getLogger(__name__)

RagMode = Literal["hybrid", "transcript", "materials"]
RagStatus = Literal["ready", "indexing", "not_indexed", "no_source", "index_failed"]


@dataclass
class RagReadiness:
    status: RagStatus
    message: str
    user_action: str | None
    has_transcript_segments: bool
    has_pdf_materials: bool
    has_transcript_chunks: bool
    has_material_chunks: bool
    active_job_id: str | None = None
    last_job_id: str | None = None
    last_job_status: str | None = None
    index_error: str | None = None

    def to_dict(self) -> dict:
        return {
            "status": self.status,
            "message": self.message,
            "user_action": self.user_action,
            "has_transcript_segments": self.has_transcript_segments,
            "has_pdf_materials": self.has_pdf_materials,
            "has_transcript_chunks": self.has_transcript_chunks,
            "has_material_chunks": self.has_material_chunks,
            "active_job_id": self.active_job_id,
            "last_job_id": self.last_job_id,
            "last_job_status": self.last_job_status,
            "index_error": self.index_error,
        }


def _fetch_lecture_sources(lecture_id: str) -> tuple[bool, bool, bool, bool]:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT
                EXISTS (
                    SELECT 1
                    FROM public.transcript_segments ts
                    INNER JOIN public.recordings r ON r.id = ts.recording_id
                    WHERE r.lecture_id = %s
                ),
                EXISTS (
                    SELECT 1
                    FROM public.lecture_materials
                    WHERE lecture_id = %s AND type = 'pdf'
                ),
                EXISTS (
                    SELECT 1
                    FROM public.lecture_chunks
                    WHERE lecture_id = %s
                      AND source = 'transcript'
                      AND embedding IS NOT NULL
                ),
                EXISTS (
                    SELECT 1
                    FROM public.lecture_chunks
                    WHERE lecture_id = %s
                      AND source = 'material'
                      AND embedding IS NOT NULL
                );
            """,
            (lecture_id, lecture_id, lecture_id, lecture_id),
        )
        row = cur.fetchone()
    if not row:
        return False, False, False, False
    return bool(row[0]), bool(row[1]), bool(row[2]), bool(row[3])


def _fetch_active_index_job_id(lecture_id: str) -> str | None:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id
            FROM public.lecture_index_jobs
            WHERE lecture_id = %s
              AND status IN ('queued', 'processing')
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    return str(row[0]) if row else None


def _fetch_last_index_job(lecture_id: str) -> tuple[str | None, str | None, str | None]:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, status, error_message
            FROM public.lecture_index_jobs
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    if not row:
        return None, None, None
    return str(row[0]), row[1], row[2]


def _is_ready_for_mode(
    mode: RagMode,
    *,
    has_transcript_segments: bool,
    has_pdf_materials: bool,
    has_transcript_chunks: bool,
    has_material_chunks: bool,
) -> bool:
    if mode == "hybrid":
        return has_transcript_chunks or has_material_chunks

    if mode == "transcript":
        if has_transcript_chunks:
            return True
        if not has_transcript_segments and has_material_chunks:
            return True
        return False

    if mode == "materials":
        if has_material_chunks:
            return True
        if not has_pdf_materials and has_transcript_chunks:
            return True
        return False

    return has_transcript_chunks or has_material_chunks


def _has_any_source(has_transcript_segments: bool, has_pdf_materials: bool) -> bool:
    return has_transcript_segments or has_pdf_materials


def get_lecture_rag_readiness(lecture_id: str, mode: RagMode = "hybrid") -> RagReadiness:
    """Evaluate whether lecture has indexed chunks ready for RAG (Quiz / Q&A)."""
    has_transcript_segments, has_pdf_materials, has_transcript_chunks, has_material_chunks = (
        _fetch_lecture_sources(lecture_id)
    )
    active_job_id = _fetch_active_index_job_id(lecture_id)
    last_job_id, last_job_status, index_error = _fetch_last_index_job(lecture_id)

    base = RagReadiness(
        status="no_source",
        message="",
        user_action=None,
        has_transcript_segments=has_transcript_segments,
        has_pdf_materials=has_pdf_materials,
        has_transcript_chunks=has_transcript_chunks,
        has_material_chunks=has_material_chunks,
        active_job_id=active_job_id,
        last_job_id=last_job_id,
        last_job_status=last_job_status,
        index_error=index_error,
    )

    if active_job_id:
        base.status = "indexing"
        base.user_action = "wait"
        base.message = (
            "Đang lập chỉ mục nội dung cho bài giảng. "
            "Vui lòng thử lại sau vài phút."
        )
        base.active_job_id = active_job_id or base.active_job_id
        return base

    if _is_ready_for_mode(
        mode,
        has_transcript_segments=has_transcript_segments,
        has_pdf_materials=has_pdf_materials,
        has_transcript_chunks=has_transcript_chunks,
        has_material_chunks=has_material_chunks,
    ):
        base.status = "ready"
        base.message = "Nội dung RAG đã sẵn sàng."
        return base

    if not _has_any_source(has_transcript_segments, has_pdf_materials):
        base.status = "no_source"
        base.user_action = "transcribe_or_upload"
        if mode == "transcript":
            base.message = (
                "Chưa có transcript. Vui lòng transcribe bản ghi âm trước khi hỏi đáp."
            )
            base.user_action = "transcribe"
        elif mode == "materials":
            base.message = (
                "Chưa có tài liệu PDF. Vui lòng upload tài liệu trước khi hỏi đáp."
            )
            base.user_action = "upload_material"
        else:
            base.message = (
                "Chưa có nội dung để hỏi đáp hoặc tạo quiz. "
                "Hãy transcribe bản ghi âm hoặc upload tài liệu PDF."
            )
        return base

    if last_job_status == "failed":
        base.status = "index_failed"
        base.user_action = "retry_index"
        err = (index_error or "").strip()
        base.message = (
            f"Index nội dung thất bại{f': {err}' if err else ''}. "
            "Vui lòng thử lại Index."
        )
        return base

    base.status = "not_indexed"
    base.user_action = "index"
    base.message = (
        "Nội dung đã có nhưng chưa được index cho tìm kiếm. "
        "Vui lòng chạy Index hoặc đợi hệ thống index tự động sau khi transcribe xong."
    )
    return base


def raise_if_not_rag_ready(lecture_id: str, mode: RagMode = "hybrid") -> RagReadiness:
    """Raise HTTPException when lecture is not ready for RAG; return readiness when ready."""
    readiness = get_lecture_rag_readiness(lecture_id, mode=mode)
    if readiness.status == "ready":
        return readiness

    status_code = status.HTTP_400_BAD_REQUEST
    if readiness.status == "indexing":
        status_code = status.HTTP_409_CONFLICT
    elif readiness.status == "index_failed":
        status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    logger.info(
        "RAG not ready lecture=%s mode=%s status=%s action=%s",
        lecture_id,
        mode,
        readiness.status,
        readiness.user_action,
    )
    raise HTTPException(status_code=status_code, detail=readiness.to_dict())
