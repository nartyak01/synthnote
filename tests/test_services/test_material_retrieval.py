from unittest.mock import MagicMock, patch

from src.services.material_retrieval_service import (
    RetrievedChunk,
    format_material_chunks_context,
    retrieve_material_chunks,
)


@patch("src.services.material_retrieval_service.get_db_cursor")
@patch("src.services.material_retrieval_service.embed_query")
@patch("src.services.material_retrieval_service.embedding_to_pgvector")
def test_retrieve_material_chunks_returns_results(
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
            "ETL pipeline content",
            "22222222-2222-2222-2222-222222222222",
            {"file_name": "test.pdf"},
            0.15,
        ),
    ]
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    results = retrieve_material_chunks(
        "lecture-id",
        "ETL vs ELT",
        top_k=3,
    )

    assert len(results) == 1
    assert results[0].content == "ETL pipeline content"
    assert results[0].chunk_index == 0
    assert results[0].score == 0.85

    executed_sql = mock_cursor.execute.call_args[0][0]
    assert "source = 'material'" in executed_sql
    assert "embedding IS NOT NULL" in executed_sql
    assert mock_cursor.execute.call_args[0][1][-1] == 3


@patch("src.services.material_retrieval_service.embed_query")
def test_retrieve_material_chunks_empty_query(mock_embed_query):
    results = retrieve_material_chunks("lecture-id", "   ", top_k=5)
    assert results == []
    mock_embed_query.assert_not_called()


def test_format_material_chunks_context():
    chunks = [
        RetrievedChunk(
            chunk_id="a",
            content="Apache Airflow DAG",
            material_id="m",
            chunk_index=0,
            distance=0.1,
            score=0.9,
            metadata={"file_name": "Day10.pdf"},
        ),
        RetrievedChunk(
            chunk_id="b",
            content="Data quality dimensions",
            material_id="m",
            chunk_index=1,
            distance=0.2,
            score=0.8,
            metadata=None,
        ),
    ]
    context = format_material_chunks_context(chunks)
    assert "[1] (Day10.pdf)" in context
    assert "Apache Airflow DAG" in context
    assert "---" in context
    assert "[2]" in context
    assert "Data quality dimensions" in context


def test_format_material_chunks_context_empty():
    assert format_material_chunks_context([]) == ""
