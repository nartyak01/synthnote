"""Retrieve transcript chunks via pgvector (Gói 2 — task 2.4)."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

from src.services.db import get_db_cursor
from src.services.embedding_service import embed_query, embedding_to_pgvector

logger = logging.getLogger(__name__)


@dataclass
class TranscriptRetrievedChunk:
    chunk_id: str
    content: str
    recording_id: str | None
    chunk_index: int
    distance: float
    score: float
    metadata: dict | None


def _parse_metadata(raw) -> dict | None:
    if raw is None:
        return None
    if isinstance(raw, str):
        return json.loads(raw)
    return raw


def retrieve_transcript_chunks(
    lecture_id: str,
    query: str,
    top_k: int = 5,
    recording_id: str | None = None,
) -> list[TranscriptRetrievedChunk]:
    """Embed query và tìm top-k chunks transcript gần nhất (cosine distance)."""
    if not query.strip():
        return []

    query_vec = embedding_to_pgvector(embed_query(query))

    sql = """
        SELECT id, chunk_index, content, recording_id, metadata,
               (embedding <=> %s::vector) AS distance
        FROM public.lecture_chunks
        WHERE lecture_id = %s
          AND source = 'transcript'
          AND embedding IS NOT NULL
    """
    params: list[object] = [query_vec, lecture_id]

    if recording_id:
        sql += " AND recording_id = %s"
        params.append(recording_id)

    sql += """
        ORDER BY embedding <=> %s::vector
        LIMIT %s
    """
    params.extend([query_vec, top_k])

    with get_db_cursor() as cur:
        cur.execute(sql, params)
        rows = cur.fetchall()

    results = []
    for row in rows:
        distance = float(row[5])
        results.append(
            TranscriptRetrievedChunk(
                chunk_id=str(row[0]),
                chunk_index=row[1],
                content=row[2],
                recording_id=str(row[3]) if row[3] else None,
                metadata=_parse_metadata(row[4]),
                distance=distance,
                score=1.0 - distance,
            )
        )

    logger.info(
        "Retrieved %d transcript chunks for lecture %s (query_len=%d, top_k=%d).",
        len(results),
        lecture_id,
        len(query.strip()),
        top_k,
    )
    return results


def format_transcript_chunks_context(chunks: list[TranscriptRetrievedChunk]) -> str:
    """Ghép chunks transcript thành context string cho LLM."""
    if not chunks:
        return ""

    parts = []
    for i, chunk in enumerate(chunks, 1):
        start = (chunk.metadata or {}).get("start_time")
        end = (chunk.metadata or {}).get("end_time")
        label = f"[{i}]"
        if start is not None and end is not None:
            label = f"[{i}] ({start}s–{end}s)"
        parts.append(f"{label}\n{chunk.content}")
    return "\n\n---\n\n".join(parts)
