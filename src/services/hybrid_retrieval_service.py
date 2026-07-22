"""Hybrid retrieval — merge transcript + material chunks (H.1, H.2)."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field

from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.material_retrieval_service import (
    RetrievedChunk,
    format_material_chunks_context,
    retrieve_material_chunks,
)
from src.services.transcript_retrieval_service import (
    TranscriptRetrievedChunk,
    format_transcript_chunks_context,
    retrieve_transcript_chunks,
)

logger = logging.getLogger(__name__)


@dataclass
class HybridContext:
    transcript_chunks: list[TranscriptRetrievedChunk] = field(default_factory=list)
    material_chunks: list[RetrievedChunk] = field(default_factory=list)


def lecture_has_any_indexed_chunks(lecture_id: str) -> bool:
    """True nếu lecture có ít nhất một chunk transcript hoặc material đã embed."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1
                FROM public.lecture_chunks
                WHERE lecture_id = %s
                  AND embedding IS NOT NULL
                  AND source IN ('transcript', 'material')
            );
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    return bool(row and row[0])


def retrieve_hybrid_chunks(
    lecture_id: str,
    query: str,
    top_k: int | None = None,
    mode: str = "hybrid",
) -> HybridContext:
    """Gọi retrieval transcript và/hoặc material; skip nguồn rỗng.

    mode=hybrid: gọi cả hai tool, merge nguồn có data.
    mode=transcript|materials: ưu tiên nguồn đó; nếu rỗng thì fallback sang nguồn còn lại.
    """
    settings = get_settings()
    k = top_k if top_k is not None else getattr(settings, "retrieval_top_k", 5)

    transcript_chunks: list[TranscriptRetrievedChunk] = []
    material_chunks: list[RetrievedChunk] = []

    if mode in ("hybrid", "transcript"):
        transcript_chunks = retrieve_transcript_chunks(lecture_id, query, top_k=k)

    if mode in ("hybrid", "materials"):
        material_chunks = retrieve_material_chunks(lecture_id, query, top_k=k)

    if mode == "transcript" and not transcript_chunks:
        material_chunks = retrieve_material_chunks(lecture_id, query, top_k=k)
        if material_chunks:
            logger.info(
                "Transcript retrieval rỗng cho lecture %s — dùng material chunks.",
                lecture_id,
            )
    elif mode == "materials" and not material_chunks:
        transcript_chunks = retrieve_transcript_chunks(lecture_id, query, top_k=k)
        if transcript_chunks:
            logger.info(
                "Material retrieval rỗng cho lecture %s — dùng transcript chunks.",
                lecture_id,
            )

    return HybridContext(
        transcript_chunks=transcript_chunks,
        material_chunks=material_chunks,
    )


def format_hybrid_context(ctx: HybridContext) -> str:
    """Merge 2 nguồn với label [Transcript] / [Material]; empty-safe."""
    parts: list[str] = []

    transcript_text = format_transcript_chunks_context(ctx.transcript_chunks)
    if transcript_text:
        parts.append(f"## [Transcript]\n{transcript_text}")

    material_text = format_material_chunks_context(ctx.material_chunks)
    if material_text:
        parts.append(f"## [Material]\n{material_text}")

    return "\n\n".join(parts)


def build_quiz_retrieval_query(lecture_id: str) -> str:
    """Đọc title + key_concepts → query string cho quiz retrieval."""
    title = ""
    concepts: list[str] = []

    with get_db_cursor() as cur:
        cur.execute(
            "SELECT title FROM public.lectures WHERE id = %s;",
            (lecture_id,),
        )
        row = cur.fetchone()
        if row:
            title = (row[0] or "").strip()

        cur.execute(
            """
            SELECT key_concepts
            FROM public.lecture_summaries
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        summary_row = cur.fetchone()

    if summary_row and summary_row[0]:
        raw = summary_row[0]
        if isinstance(raw, str):
            raw = json.loads(raw)
        if isinstance(raw, list):
            for item in raw:
                if isinstance(item, dict):
                    concept = (item.get("concept") or "").strip()
                    if concept:
                        concepts.append(concept)
                elif isinstance(item, str) and item.strip():
                    concepts.append(item.strip())

    if concepts:
        concepts_text = ", ".join(concepts[:10])
        if title:
            return f"{title}: {concepts_text}"
        return concepts_text

    return title or "nội dung bài giảng"
