from unittest.mock import MagicMock, patch

from src.services.hybrid_retrieval_service import HybridContext
from src.services.lecture_pipeline import generate_lecture_quiz


@patch("src.services.quiz_service.load_previous_quizzes_for_dedup", return_value=[])
@patch("src.services.lecture_pipeline.get_db_cursor")
@patch("src.services.quiz_service.generate_quiz")
@patch("src.services.hybrid_retrieval_service.retrieve_hybrid_chunks")
@patch("src.services.hybrid_retrieval_service.format_hybrid_context")
@patch("src.services.hybrid_retrieval_service.build_quiz_retrieval_query")
def test_generate_lecture_quiz_persists_llm_result(
    mock_build_query,
    mock_format,
    mock_retrieve,
    mock_generate_quiz,
    mock_db,
    mock_load_previous,
):
    mock_build_query.return_value = "Bài giảng: AI"
    mock_format.return_value = "## [Transcript]\nContext here"
    mock_retrieve.return_value = MagicMock()
    mock_generate_quiz.return_value = (
        {"title": "Quiz AI", "questions": [{"question": "Q?", "options": ["A", "B", "C", "D"], "answer": "A", "explanation": "E"}] * 5},
        150,
        80,
    )

    mock_cursor = MagicMock()
    mock_db.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_db.return_value.__exit__ = MagicMock(return_value=False)

    generate_lecture_quiz("lecture-id", "user-id")

    mock_load_previous.assert_called_once_with("lecture-id")
    mock_generate_quiz.assert_called_once()
    assert mock_generate_quiz.call_args.kwargs["previous_quizzes"] == []
    mock_cursor.execute.assert_called_once()
    sql = mock_cursor.execute.call_args[0][0]
    assert "INSERT INTO public.lecture_quizzes" in sql
    params = mock_cursor.execute.call_args[0][1]
    assert params[1] == "Quiz AI"
    assert params[3] == 150
    assert params[4] == 80


@patch(
    "src.services.quiz_service.load_previous_quizzes_for_dedup",
    return_value=[{"title": "Bộ cũ", "questions": [{"question": "Câu đã có?"}]}],
)
@patch("src.services.lecture_pipeline.get_db_cursor")
@patch("src.services.quiz_service.generate_quiz")
@patch("src.services.hybrid_retrieval_service.format_hybrid_context")
@patch("src.services.hybrid_retrieval_service.retrieve_hybrid_chunks")
@patch("src.services.hybrid_retrieval_service.build_quiz_retrieval_query")
def test_generate_lecture_quiz_passes_previous_quizzes(
    mock_build_query,
    mock_retrieve,
    mock_format,
    mock_generate_quiz,
    mock_db,
    mock_load_previous,
):
    mock_build_query.return_value = "Bài giảng"
    mock_format.return_value = "## [Transcript]\nContext"
    mock_retrieve.return_value = MagicMock()
    mock_generate_quiz.return_value = (
        {"title": "Quiz mới", "questions": [{"question": "Q?", "options": ["A", "B", "C", "D"], "answer": "A", "explanation": "E"}] * 5},
        100,
        50,
    )

    mock_cursor = MagicMock()
    mock_db.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_db.return_value.__exit__ = MagicMock(return_value=False)

    generate_lecture_quiz("lecture-id", "user-id")

    previous = mock_generate_quiz.call_args.kwargs["previous_quizzes"]
    assert len(previous) == 1
    assert previous[0]["questions"][0]["question"] == "Câu đã có?"


@patch("src.services.quiz_service.load_previous_quizzes_for_dedup", return_value=[])
@patch("src.services.lecture_pipeline.get_db_cursor")
@patch("src.services.quiz_service.generate_quiz")
@patch("src.services.hybrid_retrieval_service.format_hybrid_context")
@patch("src.services.hybrid_retrieval_service.retrieve_hybrid_chunks")
@patch("src.services.hybrid_retrieval_service.build_quiz_retrieval_query")
def test_generate_lecture_quiz_uses_material_only_context(
    mock_build_query,
    mock_retrieve,
    mock_format,
    mock_generate_quiz,
    mock_db,
    mock_load_previous,
):
    from src.services.material_retrieval_service import RetrievedChunk

    mock_build_query.return_value = "Bài giảng"
    mock_retrieve.return_value = HybridContext(
        material_chunks=[
            RetrievedChunk(
                chunk_id="m1",
                content="PDF content",
                material_id="mat1",
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata=None,
            )
        ],
    )
    mock_format.return_value = "## [Material]\nPDF content"
    mock_generate_quiz.return_value = (
        {"title": "Quiz PDF", "questions": [{"question": "Q?", "options": ["A", "B", "C", "D"], "answer": "A", "explanation": "E"}] * 5},
        100,
        50,
    )

    mock_cursor = MagicMock()
    mock_db.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_db.return_value.__exit__ = MagicMock(return_value=False)

    generate_lecture_quiz("lecture-id", "user-id")

    mock_generate_quiz.assert_called_once()
    mock_cursor.execute.assert_called_once()


@patch("src.services.quiz_service.load_previous_quizzes_for_dedup", return_value=[])
@patch("src.services.hybrid_retrieval_service.format_hybrid_context", return_value="")
@patch("src.services.hybrid_retrieval_service.retrieve_hybrid_chunks")
@patch("src.services.hybrid_retrieval_service.build_quiz_retrieval_query", return_value="query")
@patch("src.services.lecture_pipeline.get_db_cursor")
def test_generate_lecture_quiz_skips_when_no_context(
    mock_db, mock_query, mock_retrieve, mock_format, mock_load_previous,
):
    generate_lecture_quiz("lecture-id", "user-id")
    mock_db.return_value.__enter__.return_value.execute.assert_not_called()
