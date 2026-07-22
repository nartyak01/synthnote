from unittest.mock import MagicMock, patch, AsyncMock
from uuid import uuid4
import pytest
from src.main import app
from src.api.auth import get_current_user_id

MOCK_USER_ID = "12345678-1234-5678-1234-567812345678"


@pytest.fixture(autouse=True)
def override_auth():
    """Ghi đè dependency xác thực của FastAPI để trả về mock user ID cố định."""
    app.dependency_overrides[get_current_user_id] = lambda: MOCK_USER_ID
    yield
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_health(client):
    response = await client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"


@pytest.mark.asyncio
async def test_agent_status(client):
    response = await client.get("/api/v1/status")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ready"


@pytest.mark.asyncio
async def test_chat_empty_message(client):
    response = await client.post("/api/v1/chat", json={"message": ""})
    assert response.status_code == 422  # Validation error (min_length=1)


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_create_lecture(mock_get_db_cursor, client):
    """Kiểm tra API tạo bài giảng thành công."""
    mock_cursor = MagicMock()
    mock_id = str(uuid4())
    mock_cursor.fetchone.side_effect = [
        None,  # ensure_unique_slug — slug chưa tồn tại
        (
            mock_id,
            MOCK_USER_ID,
            "Bài giảng Python Cơ Bản",
            "bai-giang-python-co-ban",
            "2026-06-12T00:00:00Z",
            "2026-06-12T00:00:00Z",
        ),
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.post(
        "/api/v1/lectures",
        json={"title": "Bài giảng Python Cơ Bản"},
        headers={"Authorization": "Bearer mock_token"}
    )
    assert response.status_code == 201
    data = response.json()
    assert data["id"] == mock_id
    assert data["title"] == "Bài giảng Python Cơ Bản"
    assert data["slug"] == "bai-giang-python-co-ban"
    assert data["user_id"] == MOCK_USER_ID


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_list_lectures(mock_get_db_cursor, client):
    """Kiểm tra API lấy danh sách bài giảng."""
    mock_cursor = MagicMock()
    mock_id_1 = str(uuid4())
    mock_id_2 = str(uuid4())
    mock_cursor.fetchall.return_value = [
        (mock_id_1, MOCK_USER_ID, "Bài 1", "bai-1", "2026-06-12T00:00:00Z", "2026-06-12T00:00:00Z", 2, 1, True, True, True),
        (mock_id_2, MOCK_USER_ID, "Bài 2", "bai-2", "2026-06-12T00:01:00Z", "2026-06-12T00:01:00Z", 0, 0, False, False, False),
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get("/api/v1/lectures", headers={"Authorization": "Bearer mock_token"})
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[0]["lecture"]["id"] == mock_id_1
    assert data[0]["lecture"]["title"] == "Bài 1"
    assert data[0]["recording_count"] == 2
    assert data[0]["material_count"] == 1
    assert data[0]["has_summary"] is True
    assert data[0]["has_transcript"] is True
    assert data[0]["has_index"] is True


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_list_lectures_search_and_sort(mock_get_db_cursor, client):
    """Kiểm tra query search và sort trên danh sách bài giảng."""
    mock_cursor = MagicMock()
    mock_id = str(uuid4())
    mock_cursor.fetchall.return_value = [
        (mock_id, MOCK_USER_ID, "Gradient Descent", "gradient-descent", "2026-06-12T00:00:00Z", "2026-06-12T00:00:00Z", 1, 0, False, False, False),
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        "/api/v1/lectures?search=gradient&sort=title_asc",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 1
    assert data[0]["lecture"]["title"] == "Gradient Descent"

    mock_cursor.execute.assert_called_once()
    sql = mock_cursor.execute.call_args[0][0]
    assert "ILIKE" in sql
    assert "ORDER BY l.title ASC" in sql


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_get_lecture_detail(mock_get_db_cursor, client):
    """Kiểm tra hub API chi tiết bài giảng trả counts và flags."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_cursor.fetchone.return_value = (
        mock_lecture_id,
        MOCK_USER_ID,
        "Gradient Descent",
        "gradient-descent",
        "2026-06-12T00:00:00Z",
        "2026-06-12T00:00:00Z",
        2,
        1,
        True,
        False,
        False,
    )
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        f"/api/v1/lectures/{mock_lecture_id}",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["lecture"]["id"] == mock_lecture_id
    assert data["recording_count"] == 2
    assert data["material_count"] == 1
    assert data["has_summary"] is True
    assert data["has_transcript"] is False
    assert data["has_index"] is False
    assert "recordings" not in data


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_add_recording_success(mock_get_db_cursor, client):
    """Kiểm tra API thêm file ghi âm thành công."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_rec_id = str(uuid4())
    
    # Giả lập: 1) resolve lecture id, 2) Thêm recording
    mock_cursor.fetchone.side_effect = [
        (mock_lecture_id,),
        (
            mock_rec_id,
            mock_lecture_id,
            "lectures/user/lec/file.mp3",
            "file.mp3",
            1,
            "uploaded",
            0,
            0,
            None,
            None,
            None,
            "2026-06-12T00:00:00Z",
            "2026-06-12T00:00:00Z"
        )
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.post(
        f"/api/v1/lectures/{mock_lecture_id}/recordings",
        json={
            "storage_path": "lectures/user/lec/file.mp3",
            "file_name": "file.mp3",
            "sort_order": 1
        },
        headers={"Authorization": "Bearer mock_token"}
    )
    assert response.status_code == 201
    data = response.json()
    assert data["id"] == mock_rec_id
    assert data["status"] == "uploaded"
    assert data["file_name"] == "file.mp3"


@pytest.mark.asyncio
async def test_add_recording_unsupported_media_type(client):
    """Kiểm tra API thêm file ghi âm bị từ chối do định dạng không hợp lệ (415)."""
    mock_lecture_id = str(uuid4())
    
    # Gửi định dạng .mp4 không được chấp nhận trong MVP
    response = await client.post(
        f"/api/v1/lectures/{mock_lecture_id}/recordings",
        json={
            "storage_path": "lectures/user/lec/video.mp4",
            "file_name": "video.mp4",
            "sort_order": 1
        },
        headers={"Authorization": "Bearer mock_token"}
    )
    assert response.status_code == 415
    data = response.json()
    assert "chấp nhận các tệp âm thanh" in data["detail"]


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_get_lecture_transcript(mock_get_db_cursor, client):
    """Kiểm tra API lấy toàn bộ nội dung transcript."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_seg_id = str(uuid4())
    mock_rec_id = str(uuid4())
    
    # Giả lập resolve lecture id (dependency) — transcript query dùng fetchall
    mock_cursor.fetchone.return_value = (mock_lecture_id,)
    mock_cursor.fetchall.return_value = [
        (mock_seg_id, mock_rec_id, 0, 0.0, 4.5, "Chào mừng các bạn", "2026-06-12T00:00:00Z")
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        f"/api/v1/lectures/{mock_lecture_id}/transcript",
        headers={"Authorization": "Bearer mock_token"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["lecture_id"] == mock_lecture_id
    assert len(data["segments"]) == 1
    assert data["segments"][0]["text"] == "Chào mừng các bạn"


@pytest.mark.asyncio
@patch("src.api.routes.get_db_cursor")
async def test_get_lecture_transcript_by_recording(mock_get_db_cursor, client):
    """Kiểm tra API lọc transcript theo recording_id."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_seg_id = str(uuid4())
    mock_rec_id = str(uuid4())

    mock_cursor.fetchone.return_value = (mock_lecture_id,)
    mock_cursor.fetchall.return_value = [
        (mock_seg_id, mock_rec_id, 0, 0.0, 4.5, "Phần 1", "2026-06-12T00:00:00Z")
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.get(
        f"/api/v1/lectures/{mock_lecture_id}/transcript?recording_id={mock_rec_id}",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data["segments"]) == 1
    assert data["segments"][0]["recording_id"] == mock_rec_id


class MockResponse:
    def __init__(self, json_data, status_code):
        self.json_data = json_data
        self.status_code = status_code
        self.text = str(json_data)

    def json(self):
        return self.json_data


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_register_success(mock_client_class, client):
    """Kiểm tra API đăng ký thành công."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {"id": "user-uuid", "email": "test@example.com"},
        200
    ))
    
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": "test@example.com", "password": "securepassword"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["email"] == "test@example.com"
    assert data["id"] == "user-uuid"


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_register_error(mock_client_class, client):
    """Kiểm tra API đăng ký thất bại."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {"msg": "Email already registered"},
        400
    ))
    
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": "test@example.com", "password": "securepassword"}
    )
    assert response.status_code == 400
    data = response.json()
    assert "already registered" in data["detail"]


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_login_success(mock_client_class, client):
    """Kiểm tra API đăng nhập thành công."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {
            "access_token": "mock_jwt_token",
            "token_type": "bearer",
            "expires_in": 3600,
            "refresh_token": "mock_refresh_token",
            "user": {"id": "user-uuid", "email": "test@example.com"}
        },
        200
    ))
    
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "test@example.com", "password": "securepassword"}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["access_token"] == "mock_jwt_token"
    assert data["user"]["email"] == "test@example.com"


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_login_invalid_credentials(mock_client_class, client):
    """Kiểm tra API đăng nhập thất bại do thông tin sai."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {"error_description": "Invalid login credentials"},
        400
    ))
    
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": "test@example.com", "password": "wrongpassword"}
    )
    assert response.status_code == 400
    data = response.json()
    assert "Invalid login credentials" in data["detail"]


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_refresh_success(mock_client_class, client):
    """Kiểm tra API refresh token thành công."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {
            "access_token": "new_jwt_token",
            "token_type": "bearer",
            "expires_in": 3600,
            "refresh_token": "new_refresh_token",
            "user": {"id": "user-uuid", "email": "test@example.com"},
        },
        200,
    ))

    response = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": "old_refresh_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["access_token"] == "new_jwt_token"
    assert data["refresh_token"] == "new_refresh_token"


@pytest.mark.asyncio
@patch("src.api.routes.httpx.AsyncClient")
async def test_auth_refresh_invalid_token(mock_client_class, client):
    """Kiểm tra API refresh token thất bại khi refresh_token hết hạn."""
    mock_instance = MagicMock()
    mock_client_class.return_value.__aenter__.return_value = mock_instance
    mock_instance.post = AsyncMock(return_value=MockResponse(
        {"error_description": "Invalid Refresh Token: Refresh Token Not Found"},
        400,
    ))

    response = await client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": "expired_refresh_token"},
    )
    assert response.status_code == 400
    data = response.json()
    assert "Invalid Refresh Token" in data["detail"]


@pytest.mark.asyncio
@patch("src.api.routes.delete_storage_object", new_callable=AsyncMock)
@patch("src.api.routes.get_db_cursor")
async def test_delete_lecture(mock_get_db_cursor, mock_delete_storage, client):
    """Kiểm tra API xóa bài giảng."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_cursor.fetchall.side_effect = [
        [("lectures/user/lec/rec.mp3",)],
        [],
    ]
    mock_cursor.fetchone.side_effect = [
        (mock_lecture_id,),
        (mock_lecture_id,),
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.delete(
        f"/api/v1/lectures/{mock_lecture_id}",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 204
    mock_delete_storage.assert_called_once_with("lectures/user/lec/rec.mp3")


@pytest.mark.asyncio
@patch("src.api.routes.reindex_lecture_transcript_after_recording_removed")
@patch("src.api.routes.delete_transcript_chunks_for_recording")
@patch("src.api.routes.delete_storage_object", new_callable=AsyncMock)
@patch("src.api.routes.get_db_cursor")
async def test_delete_recording(
    mock_get_db_cursor, mock_delete_storage, mock_delete_chunks, mock_reindex, client
):
    """Kiểm tra API xóa bản ghi âm — gồm chunks transcript và re-index."""
    mock_cursor = MagicMock()
    mock_rec_id = str(uuid4())
    mock_lecture_id = str(uuid4())
    mock_cursor.fetchone.return_value = (mock_lecture_id, "lectures/user/lec/file.mp3")
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.delete(
        f"/api/v1/recordings/{mock_rec_id}",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 204
    mock_delete_chunks.assert_called_once_with(mock_rec_id)
    mock_delete_storage.assert_called_once()
    mock_reindex.assert_called_once()


@pytest.mark.asyncio
@patch("src.api.routes.reindex_lecture_transcript")
@patch("src.api.routes.has_active_index_job", return_value=False)
@patch("src.api.routes.lecture_has_stt_in_progress", return_value=False)
@patch("src.api.routes.get_db_cursor")
async def test_reorder_recordings(
    mock_get_db_cursor, mock_stt_busy, mock_index_busy, mock_reindex, client
):
    """Kiểm tra API sắp xếp lại bản ghi âm và queue re-index."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_rec_1 = str(uuid4())
    mock_rec_2 = str(uuid4())

    mock_cursor.fetchone.side_effect = [(mock_lecture_id,)]
    mock_cursor.fetchall.side_effect = [
        [(mock_rec_1,), (mock_rec_2,)],
        [
            (
                mock_rec_2, mock_lecture_id, "path2.mp3", "b.mp3", 0,
                "uploaded", 0, 0, None, None, None,
                "2026-06-12T00:00:00Z", "2026-06-12T00:00:00Z",
            ),
            (
                mock_rec_1, mock_lecture_id, "path1.mp3", "a.mp3", 1,
                "uploaded", 0, 0, None, None, None,
                "2026-06-12T00:01:00Z", "2026-06-12T00:01:00Z",
            ),
        ],
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.patch(
        f"/api/v1/lectures/{mock_lecture_id}/recordings/reorder",
        json={
            "items": [
                {"recording_id": mock_rec_2, "sort_order": 0},
                {"recording_id": mock_rec_1, "sort_order": 1},
            ]
        },
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert data[0]["sort_order"] == 0
    assert data[1]["sort_order"] == 1
    mock_reindex.assert_called_once()


@pytest.mark.asyncio
@patch("src.api.routes.has_active_index_job", return_value=False)
@patch("src.api.routes.lecture_has_stt_in_progress", return_value=True)
@patch("src.api.routes.get_db_cursor")
async def test_reorder_recordings_blocked_during_stt(
    mock_get_db_cursor, mock_stt_busy, mock_index_busy, client
):
    mock_lecture_id = str(uuid4())
    mock_get_db_cursor.return_value.__enter__.return_value = MagicMock()

    response = await client.patch(
        f"/api/v1/lectures/{mock_lecture_id}/recordings/reorder",
        json={"items": [{"recording_id": str(uuid4()), "sort_order": 0}]},
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 409


@pytest.mark.asyncio
async def test_upload_material_pdf_unsupported(client):
    """Kiểm tra upload tài liệu từ chối file không phải PDF."""
    mock_lecture_id = str(uuid4())
    response = await client.post(
        f"/api/v1/lectures/{mock_lecture_id}/materials/upload",
        files={"file": ("notes.docx", b"fake", "application/vnd.openxmlformats-officedocument.wordprocessingml.document")},
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 415
    assert "PDF" in response.json()["detail"]


@pytest.mark.asyncio
@patch("src.api.routes.upload_storage_object", new_callable=AsyncMock)
@patch("src.api.routes.get_db_cursor")
async def test_upload_material_pdf_success(mock_get_db_cursor, mock_upload_storage, client):
    """Kiểm tra upload PDF tài liệu thành công."""
    mock_cursor = MagicMock()
    mock_lecture_id = str(uuid4())
    mock_material_id = str(uuid4())

    mock_cursor.fetchone.side_effect = [
        (mock_lecture_id,),
        (
            mock_material_id,
            mock_lecture_id,
            "pdf",
            None,
            f"lectures/{MOCK_USER_ID}/{mock_lecture_id}/materials/{mock_material_id}.pdf",
            {"file_name": "slides.pdf"},
            "2026-06-12T00:00:00Z",
        ),
    ]
    mock_get_db_cursor.return_value.__enter__.return_value = mock_cursor

    response = await client.post(
        f"/api/v1/lectures/{mock_lecture_id}/materials/upload",
        files={"file": ("slides.pdf", b"%PDF-1.4 fake", "application/pdf")},
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["type"] == "pdf"
    assert data["metadata"]["file_name"] == "slides.pdf"
    mock_upload_storage.assert_called_once()


@pytest.mark.asyncio
@patch("src.api.routes.generate_lecture_quiz")
@patch("src.api.routes.count_lecture_quizzes", return_value=0)
@patch("src.api.routes.raise_if_not_rag_ready")
async def test_generate_quiz_accepts_material_only_index(
    mock_raise_ready,
    mock_count_quizzes,
    mock_generate_quiz,
    client,
):
    from src.api.routes import get_resolved_lecture_id
    from src.services.rag_readiness_service import RagReadiness

    mock_raise_ready.return_value = RagReadiness(
        status="ready",
        message="ok",
        user_action=None,
        has_transcript_segments=False,
        has_pdf_materials=True,
        has_transcript_chunks=False,
        has_material_chunks=True,
    )

    app.dependency_overrides[get_resolved_lecture_id] = lambda: "lecture-id"
    response = await client.post(
        "/api/v1/lectures/lecture-id/quizzes",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "generating"
    mock_raise_ready.assert_called_once_with("lecture-id", mode="hybrid")


@pytest.mark.asyncio
@patch("src.api.routes.raise_if_not_rag_ready")
async def test_generate_quiz_rejects_when_no_indexed_chunks(
    mock_raise_ready,
    client,
):
    from fastapi import HTTPException
    from src.api.routes import get_resolved_lecture_id

    mock_raise_ready.side_effect = HTTPException(
        status_code=400,
        detail={"status": "not_indexed", "message": "Chưa index nội dung"},
    )

    app.dependency_overrides[get_resolved_lecture_id] = lambda: "lecture-id"
    response = await client.post(
        "/api/v1/lectures/lecture-id/quizzes",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 400
    assert response.json()["detail"]["status"] == "not_indexed"


@pytest.mark.asyncio
@patch("src.api.routes.count_lecture_quizzes", return_value=5)
@patch("src.api.routes.raise_if_not_rag_ready")
async def test_generate_quiz_rejects_when_quiz_limit_reached(
    mock_raise_ready,
    mock_count_quizzes,
    client,
):
    from src.api.routes import get_resolved_lecture_id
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

    app.dependency_overrides[get_resolved_lecture_id] = lambda: "lecture-id"
    response = await client.post(
        "/api/v1/lectures/lecture-id/quizzes",
        headers={"Authorization": "Bearer mock_token"},
    )
    assert response.status_code == 400
    assert "5" in response.json()["detail"]

