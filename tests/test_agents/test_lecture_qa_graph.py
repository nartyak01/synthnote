from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from src.agents.graph import agent


@pytest.mark.asyncio
@patch("src.agents.nodes.qa_nodes.completion")
@patch("src.agents.nodes.qa_nodes.build_qa_citations", return_value=[])
@patch("src.agents.nodes.qa_nodes.format_hybrid_context")
@patch("src.agents.nodes.qa_nodes.retrieve_hybrid_chunks")
async def test_lecture_qa_graph_grounded_flow(mock_hybrid, mock_format, mock_citations, mock_completion):
    from src.services.hybrid_retrieval_service import HybridContext

    mock_hybrid.return_value = HybridContext()
    mock_format.return_value = "## [Transcript]\nNội dung bài giảng về gradient descent."

    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content="Gradient descent là thuật toán tối ưu."))]
    mock_response.usage = MagicMock(prompt_tokens=50, completion_tokens=20)
    mock_completion.return_value = mock_response

    result = await agent.ainvoke({
        "lecture_id": "lecture-123",
        "query": "Gradient descent là gì?",
        "mode": "hybrid",
    })

    assert "gradient" in result.get("response", "").lower()
    assert result.get("tokens_output", 0) == 20
    mock_hybrid.assert_called_once()


@pytest.mark.asyncio
@patch("src.agents.nodes.qa_nodes.completion")
@patch("src.agents.nodes.qa_nodes.build_qa_citations", return_value=[])
@patch("src.agents.nodes.qa_nodes.format_hybrid_context")
@patch("src.agents.nodes.qa_nodes.retrieve_hybrid_chunks")
async def test_lecture_qa_graph_material_only_with_transcript_mode(
    mock_hybrid, mock_format, mock_citations, mock_completion
):
    from src.services.hybrid_retrieval_service import HybridContext
    from src.services.material_retrieval_service import RetrievedChunk

    mock_hybrid.return_value = HybridContext(
        material_chunks=[
            RetrievedChunk(
                chunk_id="m1",
                content="Nội dung PDF",
                material_id="mat1",
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata=None,
            )
        ],
    )
    mock_format.return_value = "## [Material]\nNội dung PDF"

    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content="Trả lời từ PDF."))]
    mock_response.usage = MagicMock(prompt_tokens=40, completion_tokens=15)
    mock_completion.return_value = mock_response

    result = await agent.ainvoke({
        "lecture_id": "lecture-123",
        "query": "Giải thích?",
        "mode": "transcript",
    })

    assert "pdf" in result.get("response", "").lower()
    mock_hybrid.assert_called_once()
    assert mock_hybrid.call_args.kwargs.get("mode") == "transcript"


@pytest.mark.asyncio
async def test_lecture_qa_graph_no_context():
    with patch("src.agents.nodes.qa_nodes.retrieve_hybrid_chunks") as mock_hybrid, patch(
        "src.agents.nodes.qa_nodes.format_hybrid_context", return_value=""
    ), patch("src.agents.nodes.qa_nodes.build_qa_citations", return_value=[]):
        from src.services.hybrid_retrieval_service import HybridContext

        mock_hybrid.return_value = HybridContext()

        result = await agent.ainvoke({
            "lecture_id": "lecture-123",
            "query": "Câu hỏi test?",
            "mode": "hybrid",
        })

        assert "index" in result.get("response", "").lower()


@pytest.mark.asyncio
async def test_demo_chat_without_lecture_id():
    result = await agent.ainvoke({"query": "Hello"})
    assert "response" in result
    assert result["response"]


@pytest.mark.asyncio
@patch("src.agents.nodes.qa_nodes.try_answer_overview_question")
async def test_lecture_qa_graph_overview_uses_summary(mock_overview):
    mock_overview.return_value = "**Nội dung chính:**\n\nBài về multi-agent."

    with patch("src.agents.nodes.qa_nodes.retrieve_hybrid_chunks") as mock_hybrid:
        result = await agent.ainvoke({
            "lecture_id": "lecture-123",
            "query": "nội dung chính của bài giảng là gì",
            "mode": "hybrid",
        })

    assert "multi-agent" in result.get("response", "")
    assert result.get("citations") == []
    mock_hybrid.assert_not_called()


@pytest.mark.asyncio
@patch("src.agents.nodes.qa_nodes.completion")
@patch("src.agents.nodes.qa_nodes.build_qa_citations")
@patch("src.agents.nodes.qa_nodes.format_hybrid_context")
@patch("src.agents.nodes.qa_nodes.retrieve_hybrid_chunks")
@patch("src.agents.nodes.qa_nodes.try_answer_overview_question", return_value=None)
async def test_lecture_qa_graph_strips_citations_on_not_found(
    mock_overview, mock_hybrid, mock_format, mock_citations, mock_completion
):
    from src.services.hybrid_retrieval_service import HybridContext
    from src.utils.prompts import QA_NOT_FOUND_MESSAGE

    mock_hybrid.return_value = HybridContext()
    mock_format.return_value = "## [Transcript]\nMột đoạn nội dung."
    mock_citations.return_value = [
        {"source_type": "transcript", "label": "day20-1.mp3 · 01:00", "recording_id": "rec-1"}
    ]

    mock_response = MagicMock()
    mock_response.choices = [MagicMock(message=MagicMock(content=QA_NOT_FOUND_MESSAGE))]
    mock_response.usage = MagicMock(prompt_tokens=50, completion_tokens=11)
    mock_completion.return_value = mock_response

    result = await agent.ainvoke({
        "lecture_id": "lecture-123",
        "query": "RAG hoạt động thế nào?",
        "mode": "hybrid",
    })

    assert result.get("response") == QA_NOT_FOUND_MESSAGE
    assert result.get("citations") == []
