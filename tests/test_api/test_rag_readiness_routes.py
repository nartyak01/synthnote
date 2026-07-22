from unittest.mock import AsyncMock, patch
from uuid import uuid4

import pytest
from fastapi import HTTPException

from src.main import app
from src.api.auth import get_current_user_id
from src.api.routes import get_resolved_lecture_id


MOCK_USER_ID = "12345678-1234-5678-1234-567812345678"
MOCK_LECTURE_ID = "f95999b2-cb2a-4381-8c38-07bd8647af48"


@pytest.fixture(autouse=True)
def override_auth():
    app.dependency_overrides[get_current_user_id] = lambda: MOCK_USER_ID
    app.dependency_overrides[get_resolved_lecture_id] = lambda: MOCK_LECTURE_ID
    yield
    app.dependency_overrides.clear()


@pytest.mark.asyncio
@patch("src.api.routes.get_lecture_rag_readiness")
async def test_get_rag_readiness_endpoint(mock_get_readiness, client):
    from src.services.rag_readiness_service import RagReadiness

    mock_get_readiness.return_value = RagReadiness(
        status="indexing",
        message="Đang index",
        user_action="wait",
        has_transcript_segments=True,
        has_pdf_materials=False,
        has_transcript_chunks=False,
        has_material_chunks=False,
        active_job_id=str(uuid4()),
    )

    response = await client.get(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/rag-readiness?mode=hybrid",
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "indexing"
    assert data["user_action"] == "wait"


@pytest.mark.asyncio
@patch("src.api.routes.agent")
@patch("src.api.routes.raise_if_not_rag_ready")
async def test_chat_rejects_before_persist_when_not_ready(mock_raise_ready, mock_agent, client):
    mock_raise_ready.side_effect = HTTPException(
        status_code=409,
        detail={"status": "indexing", "message": "Đang index"},
    )

    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/chat",
        json={"message": "Câu hỏi?", "mode": "hybrid"},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 409
    assert response.json()["detail"]["status"] == "indexing"
    mock_agent.ainvoke.assert_not_called()


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
@patch("src.api.routes.agent")
@patch("src.api.routes.raise_if_not_rag_ready")
async def test_chat_proceeds_when_ready(
    mock_raise_ready,
    mock_agent,
    mock_get_db_cursor,
    client,
):
    from src.services.rag_readiness_service import RagReadiness

    mock_raise_ready.return_value = RagReadiness(
        status="ready",
        message="ok",
        user_action=None,
        has_transcript_segments=True,
        has_pdf_materials=False,
        has_transcript_chunks=True,
        has_material_chunks=False,
    )
    mock_agent.ainvoke = AsyncMock(
        return_value={"response": "Trả lời", "tokens_input": 1, "tokens_output": 2}
    )

    mock_cursor = mock_get_db_cursor.return_value.__enter__.return_value
    mock_cursor.fetchall.return_value = [("user", "Câu hỏi?")]

    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/chat",
        json={"message": "Câu hỏi?", "mode": "hybrid"},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    assert response.json()["response"] == "Trả lời"
    mock_agent.ainvoke.assert_called_once()
