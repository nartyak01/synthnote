"""Build structured citations for Lecture Q&A from retrieved chunks."""

from __future__ import annotations

from typing import Any

from src.services.db import get_db_cursor
from src.services.hybrid_retrieval_service import HybridContext
from src.utils.prompts import QA_NOT_FOUND_MESSAGE


def _format_timestamp(seconds: float) -> str:
    total = max(0, int(seconds))
    return f"{total // 60:02d}:{total % 60:02d}"


def _recording_labels(lecture_id: str, recording_ids: set[str]) -> dict[str, str]:
    if not recording_ids:
        return {}
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, file_name, sort_order
            FROM public.recordings
            WHERE lecture_id = %s AND id = ANY(%s::uuid[])
            ORDER BY sort_order ASC, created_at ASC;
            """,
            (lecture_id, list(recording_ids)),
        )
        rows = cur.fetchall()
    labels: dict[str, str] = {}
    for row in rows:
        rec_id = str(row[0])
        file_name = (row[1] or "").strip()
        sort_order = row[2] if row[2] is not None else 0
        part = sort_order + 1
        labels[rec_id] = file_name or f"Bản ghi {part}"
    return labels


def _material_labels(lecture_id: str, material_ids: set[str]) -> dict[str, str]:
    if not material_ids:
        return {}
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, metadata
            FROM public.lecture_materials
            WHERE lecture_id = %s AND id = ANY(%s::uuid[]);
            """,
            (lecture_id, list(material_ids)),
        )
        rows = cur.fetchall()
    labels: dict[str, str] = {}
    for row in rows:
        mat_id = str(row[0])
        metadata = row[1] if isinstance(row[1], dict) else {}
        file_name = ""
        if isinstance(metadata, dict):
            file_name = (metadata.get("file_name") or metadata.get("title") or "").strip()
        labels[mat_id] = file_name or "Tài liệu"
    return labels


def build_qa_citations(ctx: HybridContext, lecture_id: str) -> list[dict[str, Any]]:
    """Turn retrieved chunks into deduplicated citation objects for the API."""
    recording_ids = {
        str(chunk.recording_id)
        for chunk in ctx.transcript_chunks
        if chunk.recording_id
    }
    material_ids = {str(chunk.material_id) for chunk in ctx.material_chunks if chunk.material_id}

    rec_labels = _recording_labels(lecture_id, recording_ids)
    mat_labels = _material_labels(lecture_id, material_ids)

    citations: list[dict[str, Any]] = []
    seen: set[tuple[str, str, str | None]] = set()

    for chunk in ctx.transcript_chunks:
        if not chunk.recording_id:
            continue
        rec_id = str(chunk.recording_id)
        metadata = chunk.metadata or {}
        start_raw = metadata.get("start_time")
        start_time = float(start_raw) if start_raw is not None else None
        dedupe_key = ("transcript", rec_id, f"{start_time:.1f}" if start_time is not None else None)
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)

        rec_name = rec_labels.get(rec_id, "Bản ghi")
        if start_time is not None:
            label = f"{rec_name} · {_format_timestamp(start_time)}"
        else:
            label = rec_name

        citations.append(
            {
                "source_type": "transcript",
                "label": label,
                "recording_id": rec_id,
                "material_id": None,
                "start_time": start_time,
            }
        )

    for chunk in ctx.material_chunks:
        mat_id = str(chunk.material_id)
        metadata = chunk.metadata or {}
        file_name = (metadata.get("file_name") or mat_labels.get(mat_id) or "Tài liệu").strip()
        dedupe_key = ("material", mat_id, None)
        if dedupe_key in seen:
            continue
        seen.add(dedupe_key)

        citations.append(
            {
                "source_type": "material",
                "label": file_name,
                "recording_id": None,
                "material_id": mat_id,
                "start_time": None,
            }
        )

    return citations


def filter_qa_citations_for_response(response: str, citations: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Ẩn citations khi answer là fallback không tìm thấy — tránh hiển thị nguồn mâu thuẫn."""
    if (response or "").strip() == QA_NOT_FOUND_MESSAGE:
        return []
    return citations
