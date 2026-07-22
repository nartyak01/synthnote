import json
from unittest.mock import MagicMock, patch

import pytest

from src.services.quiz_service import (
    build_quiz_user_message,
    format_previous_quizzes,
    generate_quiz,
)


MOCK_QUIZ = {
    "title": "Kiểm tra: Machine Learning",
    "questions": [
        {
            "question": "Câu 1?",
            "options": ["A", "B", "C", "D"],
            "answer": "A",
            "explanation": "Vì A đúng.",
        },
        {
            "question": "Câu 2?",
            "options": ["A", "B", "C", "D"],
            "answer": "B",
            "explanation": "Vì B đúng.",
        },
        {
            "question": "Câu 3?",
            "options": ["A", "B", "C", "D"],
            "answer": "C",
            "explanation": "Vì C đúng.",
        },
        {
            "question": "Câu 4?",
            "options": ["A", "B", "C", "D"],
            "answer": "D",
            "explanation": "Vì D đúng.",
        },
        {
            "question": "Câu 5?",
            "options": ["A", "B", "C", "D"],
            "answer": "A",
            "explanation": "Vì A đúng.",
        },
    ],
}


@patch("src.services.quiz_service.completion")
def test_generate_quiz_returns_parsed_json(mock_completion):
    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content=json.dumps(MOCK_QUIZ)))]
    mock_response.usage = MagicMock(prompt_tokens=100, completion_tokens=200)
    mock_completion.return_value = mock_response

    quiz, tokens_in, tokens_out = generate_quiz("## [Transcript]\nSome context", model="gpt-4o-mini")

    assert quiz["title"] == "Kiểm tra: Machine Learning"
    assert len(quiz["questions"]) == 5
    assert tokens_in == 100
    assert tokens_out == 200
    mock_completion.assert_called_once()


def test_generate_quiz_empty_context_raises():
    with pytest.raises(ValueError, match="Context rỗng"):
        generate_quiz("   ")


def test_format_previous_quizzes_includes_question_text_only():
    previous = [
        {
            "title": "Bộ 1",
            "questions": [
                {"question": "Chain rule là gì?", "options": ["A", "B", "C", "D"], "answer": "A"},
                {"question": "Đạo hàm của x²?", "options": ["A", "B", "C", "D"], "answer": "B"},
            ],
        }
    ]
    text = format_previous_quizzes(previous)
    assert 'Bộ "Bộ 1"' in text
    assert "Chain rule là gì?" in text
    assert "options" not in text


@patch("src.services.quiz_service.completion")
def test_generate_quiz_includes_previous_quizzes_in_user_message(mock_completion):
    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content=json.dumps(MOCK_QUIZ)))]
    mock_response.usage = MagicMock(prompt_tokens=100, completion_tokens=200)
    mock_completion.return_value = mock_response

    previous = [{"title": "Cũ", "questions": [{"question": "Câu cũ?"}]}]
    generate_quiz("Context here", previous_quizzes=previous, model="gpt-4o-mini")

    user_message = mock_completion.call_args.kwargs["messages"][1]["content"]
    assert "PREVIOUS_QUIZZES" in user_message
    assert "Câu cũ?" in user_message
    assert "bài quiz kiểm tra kiến thức mới" in user_message


def test_build_quiz_user_message_without_previous():
    msg = build_quiz_user_message("CTX")
    assert "PREVIOUS_QUIZZES" not in msg
    assert "CTX" in msg
