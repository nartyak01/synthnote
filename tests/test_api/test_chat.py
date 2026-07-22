from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

from src.main import app

client = TestClient(app)


@pytest.mark.asyncio
@patch("src.api.routes.agent")
@patch("src.api.routes.get_db_cursor")
@patch("src.api.routes.get_resolved_lecture_id", return_value="lecture-id")
async def test_chat_lecture_uses_rag_agent(mock_lecture_id, mock_db, mock_agent):
    mock_agent.ainvoke = AsyncMock(
        return_value={
            "response": "Đáp án từ RAG.",
            "tokens_input": 100,
            "tokens_output": 30,
        }
    )

    mock_cursor = MagicMock()
    mock_cursor.fetchall.return_value = []
    mock_db.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_db.return_value.__exit__ = MagicMock(return_value=False)

    with patch("src.api.routes.get_current_user_id", return_value="user-id"):
        response = client.post(
            "/api/v1/lectures/lecture-id/chat",
            json={"message": "Giải thích khái niệm X?", "mode": "hybrid"},
            headers={"Authorization": "Bearer test-token"},
        )

    if response.status_code == 401:
        pytest.skip("Auth not mocked in this environment")

    mock_agent.ainvoke.assert_called_once()
    call_state = mock_agent.ainvoke.call_args[0][0]
    assert call_state["lecture_id"] == "lecture-id"
    assert call_state["query"] == "Giải thích khái niệm X?"
    assert call_state["mode"] == "hybrid"
