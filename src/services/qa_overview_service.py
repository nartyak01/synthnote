"""Overview Q&A — trả summary/key_concepts cho câu hỏi tổng quan bài giảng."""

from __future__ import annotations

import json
import re
from typing import Any

from src.services.db import get_db_cursor

_OVERVIEW_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"nội dung chính", re.IGNORECASE),
    re.compile(r"tổng quan", re.IGNORECASE),
    re.compile(
        r"bài giảng.*(nói về gì|là gì|về gì|học gì|talk about)",
        re.IGNORECASE,
    ),
    re.compile(r"tóm tắt.*(bài giảng|bài học|lecture)", re.IGNORECASE),
    re.compile(r"(main content|lecture about|summarize the lecture|overview of)", re.IGNORECASE),
    re.compile(
        r"^(tóm tắt|summary|overview)(\s+(giúp|cho tôi|please))?[!.?]*$",
        re.IGNORECASE,
    ),
)


def is_overview_question(query: str) -> bool:
    """True khi user hỏi tổng quan/tóm tắt toàn bài (không phải chi tiết một chủ đề)."""
    text = (query or "").strip()
    if not text:
        return False
    if any(pattern.search(text) for pattern in _OVERVIEW_PATTERNS):
        return True
    return False


def _parse_key_concepts(raw: Any) -> list[dict[str, str]]:
    if raw is None:
        return []
    if isinstance(raw, str):
        raw = json.loads(raw)
    if not isinstance(raw, list):
        return []

    concepts: list[dict[str, str]] = []
    for item in raw:
        if isinstance(item, dict):
            concept = (item.get("concept") or "").strip()
            description = (item.get("description") or "").strip()
            if concept:
                concepts.append({"concept": concept, "description": description})
        elif isinstance(item, str) and item.strip():
            concepts.append({"concept": item.strip(), "description": ""})
    return concepts


def fetch_latest_lecture_summary(lecture_id: str) -> tuple[str, list[dict[str, str]]] | None:
    """Lấy summary + key_concepts mới nhất; None nếu chưa có."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT summary, key_concepts
            FROM public.lecture_summaries
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()

    if not row:
        return None

    summary = (row[0] or "").strip()
    concepts = _parse_key_concepts(row[1])
    if not summary and not concepts:
        return None
    return summary, concepts


def format_overview_answer(summary: str, key_concepts: list[dict[str, str]]) -> str:
    """Format câu trả lời overview từ artifacts pipeline."""
    parts: list[str] = []

    if summary:
        parts.append(f"**Nội dung chính:**\n\n{summary}")

    if key_concepts:
        lines: list[str] = []
        for item in key_concepts:
            concept = item.get("concept", "").strip()
            description = item.get("description", "").strip()
            if not concept:
                continue
            if description:
                lines.append(f"- **{concept}:** {description}")
            else:
                lines.append(f"- **{concept}**")
        if lines:
            parts.append("**Khái niệm then chốt:**\n\n" + "\n".join(lines))

    return "\n\n".join(parts)


def try_answer_overview_question(lecture_id: str, query: str) -> str | None:
    """Trả câu trả lời overview nếu phù hợp; None để fallback sang RAG."""
    if not is_overview_question(query):
        return None

    row = fetch_latest_lecture_summary(lecture_id)
    if not row:
        return None

    summary, key_concepts = row
    return format_overview_answer(summary, key_concepts)
