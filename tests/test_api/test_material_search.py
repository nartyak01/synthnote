from unittest.mock import patch
from uuid import uuid4

import pytest

from src.main import app
from src.api.auth import get_current_user_id
from src.api.routes import get_resolved_lecture_id
from src.services.material_retrieval_service import RetrievedChunk


MOCK_USER_ID = "12345678-1234-5678-1234-567812345678"
MOCK_LECTURE_ID = "f95999b2-cb2a-4381-8c38-07bd8647af48"


@pytest.fixture(autouse=True)
def override_auth():
    app.dependency_overrides[get_current_user_id] = lambda: MOCK_USER_ID
    app.dependency_overrides[get_resolved_lecture_id] = lambda: MOCK_LECTURE_ID
    yield
    app.dependency_overrides.clear()


@pytest.mark.asyncio
@patch("src.api.routes.retrieve_material_chunks")
async def test_search_material_chunks_success(mock_retrieve, client):
    material_id = str(uuid4())
    mock_retrieve.return_value = [
        RetrievedChunk(
            chunk_id=str(uuid4()),
            content="ETL vs ELT comparison",
            material_id=material_id,
            chunk_index=2,
            distance=0.12,
            score=0.88,
            metadata={"file_name": "Day10.pdf"},
        ),
    ]

    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/materials/search",
        json={"query": "ETL vs ELT", "top_k": 5},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["query"] == "ETL vs ELT"
    assert data["top_k"] == 5
    assert len(data["chunks"]) == 1
    assert data["chunks"][0]["content"] == "ETL vs ELT comparison"
    assert data["chunks"][0]["score"] == 0.88

    mock_retrieve.assert_called_once_with(
        MOCK_LECTURE_ID,
        "ETL vs ELT",
        top_k=5,
        material_id=None,
    )


@pytest.mark.asyncio
async def test_search_material_chunks_empty_query(client):
    response = await client.post(
        f"/api/v1/lectures/{MOCK_LECTURE_ID}/materials/search",
        json={"query": "", "top_k": 5},
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 422
