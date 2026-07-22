from datetime import datetime, timezone
from unittest.mock import MagicMock, patch
from uuid import UUID

import pytest
from fastapi import HTTPException

from src.api.auth import get_current_user
from src.main import app
from src.models.schemas import ProfileUpdateRequest
from src.services.profile_service import (
    create_profile,
    get_or_create_profile,
    update_profile,
)

MOCK_USER_ID = "12345678-1234-5678-1234-567812345678"
MOCK_EMAIL = "student@example.com"
MOCK_CREATED_AT = datetime(2026, 6, 12, 10, 0, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def override_auth():
    app.dependency_overrides[get_current_user] = lambda: {
        "id": MOCK_USER_ID,
        "email": MOCK_EMAIL,
    }
    yield
    app.dependency_overrides.clear()


def _profile_row(
    display_name="Student",
    plan="free",
):
    return (
        UUID(MOCK_USER_ID),
        display_name,
        plan,
        MOCK_CREATED_AT,
    )


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_get_profile_existing(mock_get_db_cursor, client):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = _profile_row()
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        "/api/v1/me/profile",
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == MOCK_USER_ID
    assert data["email"] == MOCK_EMAIL
    assert data["display_name"] == "Student"
    assert data["plan"] == "free"


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_get_profile_creates_when_missing(mock_get_db_cursor, client):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.side_effect = [None, _profile_row(display_name="Student")]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        "/api/v1/me/profile",
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["display_name"] == "Student"
    assert data["plan"] == "free"
    assert mock_cursor.execute.call_count == 3


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_patch_profile(mock_get_db_cursor, client):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = _profile_row(display_name="Tên mới", plan="standard")
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.patch(
        "/api/v1/me/profile",
        json={"display_name": "Tên mới", "plan": "standard"},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 200
    data = response.json()
    assert data["display_name"] == "Tên mới"
    assert data["plan"] == "standard"


@pytest.mark.asyncio
async def test_patch_profile_empty_body(client):
    response = await client.patch(
        "/api/v1/me/profile",
        json={},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 422


@pytest.mark.asyncio
async def test_patch_profile_invalid_plan(client):
    response = await client.patch(
        "/api/v1/me/profile",
        json={"plan": "premium"},
        headers={"Authorization": "Bearer mock_token"},
    )

    assert response.status_code == 422


def test_create_profile_executes_insert():
    mock_cursor = MagicMock()
    create_profile(mock_cursor, MOCK_USER_ID, MOCK_EMAIL)
    mock_cursor.execute.assert_called_once()
    args = mock_cursor.execute.call_args[0]
    assert "INSERT INTO public.profiles" in args[0]
    assert args[1][0] == MOCK_USER_ID


def test_update_profile_not_found_raises():
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = None
    payload = ProfileUpdateRequest(display_name="Test")

    with pytest.raises(HTTPException) as exc:
        update_profile(mock_cursor, MOCK_USER_ID, payload, MOCK_EMAIL)

    assert exc.value.status_code == 404


def test_get_or_create_profile_returns_existing():
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = _profile_row()

    profile = get_or_create_profile(mock_cursor, MOCK_USER_ID, MOCK_EMAIL)

    assert profile.email == MOCK_EMAIL
    assert profile.plan == "free"
    assert mock_cursor.execute.call_count == 1
