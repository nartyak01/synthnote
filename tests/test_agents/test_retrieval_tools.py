from unittest.mock import patch

from src.agents.tools.retrieval_tools import (
    retrieve_for_qa,
    retrieve_material_for_qa,
    retrieve_transcript_for_qa,
)
from src.services.hybrid_retrieval_service import HybridContext


@patch("src.agents.tools.retrieval_tools.format_transcript_chunks_context")
@patch("src.agents.tools.retrieval_tools.retrieve_transcript_chunks")
def test_retrieve_transcript_for_qa(mock_retrieve, mock_format):
    mock_retrieve.return_value = ["chunk"]
    mock_format.return_value = "formatted transcript"

    result = retrieve_transcript_for_qa("lecture-id", "what is ML")

    assert result == "formatted transcript"
    mock_retrieve.assert_called_once()
    mock_format.assert_called_once_with(["chunk"])


@patch("src.agents.tools.retrieval_tools.format_material_chunks_context")
@patch("src.agents.tools.retrieval_tools.retrieve_material_chunks")
def test_retrieve_material_for_qa(mock_retrieve, mock_format):
    mock_retrieve.return_value = ["chunk"]
    mock_format.return_value = "formatted material"

    result = retrieve_material_for_qa("lecture-id", "what is ETL")

    assert result == "formatted material"
    mock_retrieve.assert_called_once()
    mock_format.assert_called_once_with(["chunk"])


@patch("src.agents.tools.retrieval_tools.format_hybrid_context")
@patch("src.agents.tools.retrieval_tools.retrieve_hybrid_chunks")
def test_retrieve_for_qa_delegates_hybrid(mock_hybrid, mock_format):
    mock_hybrid.return_value = HybridContext()
    mock_format.return_value = "hybrid context"

    result = retrieve_for_qa("lecture-id", "question", mode="hybrid")

    assert result == "hybrid context"
    mock_hybrid.assert_called_once()
    mock_format.assert_called_once()
