from unittest.mock import MagicMock, patch

from src.services.transcript_retrieval_service import (
    format_transcript_chunks_context,
    retrieve_transcript_chunks,
)
from src.services.transcript_retrieval_service import TranscriptRetrievedChunk


@patch("src.services.transcript_retrieval_service.get_db_cursor")
@patch("src.services.transcript_retrieval_service.embed_query")
@patch("src.services.transcript_retrieval_service.embedding_to_pgvector")
def test_retrieve_transcript_chunks_returns_results(
    mock_to_pgvector,
    mock_embed_query,
    mock_get_db_cursor,
):
    mock_embed_query.return_value = [0.1, 0.2, 0.3]
    mock_to_pgvector.return_value = "[0.1,0.2,0.3]"

    mock_cursor = MagicMock()
    mock_cursor.fetchall.return_value = [
        (
            "11111111-1111-1111-1111-111111111111",
            0,
            "Transcript chunk content",
            "22222222-2222-2222-2222-222222222222",
            {"start_time": 0, "end_time": 30},
            0.15,
        ),
    ]
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    results = retrieve_transcript_chunks("lecture-id", "machine learning", top_k=3)

    assert len(results) == 1
    assert results[0].content == "Transcript chunk content"
    executed_sql = mock_cursor.execute.call_args[0][0]
    assert "source = 'transcript'" in executed_sql


def test_format_transcript_chunks_context():
    chunks = [
        TranscriptRetrievedChunk(
            chunk_id="a",
            content="Gradient descent",
            recording_id="r1",
            chunk_index=0,
            distance=0.1,
            score=0.9,
            metadata={"start_time": 10, "end_time": 40},
        ),
    ]
    context = format_transcript_chunks_context(chunks)
    assert "Gradient descent" in context
    assert "10s" in context
