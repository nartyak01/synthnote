"""Tests for overview Q&A routing."""

import pytest

from src.services.qa_overview_service import (
    format_overview_answer,
    is_overview_question,
    try_answer_overview_question,
)


@pytest.mark.parametrize(
    "query,expected",
    [
        ("nội dung chính của bài giảng là gì", True),
        ("Tóm tắt bài giảng giúp tôi", True),
        ("Bài giảng nói về gì?", True),
        ("What is the main content of this lecture?", True),
        ("ETL khác ELT thế nào?", False),
        ("Tóm tắt gradient descent trong bài", False),
    ],
)
def test_is_overview_question(query, expected):
    assert is_overview_question(query) is expected


def test_format_overview_answer():
    text = format_overview_answer(
        "Bài giảng về multi-agent systems.",
        [
            {"concept": "Supervisor", "description": "Orchestration pattern"},
            {"concept": "CrewAI", "description": ""},
        ],
    )
    assert "Nội dung chính" in text
    assert "multi-agent" in text
    assert "Supervisor" in text
    assert "CrewAI" in text


def test_try_answer_overview_question_returns_none_for_specific_query():
    assert try_answer_overview_question("lecture-1", "ETL là gì?") is None


def test_try_answer_overview_question_uses_summary(monkeypatch):
    monkeypatch.setattr(
        "src.services.qa_overview_service.fetch_latest_lecture_summary",
        lambda _lecture_id: ("Tóm tắt bài giảng.", [{"concept": "RAG", "description": "Retrieval"}]),
    )
    answer = try_answer_overview_question("lecture-1", "nội dung chính của bài giảng là gì")
    assert answer is not None
    assert "Tóm tắt bài giảng." in answer
    assert "RAG" in answer
