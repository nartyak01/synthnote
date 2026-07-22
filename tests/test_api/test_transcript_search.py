from unittest.mock import MagicMock, patch
from uuid import uuid4

import pytest

from src.main import app
from src.api.auth import get_current_user_id
from src.api.routes import get_resolved_lecture_id
from src.services.transcript_retrieval_service import TranscriptRetrievedChunk


MOCK_USER_ID = "12345678-1234-5678-1234-567812345678"
MOCK_LECTURE_ID = "f95999b2-cb2a-4381-8c38-07bd8647af48"


@pytest.fixture(autouse=True)
def override_auth():
    app.dependency_overrides[get_current_user_id] = lambda: MOCK_USER_ID
    app.dependency_overrides[get_resolved_lecture_id] = lambda: MOCK_LECTURE_ID
    yield
    app.dependency_overrides.clear()


@pytest.mark.asyncio
@patch("src.api.routes.retrieve_transcript_chunks")
async def test_search_transcript_chunks_success(mock_retrieve, client):
    recording_id = str(uuid4())
    mock_retrieve.return_value = [
        TranscriptRetrievedChunk(
            chunk_id=str(uuid4()),
            content="Gradient descent explanation",
            recording_id=recording_id,
            chunk_index=0,
            distance=0.1,
            score=0.9,
            metadata={"start_time": 10, "end_time": 40},
        ),
    ]

    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/transcript/search",
        json={"query": "gradient descent", "top_k": 5},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "gradient descent"
    assert len(data["chunks"]) == 1
    assert data["chunks"][0]["content"] == "Gradient descent explanation"

    mock_retrieve.assert_called_once_with(
        MOCK_LECTURE_ID,
        "gradient descent",
        top_k=5,
        recording_id=None,
    )


@pytest.mark.asyncio
@patch("src.api.routes.process_lecture_index_job")
@patch("src.api.routes.get_db_cursor")
async def test_trigger_index_job_queues_worker(mock_get_db_cursor, mock_process, client):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = (uuid4(), "queued", "2026-01-01T00:00:00Z")
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/index",
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "queued"
    assert "job_id" in data
    mock_process.assert_called_once()
