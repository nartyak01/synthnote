from unittest.mock import MagicMock, patch

from src.services.hybrid_retrieval_service import (
    HybridContext,
    build_quiz_retrieval_query,
    format_hybrid_context,
    lecture_has_any_indexed_chunks,
    retrieve_hybrid_chunks,
)
from src.services.material_retrieval_service import RetrievedChunk
from src.services.transcript_retrieval_service import TranscriptRetrievedChunk


@patch("src.services.hybrid_retrieval_service.retrieve_material_chunks")
@patch("src.services.hybrid_retrieval_service.retrieve_transcript_chunks")
def test_retrieve_hybrid_chunks_calls_both(mock_transcript, mock_material):
    mock_transcript.return_value = [
        TranscriptRetrievedChunk(
            chunk_id="t1",
            content="transcript text",
            recording_id="r1",
            chunk_index=0,
            distance=0.1,
            score=0.9,
            metadata=None,
        )
    ]
    mock_material.return_value = []

    ctx = retrieve_hybrid_chunks("lecture-id", "test query", top_k=3, mode="hybrid")

    mock_transcript.assert_called_once_with("lecture-id", "test query", top_k=3)
    mock_material.assert_called_once_with("lecture-id", "test query", top_k=3)
    assert len(ctx.transcript_chunks) == 1
    assert ctx.material_chunks == []


@patch("src.services.hybrid_retrieval_service.retrieve_material_chunks")
@patch("src.services.hybrid_retrieval_service.retrieve_transcript_chunks")
def test_retrieve_hybrid_skips_empty_source(mock_transcript, mock_material):
    mock_transcript.return_value = []
    mock_material.return_value = [
        RetrievedChunk(
            chunk_id="m1",
            content="material text",
            material_id="mat1",
            chunk_index=0,
            distance=0.2,
            score=0.8,
            metadata={"file_name": "doc.pdf"},
        )
    ]

    ctx = retrieve_hybrid_chunks("lecture-id", "query", top_k=5)
    formatted = format_hybrid_context(ctx)

    assert "## [Material]" in formatted
    assert "material text" in formatted
    assert "[Transcript]" not in formatted


def test_format_hybrid_context_both_sources():
    ctx = HybridContext(
        transcript_chunks=[
            TranscriptRetrievedChunk(
                chunk_id="t1",
                content="STT content",
                recording_id=None,
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata=None,
            )
        ],
        material_chunks=[
            RetrievedChunk(
                chunk_id="m1",
                content="PDF content",
                material_id="mat1",
                chunk_index=0,
                distance=0.2,
                score=0.8,
                metadata=None,
            )
        ],
    )
    text = format_hybrid_context(ctx)
    assert "## [Transcript]" in text
    assert "## [Material]" in text
    assert "STT content" in text
    assert "PDF content" in text


def test_format_hybrid_context_empty():
    assert format_hybrid_context(HybridContext()) == ""


@patch("src.services.hybrid_retrieval_service.retrieve_material_chunks")
@patch("src.services.hybrid_retrieval_service.retrieve_transcript_chunks")
def test_retrieve_transcript_mode_fallback_to_material(mock_transcript, mock_material):
    mock_transcript.return_value = []
    mock_material.return_value = [
        RetrievedChunk(
            chunk_id="m1",
            content="material only",
            material_id="mat1",
            chunk_index=0,
            distance=0.2,
            score=0.8,
            metadata=None,
        )
    ]

    ctx = retrieve_hybrid_chunks("lecture-id", "query", top_k=5, mode="transcript")

    assert mock_transcript.call_count == 1
    assert mock_material.call_count == 1
    assert ctx.transcript_chunks == []
    assert len(ctx.material_chunks) == 1


@patch("src.services.hybrid_retrieval_service.retrieve_material_chunks")
@patch("src.services.hybrid_retrieval_service.retrieve_transcript_chunks")
def test_retrieve_materials_mode_fallback_to_transcript(mock_transcript, mock_material):
    mock_material.return_value = []
    mock_transcript.return_value = [
        TranscriptRetrievedChunk(
            chunk_id="t1",
            content="transcript only",
            recording_id="r1",
            chunk_index=0,
            distance=0.1,
            score=0.9,
            metadata=None,
        )
    ]

    ctx = retrieve_hybrid_chunks("lecture-id", "query", top_k=5, mode="materials")

    assert mock_material.call_count == 1
    assert mock_transcript.call_count == 1
    assert ctx.material_chunks == []
    assert len(ctx.transcript_chunks) == 1


@patch("src.services.hybrid_retrieval_service.get_db_cursor")
def test_lecture_has_any_indexed_chunks(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = (True,)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    assert lecture_has_any_indexed_chunks("lecture-id") is True


@patch("src.services.hybrid_retrieval_service.get_db_cursor")
def test_build_quiz_retrieval_query_with_concepts(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.side_effect = [
        ("Bài giảng FastAPI",),
        ([{"concept": "REST API"}, {"concept": "Dependency Injection"}],),
    ]
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    query = build_quiz_retrieval_query("lecture-id")

    assert "Bài giảng FastAPI" in query
    assert "REST API" in query
    assert "Dependency Injection" in query


@patch("src.services.hybrid_retrieval_service.get_db_cursor")
def test_build_quiz_retrieval_query_title_fallback(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.side_effect = [("Machine Learning",), None]
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    assert build_quiz_retrieval_query("lecture-id") == "Machine Learning"
