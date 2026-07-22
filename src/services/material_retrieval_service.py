"""Retrieve material chunks via pgvector (Gói 3 — task 3.5)."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

from src.services.db import get_db_cursor
from src.services.embedding_service import embed_query, embedding_to_pgvector

logger = logging.getLogger(__name__)


@dataclass
class RetrievedChunk:
    chunk_id: str
    content: str
    material_id: str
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


def retrieve_material_chunks(
    lecture_id: str,
    query: str,
    top_k: int = 5,
    material_id: str | None = None,
) -> list[RetrievedChunk]:
    """Embed query và tìm top-k chunks material gần nhất (cosine distance)."""
    if not query.strip():
        return []

    query_vec = embedding_to_pgvector(embed_query(query))

    sql = """
        SELECT id, chunk_index, content, material_id, metadata,
               (embedding <=> %s::vector) AS distance
        FROM public.lecture_chunks
        WHERE lecture_id = %s
          AND source = 'material'
          AND embedding IS NOT NULL
    """
    params: list = [query_vec, lecture_id]

    if material_id:
        sql += " AND material_id = %s"
        params.append(material_id)

    sql += " ORDER BY embedding <=> %s::vector LIMIT %s"
    params.extend([query_vec, top_k])

    with get_db_cursor() as cur:
        cur.execute(sql, tuple(params))
        rows = cur.fetchall()

    results = []
    for row in rows:
        distance = float(row[5])
        results.append(
            RetrievedChunk(
                chunk_id=str(row[0]),
                chunk_index=row[1],
                content=row[2],
                material_id=str(row[3]),
                metadata=_parse_metadata(row[4]),
                distance=distance,
                score=1.0 - distance,
            )
        )

    logger.info(
        "Retrieved %d material chunks for lecture %s (query_len=%d, top_k=%d).",
        len(results),
        lecture_id,
        len(query.strip()),
        top_k,
    )
    return results


def format_material_chunks_context(chunks: list[RetrievedChunk]) -> str:
    """Ghép chunks thành context string cho LLM (task 3.6)."""
    if not chunks:
        return ""

    parts = []
    for i, chunk in enumerate(chunks, 1):
        file_name = (chunk.metadata or {}).get("file_name", "")
        label = f"[{i}]"
        if file_name:
            label = f"[{i}] ({file_name})"
        parts.append(f"{label}\n{chunk.content}")
    return "\n\n---\n\n".join(parts)
