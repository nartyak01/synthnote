"""Retrieval tools wrapping shared services (Gói 2/3)."""

from __future__ import annotations

import logging

from src.config import get_settings
from src.services.hybrid_retrieval_service import (
    format_hybrid_context,
    retrieve_hybrid_chunks,
)
from src.services.material_retrieval_service import (
    format_material_chunks_context,
    retrieve_material_chunks,
)
from src.services.transcript_retrieval_service import (
    format_transcript_chunks_context,
    retrieve_transcript_chunks,
)

logger = logging.getLogger(__name__)


def retrieve_transcript_for_qa(
    lecture_id: str,
    query: str,
    top_k: int | None = None,
) -> str:
    """Retrieve transcript chunks formatted for Q&A context."""
    settings = get_settings()
    k = top_k if top_k is not None else settings.retrieval_top_k
    chunks = retrieve_transcript_chunks(lecture_id, query, top_k=k)
    return format_transcript_chunks_context(chunks)


def retrieve_material_for_qa(
    lecture_id: str,
    query: str,
    top_k: int | None = None,
) -> str:
    """Retrieve material chunks formatted for Q&A context."""
    settings = get_settings()
    k = top_k if top_k is not None else settings.retrieval_top_k
    chunks = retrieve_material_chunks(lecture_id, query, top_k=k)
    return format_material_chunks_context(chunks)


def retrieve_for_qa(lecture_id: str, query: str, mode: str = "hybrid") -> str:
    """Hybrid retrieval for Q&A — skip empty sources, fallback nguồn còn lại."""
    settings = get_settings()
    ctx = retrieve_hybrid_chunks(
        lecture_id,
        query,
        top_k=settings.retrieval_top_k,
        mode=mode,
    )
    logger.info(
        "Q&A retrieval lecture %s mode=%s: transcript=%d chunks, material=%d chunks",
        lecture_id,
        mode,
        len(ctx.transcript_chunks),
        len(ctx.material_chunks),
    )
    return format_hybrid_context(ctx)
