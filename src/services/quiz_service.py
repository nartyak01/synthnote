"""LLM #4 — generate quiz from retrieved context (US-06 / O5)."""

from __future__ import annotations

import json
import logging
import time
from typing import Any

from litellm import completion as litellm_completion
from litellm.exceptions import ServiceUnavailableError

from src.config import get_settings
from src.services.db import get_db_cursor
from src.models.schemas import GeneratedQuiz
from src.utils.prompts import QUIZ_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

completion = litellm_completion

MAX_QUIZZES_PER_LECTURE = 5
MAX_PREVIOUS_QUIZ_SETS_FOR_DEDUP = 3


def _truncate_context(context: str, max_chars: int) -> str:
    if len(context) <= max_chars:
        return context
    return context[:max_chars] + "\n\n[... context truncated ...]"


def count_lecture_quizzes(lecture_id: str) -> int:
    """Đếm số bộ quiz hiện có của một bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            "SELECT COUNT(*) FROM public.lecture_quizzes WHERE lecture_id = %s;",
            (lecture_id,),
        )
        row = cur.fetchone()
    return int(row[0]) if row else 0


def load_previous_quizzes_for_dedup(lecture_id: str) -> list[dict[str, Any]]:
    """Lấy tối đa N bộ quiz gần nhất để đưa vào prompt chống trùng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT title, questions
            FROM public.lecture_quizzes
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT %s;
            """,
            (lecture_id, MAX_PREVIOUS_QUIZ_SETS_FOR_DEDUP),
        )
        rows = cur.fetchall()
    return [{"title": row[0], "questions": row[1]} for row in rows]


def format_previous_quizzes(previous_quizzes: list[dict[str, Any]]) -> str:
    """Format danh sách câu hỏi cũ (chỉ text question) cho user prompt."""
    if not previous_quizzes:
        return ""

    parts: list[str] = []
    for quiz in previous_quizzes[:MAX_PREVIOUS_QUIZ_SETS_FOR_DEDUP]:
        title = (quiz.get("title") or "Bài quiz").strip()
        questions = quiz.get("questions") or []
        lines = [f'Bộ "{title}":']
        for idx, item in enumerate(questions, 1):
            if not isinstance(item, dict):
                continue
            text = (item.get("question") or "").strip()
            if text:
                lines.append(f"{idx}. {text}")
        if len(lines) > 1:
            parts.append("\n".join(lines))
    return "\n\n".join(parts)


def build_quiz_user_message(context: str, previous_quizzes: list[dict[str, Any]] | None = None) -> str:
    """Ghép context và (tuỳ chọn) các câu hỏi quiz trước vào user message."""
    previous_text = format_previous_quizzes(previous_quizzes or [])
    parts = [f"CONTEXT:\n{context}"]
    if previous_text:
        parts.append(
            "PREVIOUS_QUIZZES (tránh trùng câu hỏi tương tự):\n"
            f"{previous_text}"
        )
    parts.append("Hãy tạo bài quiz kiểm tra kiến thức mới từ context trên.")
    return "\n\n".join(parts)


def generate_quiz(
    context: str,
    *,
    previous_quizzes: list[dict[str, Any]] | None = None,
    model: str | None = None,
) -> tuple[dict, int, int]:
    """Sinh quiz MCQ từ hybrid context. Trả (quiz_dict, tokens_input, tokens_output)."""
    settings = get_settings()
    model = model or settings.model_name
    max_chars = settings.max_rag_context_chars
    context_trimmed = _truncate_context(context.strip(), max_chars)

    if not context_trimmed:
        raise ValueError("Context rỗng — không thể sinh quiz.")

    messages = [
        {"role": "system", "content": QUIZ_SYSTEM_PROMPT},
        {
            "role": "user",
            "content": build_quiz_user_message(context_trimmed, previous_quizzes),
        },
    ]

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            response = completion(
                model=model,
                messages=messages,
                temperature=0.4,
                response_format=GeneratedQuiz,
            )
            usage = getattr(response, "usage", None)
            tokens_in = getattr(usage, "prompt_tokens", 0) if usage else 0
            tokens_out = getattr(usage, "completion_tokens", 0) if usage else 0
            quiz = json.loads(response.choices[0].message.content)
            return quiz, tokens_in, tokens_out
        except (ServiceUnavailableError, json.JSONDecodeError) as e:
            last_err = e
            wait = 5 * (attempt + 1)
            logger.warning("generate_quiz attempt %d failed (%s), retry in %ds", attempt + 1, type(e).__name__, wait)
            time.sleep(wait)
        except Exception:
            raise

    raise RuntimeError(f"generate_quiz failed after 3 attempts: {last_err}")
