from enum import Enum
from typing import List, Optional
from uuid import UUID
import json
import os
import shutil
import tempfile
import uuid
from fastapi import APIRouter, Depends, HTTPException, status, BackgroundTasks, File, UploadFile, Request, Form, Query
from fastapi.responses import Response
import httpx
import logging
logger = logging.getLogger(__name__)

from src.api.auth import get_current_user, get_current_user_id
from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.profile_service import create_profile, get_or_create_profile, update_profile
from src.services.summary_service import SummaryService
from src.services.stt import transcribe_recording
from src.services.stt_service import transcribe_audio_file
from src.services.summary_service import summarize_transcript
from src.services.pipeline_service import ContentPipelineService, persist_pipeline_result
from src.services.lecture_pipeline import (
    generate_lecture_outputs,
    generate_lecture_quiz,
    generate_notes_pipeline,
    generate_mindmap_pipeline,
    _fetch_lecture_transcript,
)
from src.services.slug import slugify_title, ensure_unique_slug
from src.services.lecture_lookup import resolve_lecture_id, lecture_row_to_response
from src.services.storage_service import delete_storage_object, upload_storage_object
from src.services.material_index_service import index_material, process_lecture_index_job
from src.services.material_retrieval_service import retrieve_material_chunks
from src.services.transcript_retrieval_service import retrieve_transcript_chunks
from src.services.transcript_index_service import (
    delete_transcript_chunks_for_recording,
    has_active_index_job,
    lecture_has_stt_in_progress,
    reindex_lecture_transcript,
    reindex_lecture_transcript_after_recording_removed,
)
from src.services.rag_readiness_service import (
    get_lecture_rag_readiness,
    raise_if_not_rag_ready,
)
from src.agents.graph import agent
from src.services.quiz_service import MAX_QUIZZES_PER_LECTURE, count_lecture_quizzes

from src.utils.audio_validator import validate_audio_file
from src.models.schemas import (
    ChatCitationResponse,
    ChatRequest,
    ChatMessageResponse,
    ChatResponse,
    LectureCreate,
    LectureResponse,
    RecordingCreate,
    RecordingResponse,
    LectureDetailResponse,
    LectureListItemResponse,
    RecordingReorderRequest,
    MaterialLinkCreate,
    MaterialResponse,
    MaterialSearchRequest,
    MaterialSearchResponse,
    TranscriptSearchRequest,
    TranscriptSearchResponse,
    TranscriptRetrievedChunkResponse,
    RagReadinessResponse,
    RetrievedChunkResponse,
    TranscribeRequest,
    TranscriptSegmentResponse,
    FullTranscriptResponse,
    QuizResponse,
    UserRegisterRequest,
    UserLoginRequest,
    UserRefreshRequest,
    ProfileResponse,
    ProfileUpdateRequest,
    SummaryRequest,
    STTResponse,
    SummaryResponse,
)

router = APIRouter()
pipeline_service = ContentPipelineService()

class LectureSortOption(str, Enum):
    created_at_desc = "created_at_desc"
    created_at_asc = "created_at_asc"
    title_asc = "title_asc"
    title_desc = "title_desc"
    updated_at_desc = "updated_at_desc"
    updated_at_asc = "updated_at_asc"


LECTURE_SORT_SQL = {
    LectureSortOption.created_at_desc: "l.created_at DESC",
    LectureSortOption.created_at_asc: "l.created_at ASC",
    LectureSortOption.title_asc: "l.title ASC",
    LectureSortOption.title_desc: "l.title DESC",
    LectureSortOption.updated_at_desc: "l.updated_at DESC",
    LectureSortOption.updated_at_asc: "l.updated_at ASC",
}


def _lecture_output_status_sql(lecture_id_expr: str) -> str:
    return f"""
        EXISTS(SELECT 1 FROM public.lecture_summaries WHERE lecture_id = {lecture_id_expr}) AS has_summary,
        EXISTS(
            SELECT 1 FROM public.transcript_segments ts
            INNER JOIN public.recordings r ON r.id = ts.recording_id
            WHERE r.lecture_id = {lecture_id_expr}
        ) AS has_transcript,
        EXISTS(
            SELECT 1 FROM public.lecture_chunks
            WHERE lecture_id = {lecture_id_expr} AND embedding IS NOT NULL
        ) AS has_index
    """


def _lecture_item_select_sql() -> str:
    return f"""
        l.id, l.user_id, l.title, l.slug, l.created_at, l.updated_at,
        (SELECT COUNT(*)::int FROM public.recordings WHERE lecture_id = l.id) AS recording_count,
        (SELECT COUNT(*)::int FROM public.lecture_materials WHERE lecture_id = l.id) AS material_count,
        {_lecture_output_status_sql("l.id")}
    """


def _row_to_lecture_item(row) -> LectureListItemResponse:
    return LectureListItemResponse(
        lecture=lecture_row_to_response(row),
        recording_count=row[6],
        material_count=row[7],
        has_summary=row[8],
        has_transcript=row[9],
        has_index=row[10],
    )


def _recording_row_to_response(row) -> RecordingResponse:
    return RecordingResponse(
        id=row[0],
        lecture_id=row[1],
        storage_path=row[2],
        file_name=row[3],
        sort_order=row[4],
        status=row[5],
        tokens_input=row[6],
        tokens_output=row[7],
        stt_provider=row[8],
        duration_sec=row[9],
        error_message=row[10],
        created_at=row[11],
        updated_at=row[12],
    )


def _material_row_to_response(row) -> MaterialResponse:
    return MaterialResponse(
        id=row[0],
        lecture_id=row[1],
        type=row[2],
        url=row[3],
        storage_path=row[4],
        metadata=row[5],
        created_at=row[6],
    )


def _fetch_recordings_for_lecture(cur, lecture_id: str) -> List[RecordingResponse]:
    cur.execute(
        """
        SELECT id, lecture_id, storage_path, file_name, sort_order, status,
               tokens_input, tokens_output, stt_provider, duration_sec, error_message,
               created_at, updated_at
        FROM public.recordings
        WHERE lecture_id = %s
        ORDER BY sort_order ASC, created_at ASC;
        """,
        (lecture_id,),
    )
    return [_recording_row_to_response(r) for r in cur.fetchall()]


def get_resolved_lecture_id(
    id: str,
    user_id: str = Depends(get_current_user_id),
) -> str:
    """Path `{id}` chấp nhận uuid hoặc slug."""
    with get_db_cursor() as cur:
        lecture_id = resolve_lecture_id(cur, id, user_id)
        if not lecture_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")
        return lecture_id


# --- General Routes (Bao gồm từ trước) ---

@router.get("/status")
async def agent_status():
    """Kiểm tra trạng thái agent."""
    return {"status": "ready", "agent": "LangGraph Agent v1.0"}


@router.post("/chat", response_model=ChatResponse)
async def chat(request: ChatRequest) -> ChatResponse:
    """Chat với AI agent (demo không phân theo bài giảng)."""
    try:
        result = await agent.ainvoke({"query": request.message})
        return ChatResponse(
            response=result.get("response", ""),
            analysis="",
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/auth/register")
async def auth_register(payload: UserRegisterRequest):
    """Đăng ký tài khoản mới qua Supabase Auth."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing in backend settings",
        )
    
    headers = {
        "apikey": settings.supabase_service_key,
        "Content-Type": "application/json",
    }
    
    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                f"{settings.supabase_url}/auth/v1/signup",
                headers=headers,
                json={"email": payload.email, "password": payload.password},
            )
            if response.status_code != 200:
                try:
                    error_data = response.json()
                    error_detail = error_data.get("msg") or error_data.get("error_description") or "Registration failed"
                except Exception:
                    error_detail = response.text or "Registration failed"
                raise HTTPException(
                    status_code=response.status_code,
                    detail=error_detail,
                )
            data = response.json()
            user = data.get("user") or data
            user_id = user.get("id")
            email = user.get("email") or payload.email
            if user_id:
                with get_db_cursor() as cur:
                    create_profile(cur, str(user_id), email)
            return data
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Authentication service unavailable: {exc}",
            )


@router.post("/auth/login")
async def auth_login(payload: UserLoginRequest):
    """Đăng nhập nhận JWT token từ Supabase Auth."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing in backend settings",
        )
    
    headers = {
        "apikey": settings.supabase_service_key,
        "Content-Type": "application/json",
    }
    
    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                f"{settings.supabase_url}/auth/v1/token?grant_type=password",
                headers=headers,
                json={"email": payload.email, "password": payload.password},
            )
            if response.status_code != 200:
                try:
                    error_data = response.json()
                    error_detail = error_data.get("error_description") or error_data.get("msg") or "Login failed"
                except Exception:
                    error_detail = response.text or "Login failed"
                raise HTTPException(
                    status_code=response.status_code,
                    detail=error_detail,
                )
            return response.json()
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Authentication service unavailable: {exc}",
            )


@router.post("/auth/refresh")
async def auth_refresh(payload: UserRefreshRequest):
    """Đổi refresh_token lấy access_token mới từ Supabase Auth."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing in backend settings",
        )

    headers = {
        "apikey": settings.supabase_service_key,
        "Content-Type": "application/json",
    }

    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(
                f"{settings.supabase_url}/auth/v1/token?grant_type=refresh_token",
                headers=headers,
                json={"refresh_token": payload.refresh_token},
            )
            if response.status_code != 200:
                try:
                    error_data = response.json()
                    error_detail = (
                        error_data.get("error_description")
                        or error_data.get("msg")
                        or "Refresh token invalid or expired"
                    )
                except Exception:
                    error_detail = response.text or "Refresh token invalid or expired"
                raise HTTPException(
                    status_code=response.status_code,
                    detail=error_detail,
                )
            return response.json()
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Authentication service unavailable: {exc}",
            )


@router.get("/me/profile", response_model=ProfileResponse)
def get_my_profile(current_user: dict = Depends(get_current_user)):
    """Lấy profile của user hiện tại; tự tạo nếu chưa có."""
    with get_db_cursor() as cur:
        return get_or_create_profile(cur, current_user["id"], current_user["email"])


@router.patch("/me/profile", response_model=ProfileResponse)
def patch_my_profile(
    payload: ProfileUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    """Cập nhật display_name và/hoặc plan (display-only MVP)."""
    with get_db_cursor() as cur:
        return update_profile(cur, current_user["id"], payload, current_user["email"])


# --- Lectures Endpoints (US-01 & US-02) ---

@router.post("/lectures", response_model=LectureResponse, status_code=status.HTTP_201_CREATED)
def create_lecture(payload: LectureCreate, user_id: str = Depends(get_current_user_id)):
    """Tạo mới một bài giảng (chỉ cần gửi title). Slug tự sinh từ title."""
    base_slug = slugify_title(payload.title)
    with get_db_cursor() as cur:
        slug = ensure_unique_slug(cur, user_id, base_slug)
        cur.execute(
            """
            INSERT INTO public.lectures (title, slug, user_id)
            VALUES (%s, %s, %s)
            RETURNING id, user_id, title, slug, created_at, updated_at;
            """,
            (payload.title, slug, user_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="Lỗi khi tạo bài giảng")

        return lecture_row_to_response(row)


@router.get("/lectures", response_model=List[LectureListItemResponse])
def list_lectures(
    search: Optional[str] = Query(None, min_length=1, max_length=255, description="Tìm theo title hoặc slug"),
    sort: LectureSortOption = Query(LectureSortOption.created_at_desc, description="Sắp xếp danh sách"),
    user_id: str = Depends(get_current_user_id),
):
    """Liệt kê bài giảng của user — kèm số lượng recordings/materials và trạng thái summary/transcript."""
    search_term = search.strip() if search else None
    search_pattern = f"%{search_term}%" if search_term else None
    order_clause = LECTURE_SORT_SQL[sort]

    with get_db_cursor() as cur:
        cur.execute(
            f"""
            SELECT
                {_lecture_item_select_sql()}
            FROM public.lectures l
            WHERE l.user_id = %s
              AND (%s IS NULL OR l.title ILIKE %s OR l.slug ILIKE %s)
            ORDER BY {order_clause};
            """,
            (user_id, search_pattern, search_pattern, search_pattern),
        )
        rows = cur.fetchall()

    return [_row_to_lecture_item(row) for row in rows]


@router.get("/lectures/{id}", response_model=LectureDetailResponse)
def get_lecture_detail(id: str, user_id: str = Depends(get_current_user_id)):
    """Hub API bài giảng: metadata, số lượng recordings/materials và trạng thái summary/transcript."""
    with get_db_cursor() as cur:
        cur.execute(
            f"""
            SELECT
                {_lecture_item_select_sql()}
            FROM public.lectures l
            WHERE l.user_id = %s AND (l.slug = %s OR l.id::text = %s)
            LIMIT 1;
            """,
            (user_id, id, id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")

        return _row_to_lecture_item(row)


@router.delete("/lectures/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_lecture(
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Xóa bài giảng và toàn bộ dữ liệu liên quan (cascade DB + xóa file trên Storage)."""
    storage_paths: List[str] = []
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT storage_path FROM public.recordings
            WHERE lecture_id = %s AND storage_path IS NOT NULL;
            """,
            (lecture_id,),
        )
        storage_paths.extend(r[0] for r in cur.fetchall())

        cur.execute(
            """
            SELECT storage_path FROM public.lecture_materials
            WHERE lecture_id = %s AND storage_path IS NOT NULL;
            """,
            (lecture_id,),
        )
        storage_paths.extend(r[0] for r in cur.fetchall())

        cur.execute(
            "DELETE FROM public.lectures WHERE id = %s AND user_id = %s RETURNING id;",
            (lecture_id, user_id),
        )
        if not cur.fetchone():
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")

    for path in storage_paths:
        await delete_storage_object(path)

    return Response(status_code=status.HTTP_204_NO_CONTENT)


# --- Recordings Endpoints (US-02) ---

@router.post("/lectures/{id}/recordings", response_model=RecordingResponse, status_code=status.HTTP_201_CREATED)
def add_recording_metadata(
    id: str,
    payload: RecordingCreate,
    user_id: str = Depends(get_current_user_id),
):
    """Lưu metadata của bản ghi âm sau khi frontend đã upload lên Supabase Storage thành công."""
    file_name = payload.file_name or ""
    storage_path = payload.storage_path or ""

    ext = ""
    if file_name:
        ext = file_name.split(".")[-1].lower()
    elif storage_path:
        ext = storage_path.split(".")[-1].lower()

    if ext not in ["mp3", "wav", "m4a"]:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Định dạng tệp không được hỗ trợ. Chỉ chấp nhận các tệp âm thanh .mp3, .wav, .m4a.",
        )

    with get_db_cursor() as cur:
        lecture_id = resolve_lecture_id(cur, id, user_id)
        if not lecture_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")
        cur.execute(
            """
            INSERT INTO public.recordings (lecture_id, storage_path, file_name, sort_order, status, duration_sec)
            VALUES (%s, %s, %s, %s, 'uploaded', %s)
            RETURNING id, lecture_id, storage_path, file_name, sort_order, status,
                      tokens_input, tokens_output, stt_provider, duration_sec, error_message,
                      created_at, updated_at;
            """,
            (lecture_id, payload.storage_path, payload.file_name, payload.sort_order, payload.duration_sec),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="Không thể tạo metadata bản ghi âm")

        return RecordingResponse(
            id=row[0],
            lecture_id=row[1],
            storage_path=row[2],
            file_name=row[3],
            sort_order=row[4],
            status=row[5],
            tokens_input=row[6],
            tokens_output=row[7],
            stt_provider=row[8],
            duration_sec=row[9],
            error_message=row[10],
            created_at=row[11],
            updated_at=row[12],
        )


@router.post("/lectures/{id}/upload", response_model=RecordingResponse, status_code=status.HTTP_201_CREATED)
async def upload_recording(
    file: UploadFile = File(...),
    sort_order: int = 0,
    duration_sec: Optional[int] = Form(None),
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Tải lên file ghi âm trực tiếp qua backend, tải lên Supabase Storage và lưu metadata."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing in backend settings",
        )

    # Validate định dạng tệp (chỉ nhận .mp3, .wav, .m4a)
    file_name = file.filename or ""
    ext = file_name.split(".")[-1].lower() if "." in file_name else ""
    if ext not in ["mp3", "wav", "m4a"]:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Định dạng tệp không được hỗ trợ. Chỉ chấp nhận các tệp âm thanh .mp3, .wav, .m4a."
        )

    recording_id = uuid.uuid4()
    storage_path = f"lectures/{user_id}/{lecture_id}/{str(recording_id)}.{ext}"

    # Đọc nội dung file
    file_content = await file.read()

    # Upload lên Supabase Storage qua REST API
    headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
        "Content-Type": file.content_type or "audio/mpeg",
    }

    url = f"{settings.supabase_url}/storage/v1/object/lectures/{storage_path}"
    
    async with httpx.AsyncClient() as client:
        try:
            response = await client.post(url, headers=headers, content=file_content)
            if response.status_code != 200:
                try:
                    err_json = response.json()
                    err_msg = err_json.get("error") or err_json.get("message") or "Upload to Supabase Storage failed"
                except Exception:
                    err_msg = response.text or "Upload failed"
                raise HTTPException(
                    status_code=response.status_code,
                    detail=f"Storage error: {err_msg}"
                )
        except httpx.RequestError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Storage service unavailable: {exc}",
            )

    # Lưu metadata vào database
    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.recordings (id, lecture_id, storage_path, file_name, sort_order, status, duration_sec)
            VALUES (%s, %s, %s, %s, %s, 'uploaded', %s)
            RETURNING id, lecture_id, storage_path, file_name, sort_order, status,
                      tokens_input, tokens_output, stt_provider, duration_sec, error_message,
                      created_at, updated_at;
            """,
            (str(recording_id), lecture_id, storage_path, file_name, sort_order, duration_sec),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="Không thể tạo metadata bản ghi âm")
            
        return RecordingResponse(
            id=row[0],
            lecture_id=row[1],
            storage_path=row[2],
            file_name=row[3],
            sort_order=row[4],
            status=row[5],
            tokens_input=row[6],
            tokens_output=row[7],
            stt_provider=row[8],
            duration_sec=row[9],
            error_message=row[10],
            created_at=row[11],
            updated_at=row[12]
        )


@router.get("/lectures/{id}/recordings", response_model=List[RecordingResponse])
def list_recordings(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy danh sách bản ghi âm của bài giảng."""
    with get_db_cursor() as cur:
        return _fetch_recordings_for_lecture(cur, lecture_id)


@router.patch("/lectures/{id}/recordings/reorder", response_model=List[RecordingResponse])
def reorder_recordings(
    payload: RecordingReorderRequest,
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Cập nhật thứ tự bản ghi âm; re-index transcript chunks (không chạy lại STT)."""
    if lecture_has_stt_in_progress(lecture_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Không thể sắp xếp lại khi đang chuyển văn bản. Vui lòng đợi STT hoàn tất.",
        )
    if has_active_index_job(lecture_id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Không thể sắp xếp lại khi đang lập chỉ mục RAG. Vui lòng thử lại sau.",
        )

    recording_ids = [str(item.recording_id) for item in payload.items]

    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id FROM public.recordings
            WHERE lecture_id = %s AND id = ANY(%s::uuid[]);
            """,
            (lecture_id, recording_ids),
        )
        found_ids = {str(r[0]) for r in cur.fetchall()}
        missing = set(recording_ids) - found_ids
        if missing:
            raise HTTPException(
                status_code=404,
                detail=f"Không tìm thấy bản ghi âm: {', '.join(sorted(missing))}",
            )

        for item in payload.items:
            cur.execute(
                """
                UPDATE public.recordings
                SET sort_order = %s, updated_at = now()
                WHERE id = %s AND lecture_id = %s;
                """,
                (item.sort_order, str(item.recording_id), lecture_id),
            )

        result = _fetch_recordings_for_lecture(cur, lecture_id)

    background_tasks.add_task(reindex_lecture_transcript, lecture_id, user_id)
    return result


@router.delete("/recordings/{id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_recording(
    id: str,
    background_tasks: BackgroundTasks,
    user_id: str = Depends(get_current_user_id),
):
    """Xóa một bản ghi âm (DB + transcript chunks + file Storage); re-index transcript còn lại."""
    storage_path: Optional[str] = None
    lecture_id: Optional[str] = None
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT r.lecture_id, r.storage_path
            FROM public.recordings r
            JOIN public.lectures l ON r.lecture_id = l.id
            WHERE r.id = %s AND l.user_id = %s;
            """,
            (id, user_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi âm")

        lecture_id = str(row[0])
        storage_path = row[1]

        delete_transcript_chunks_for_recording(id)
        cur.execute("DELETE FROM public.recordings WHERE id = %s;", (id,))

    if storage_path:
        await delete_storage_object(storage_path)

    if lecture_id:
        background_tasks.add_task(
            reindex_lecture_transcript_after_recording_removed,
            lecture_id,
            user_id,
        )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/lectures/{id}/recordings/{recording_id}/stream")
async def stream_recording(
    id: str,
    recording_id: str,
    request: Request,
    token: Optional[str] = None
):
    logger.info(f"[STREAM] Yêu cầu stream mới cho recording: {recording_id}")
    """Tải và stream file ghi âm trực tiếp từ Supabase Storage, hỗ trợ xác thực qua token query parameter."""
    auth_header = request.headers.get("Authorization")
    actual_token = token
    if auth_header and auth_header.startswith("Bearer "):
        actual_token = auth_header.split(" ")[1]
        print("[STREAM] Lấy token từ Authorization header")
    else:
        print(f"[STREAM] Lấy token từ query parameter: {bool(actual_token)}")
        
    if not actual_token:
        print("[STREAM] Lỗi: Không tìm thấy token xác thực")
        raise HTTPException(status_code=401, detail="Không tìm thấy token xác thực")

    settings = get_settings()
    
    # Xác thực token với Supabase Auth
    auth_headers = {
        "Authorization": f"Bearer {actual_token}",
        "apikey": settings.supabase_service_key
    }
    print("[STREAM] Đang xác thực token với Supabase Auth...")
    async with httpx.AsyncClient() as client:
        try:
            auth_response = await client.get(
                f"{settings.supabase_url}/auth/v1/user",
                headers=auth_headers
            )
            if auth_response.status_code != 200:
                print(f"[STREAM] Lỗi xác thực token: Supabase trả về {auth_response.status_code} - {auth_response.text}")
                raise HTTPException(status_code=401, detail="Token không hợp lệ hoặc đã hết hạn")
            user_data = auth_response.json()
            user_id = user_data.get("id")
            print(f"[STREAM] Xác thực thành công. User ID: {user_id}")
        except Exception as e:
            print(f"[STREAM] Lỗi ngoại lệ khi xác thực token: {str(e)}")
            raise HTTPException(status_code=401, detail=f"Lỗi xác thực: {str(e)}")

    print("[STREAM] Đang truy vấn database để kiểm tra quyền sở hữu...")
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT r.storage_path
            FROM public.recordings r
            JOIN public.lectures l ON r.lecture_id = l.id
            WHERE r.id = %s AND l.user_id = %s;
            """,
            (recording_id, user_id)
        )
        row = cur.fetchone()
        if not row:
            print(f"[STREAM] Lỗi: Không tìm thấy bản ghi âm {recording_id} thuộc về user {user_id}")
            raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi âm")
        storage_path = row[0]
        print(f"[STREAM] Tìm thấy bản ghi âm. Storage path: {storage_path}")

    # 1. Thử tạo Signed URL và chuyển hướng để trình duyệt hỗ trợ Range Request (tua nhanh & hiển thị Duration)
    sign_url = f"{settings.supabase_url}/storage/v1/object/sign/lectures/{storage_path}"
    sign_headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
        "Content-Type": "application/json"
    }
    async with httpx.AsyncClient() as client:
        try:
            sign_response = await client.post(sign_url, headers=sign_headers, json={"expiresIn": 1800})
            if sign_response.status_code == 200:
                signed_path = sign_response.json().get("signedURL")
                full_redirect_url = f"{settings.supabase_url}/storage/v1{signed_path}"
                print(f"[STREAM] Chuyển hướng thành công tới signed URL: {full_redirect_url}")
                from fastapi.responses import RedirectResponse
                return RedirectResponse(url=full_redirect_url)
            else:
                print(f"[STREAM] Không thể tạo signed URL từ Supabase: status={sign_response.status_code}")
        except Exception as e:
            print(f"[STREAM] Lỗi khi tạo signed URL: {str(e)}")

    # 2. Fallback: Streaming thủ công nếu không thể tạo signed URL
    headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
    }
    url = f"{settings.supabase_url}/storage/v1/object/authenticated/lectures/{storage_path}"
    print(f"[STREAM] Fallback: Gửi request tải file trực tiếp tới Supabase: {url}")
    
    from fastapi.responses import StreamingResponse
    
    async def byte_generator():
        print("[STREAM] Bắt đầu sinh byte stream...")
        async with httpx.AsyncClient() as client:
            try:
                async with client.stream("GET", url, headers=headers) as response:
                    if response.status_code != 200:
                        print(f"[STREAM] Supabase Storage trả về lỗi: {response.status_code}")
                        raise HTTPException(status_code=response.status_code, detail="Lỗi khi tải file từ storage")
                    print("[STREAM] Đang chuyển dữ liệu byte về client...")
                    async for chunk in response.aiter_bytes():
                        yield chunk
                print("[STREAM] Đã stream xong toàn bộ file.")
            except Exception as e:
                print(f"[STREAM] Lỗi khi đang stream dữ liệu: {str(e)}")

    return StreamingResponse(byte_generator(), media_type="audio/mpeg")


# --- Materials Endpoints (US-08) ---

@router.get("/lectures/{id}/materials", response_model=List[MaterialResponse])
def list_materials(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy danh sách tài liệu học tập (link/PDF) của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, lecture_id, type, url, storage_path, metadata, created_at
            FROM public.lecture_materials
            WHERE lecture_id = %s
            ORDER BY created_at ASC;
            """,
            (lecture_id,),
        )
        return [_material_row_to_response(r) for r in cur.fetchall()]


@router.post("/lectures/{id}/materials", response_model=MaterialResponse, status_code=status.HTTP_201_CREATED)
def add_material_link(
    payload: MaterialLinkCreate,
    lecture_id: str = Depends(get_resolved_lecture_id),
):
    """Gắn link tài liệu học tập vào bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_materials (lecture_id, type, url)
            VALUES (%s, 'link', %s)
            RETURNING id, lecture_id, type, url, storage_path, metadata, created_at;
            """,
            (lecture_id, str(payload.url)),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="Không thể tạo tài liệu")
        return _material_row_to_response(row)


@router.post("/lectures/{id}/materials/upload", response_model=MaterialResponse, status_code=status.HTTP_201_CREATED)
async def upload_material_pdf(
    id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
):
    """Tải lên file PDF tài liệu học tập qua backend."""
    file_name = file.filename or ""
    ext = file_name.rsplit(".", 1)[-1].lower() if "." in file_name else ""
    if ext != "pdf":
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Định dạng tệp không được hỗ trợ. Chỉ chấp nhận file PDF (.pdf).",
        )

    file_content = await file.read()
    if not file_content:
        raise HTTPException(status_code=400, detail="File rỗng (0 bytes). Vui lòng tải lên file hợp lệ.")

    with get_db_cursor() as cur:
        lecture_id = resolve_lecture_id(cur, id, user_id)
        if not lecture_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")

    material_id = uuid.uuid4()
    storage_path = f"lectures/{user_id}/{lecture_id}/materials/{material_id}.pdf"

    try:
        await upload_storage_object(
            storage_path,
            file_content,
            file.content_type or "application/pdf",
        )
    except RuntimeError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"Storage error: {exc}")

    metadata = json.dumps({"file_name": file_name})
    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_materials (id, lecture_id, type, storage_path, metadata)
            VALUES (%s, %s, 'pdf', %s, %s::jsonb)
            RETURNING id, lecture_id, type, url, storage_path, metadata, created_at;
            """,
            (str(material_id), lecture_id, storage_path, metadata),
        )
        row = cur.fetchone()
        if not row:
            await delete_storage_object(storage_path)
            raise HTTPException(status_code=500, detail="Không thể lưu metadata tài liệu")

        background_tasks.add_task(index_material, str(material_id), lecture_id, user_id)
        return _material_row_to_response(row)


@router.post("/lectures/{id}/materials/search", response_model=MaterialSearchResponse)
def search_material_chunks(
    payload: MaterialSearchRequest,
    lecture_id: str = Depends(get_resolved_lecture_id),
):
    """Tìm kiếm semantic top-k chunks từ tài liệu PDF đã index."""
    material_id = str(payload.material_id) if payload.material_id else None
    chunks = retrieve_material_chunks(
        lecture_id,
        payload.query,
        top_k=payload.top_k,
        material_id=material_id,
    )
    return MaterialSearchResponse(
        query=payload.query,
        top_k=payload.top_k,
        chunks=[
            RetrievedChunkResponse(
                chunk_id=chunk.chunk_id,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                material_id=chunk.material_id,
                distance=chunk.distance,
                score=chunk.score,
                metadata=chunk.metadata,
            )
            for chunk in chunks
        ],
    )


@router.post("/lectures/{id}/transcript/search", response_model=TranscriptSearchResponse)
def search_transcript_chunks(
    payload: TranscriptSearchRequest,
    lecture_id: str = Depends(get_resolved_lecture_id),
):
    """Tìm kiếm semantic top-k chunks từ transcript đã index."""
    recording_id = str(payload.recording_id) if payload.recording_id else None
    chunks = retrieve_transcript_chunks(
        lecture_id,
        payload.query,
        top_k=payload.top_k,
        recording_id=recording_id,
    )
    return TranscriptSearchResponse(
        query=payload.query,
        top_k=payload.top_k,
        chunks=[
            TranscriptRetrievedChunkResponse(
                chunk_id=chunk.chunk_id,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                recording_id=chunk.recording_id,
                distance=chunk.distance,
                score=chunk.score,
                metadata=chunk.metadata,
            )
            for chunk in chunks
        ],
    )


@router.delete("/lectures/{id}/materials/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_material(
    material_id: str,
    lecture_id: str = Depends(get_resolved_lecture_id),
):
    """Xóa một tài liệu học tập (DB + file PDF trên Storage nếu có)."""
    storage_path: Optional[str] = None
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT storage_path FROM public.lecture_materials
            WHERE id = %s AND lecture_id = %s;
            """,
            (material_id, lecture_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu")

        storage_path = row[0]
        cur.execute(
            "DELETE FROM public.lecture_materials WHERE id = %s AND lecture_id = %s;",
            (material_id, lecture_id),
        )

    if storage_path:
        await delete_storage_object(storage_path)

    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/lectures/{id}/materials/{material_id}/download")
async def download_material(
    id: str,
    material_id: str,
    request: Request,
    token: Optional[str] = None,
):
    """Tải PDF tài liệu — redirect signed URL hoặc link ngoài."""
    auth_header = request.headers.get("Authorization")
    actual_token = token
    if auth_header and auth_header.startswith("Bearer "):
        actual_token = auth_header.split(" ")[1]
    if not actual_token:
        raise HTTPException(status_code=401, detail="Không tìm thấy token xác thực")

    settings = get_settings()
    auth_headers = {
        "Authorization": f"Bearer {actual_token}",
        "apikey": settings.supabase_service_key,
    }
    async with httpx.AsyncClient() as client:
        auth_response = await client.get(
            f"{settings.supabase_url}/auth/v1/user",
            headers=auth_headers,
        )
        if auth_response.status_code != 200:
            raise HTTPException(status_code=401, detail="Token không hợp lệ hoặc đã hết hạn")
        user_id = auth_response.json().get("id")

    with get_db_cursor() as cur:
        lecture_id = resolve_lecture_id(cur, id, user_id)
        if not lecture_id:
            raise HTTPException(status_code=404, detail="Không tìm thấy bài giảng")
        cur.execute(
            """
            SELECT type, url, storage_path
            FROM public.lecture_materials
            WHERE id = %s AND lecture_id = %s;
            """,
            (material_id, lecture_id),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy tài liệu")
        mat_type, url, storage_path = row[0], row[1], row[2]

    if mat_type == "link" and url:
        from fastapi.responses import RedirectResponse
        return RedirectResponse(url=str(url))

    if not storage_path:
        raise HTTPException(status_code=404, detail="Không có file để tải")

    sign_url = f"{settings.supabase_url}/storage/v1/object/sign/lectures/{storage_path}"
    sign_headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
        "Content-Type": "application/json",
    }
    async with httpx.AsyncClient() as client:
        sign_response = await client.post(sign_url, headers=sign_headers, json={"expiresIn": 1800})
        if sign_response.status_code == 200:
            signed_path = sign_response.json().get("signedURL")
            from fastapi.responses import RedirectResponse
            return RedirectResponse(url=f"{settings.supabase_url}/storage/v1{signed_path}")

    raise HTTPException(status_code=502, detail="Không thể tạo link tải file")


# --- STT Endpoints (US-03 & US-04) ---

@router.post("/lectures/{id}/transcribe")
def transcribe_lecture(
    payload: TranscribeRequest,
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Kích hoạt tiến trình chuyển âm thanh thành văn bản chạy ngầm cho tất cả hoặc một số bản ghi."""
    with get_db_cursor() as cur:
        if payload.recording_ids:
            recording_ids_str = [str(rid) for rid in payload.recording_ids]
            cur.execute(
                """
                UPDATE public.recordings r
                SET status = 'stt_queued'
                WHERE r.lecture_id = %s AND r.id = ANY(%s::uuid[]) AND r.status IN ('uploaded', 'failed')
                RETURNING r.id;
                """,
                (lecture_id, recording_ids_str),
            )
        else:
            cur.execute(
                """
                UPDATE public.recordings r
                SET status = 'stt_queued'
                WHERE r.lecture_id = %s AND r.status IN ('uploaded', 'failed')
                RETURNING r.id;
                """,
                (lecture_id,),
            )
        rows = cur.fetchall()
        queued_ids = [r[0] for r in rows]
        
    if not queued_ids:
        return {"status": "no_recordings_queued", "message": "Không có tệp âm thanh nào đủ điều kiện để chuyển đổi văn bản."}
        
    for rid in queued_ids:
        background_tasks.add_task(transcribe_recording, rid, user_id)
        
    return {"status": "stt_queued", "queued_recordings": queued_ids}


@router.post("/recordings/{id}/transcribe")
def transcribe_single_recording(
    id: UUID, 
    background_tasks: BackgroundTasks, 
    user_id: str = Depends(get_current_user_id)
):
    """Kích hoạt tiến trình chuyển âm thanh thành văn bản chạy ngầm cho một bản ghi duy nhất."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            UPDATE public.recordings r
            SET status = 'stt_queued'
            FROM public.lectures l
            WHERE r.lecture_id = l.id AND r.id = %s AND l.user_id = %s AND r.status IN ('uploaded', 'failed')
            RETURNING r.id;
            """,
            (str(id), user_id)
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bản ghi âm hợp lệ ở trạng thái sẵn sàng")
            
    background_tasks.add_task(transcribe_recording, str(id), user_id)
    return {"status": "stt_queued", "recording_id": id}


@router.get("/lectures/{id}/transcript", response_model=FullTranscriptResponse)
def get_lecture_transcript(
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
    recording_id: Optional[UUID] = Query(None, description="Lọc transcript theo bản ghi âm cụ thể"),
):
    """Lấy transcript segments — toàn bộ bài giảng hoặc một recording."""
    with get_db_cursor() as cur:
        if recording_id:
            cur.execute(
                """
                SELECT ts.id, ts.recording_id, ts.segment_index, ts.start_time, ts.end_time, ts.text, ts.created_at
                FROM public.transcript_segments ts
                JOIN public.recordings r ON ts.recording_id = r.id
                JOIN public.lectures l ON r.lecture_id = l.id
                WHERE l.id = %s AND l.user_id = %s AND r.id = %s
                ORDER BY ts.segment_index ASC;
                """,
                (lecture_id, user_id, str(recording_id)),
            )
        else:
            cur.execute(
                """
                SELECT ts.id, ts.recording_id, ts.segment_index, ts.start_time, ts.end_time, ts.text, ts.created_at
                FROM public.transcript_segments ts
                JOIN public.recordings r ON ts.recording_id = r.id
                JOIN public.lectures l ON r.lecture_id = l.id
                WHERE l.id = %s AND l.user_id = %s
                ORDER BY r.sort_order ASC, ts.segment_index ASC;
                """,
                (lecture_id, user_id),
            )
        rows = cur.fetchall()
        segments = [
            TranscriptSegmentResponse(
                id=r[0],
                recording_id=r[1],
                segment_index=r[2],
                start_time=r[3],
                end_time=r[4],
                text=r[5],
                created_at=r[6],
            )
            for r in rows
        ]

        return FullTranscriptResponse(
            lecture_id=lecture_id,
            segments=segments,
        )


# --- Outputs Generation Endpoints (US-04 & US-06) ---

@router.post("/lectures/{id}/generate")
def generate_outputs(
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Kích hoạt tiến trình sinh Summary và Structured Notes bằng LLM chạy ngầm."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1 FROM public.transcript_segments ts
                JOIN public.recordings r ON ts.recording_id = r.id
                WHERE r.lecture_id = %s
            );
            """,
            (lecture_id,),
        )
        if not cur.fetchone()[0]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Không thể tạo tóm tắt/ghi chú học tập vì chưa có dữ liệu văn bản transcript.",
            )

    background_tasks.add_task(generate_lecture_outputs, lecture_id, user_id)
    return {"status": "generating", "message": "Tiến trình sinh tóm tắt bài giảng và ghi chú cấu trúc đang chạy ngầm."}


@router.post("/lectures/{id}/generate/notes")
def generate_notes(
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Kích hoạt LLM #1 (nếu chưa có summary) + LLM #2 (notes) chạy ngầm."""
    background_tasks.add_task(generate_notes_pipeline, lecture_id, user_id)
    return {"status": "generating"}


@router.post("/lectures/{id}/generate/mindmap")
def generate_mindmap(
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    _user_id: str = Depends(get_current_user_id),
):
    """Kích hoạt LLM #3 (mindmap từ notes có sẵn) chạy ngầm."""
    background_tasks.add_task(generate_mindmap_pipeline, lecture_id)
    return {"status": "generating"}


@router.post("/lectures/{id}/process-all")
def process_lecture_all_sync(
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Pipeline đồng bộ: summary + structured notes + mindmap — lưu DB và trả kết quả."""
    settings = get_settings()
    model = settings.summary_model or settings.model_name or "gemini/gemini-3.1-flash-lite"

    try:
        transcript = _fetch_lecture_transcript(lecture_id, user_id)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    result = pipeline_service.run_full_pipeline(
        lecture_id=lecture_id,
        transcript=transcript,
        model=model,
    )

    if result.get("status") == "error":
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=result.get("message"),
        )

    persist_pipeline_result(lecture_id, result)
    return result


@router.get("/lectures/{id}/summary")
def get_lecture_summary(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy summary và key concepts mới nhất của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT summary, key_concepts
            FROM public.lecture_summaries
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy tóm tắt bài giảng")
        return {"summary": row[0], "key_concepts": row[1]}


@router.get("/lectures/{id}/notes")
def get_lecture_notes(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy structured notes mới nhất của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT structured_notes
            FROM public.lecture_notes
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy ghi chú cấu trúc")
        return {"structured_notes": row[0]}


@router.get("/lectures/{id}/concept_map")
def get_lecture_concept_map(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy concept map mới nhất của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT concept_map, COALESCE(map_version, 1) as map_version
            FROM public.lecture_concept_maps
            WHERE lecture_id = %s
            ORDER BY created_at DESC
            LIMIT 1;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Không tìm thấy bản đồ khái niệm")
        return {"concept_map": row[0], "map_version": row[1]}


@router.post("/lectures/{id}/quizzes")
def generate_quiz(
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Kích hoạt tiến trình sinh Quiz trắc nghiệm bằng LLM chạy ngầm."""
    raise_if_not_rag_ready(lecture_id, mode="hybrid")

    if count_lecture_quizzes(lecture_id) >= MAX_QUIZZES_PER_LECTURE:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Mỗi bài giảng chỉ được tạo tối đa {MAX_QUIZZES_PER_LECTURE} bộ quiz. "
                "Vui lòng làm lại các bộ quiz hiện có."
            ),
        )

    background_tasks.add_task(generate_lecture_quiz, lecture_id, user_id)
    return {"status": "generating", "message": "Tiến trình tạo câu hỏi quiz kiểm tra trắc nghiệm đang chạy ngầm."}


@router.get("/lectures/{id}/quizzes", response_model=List[QuizResponse])
def list_quizzes(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy danh sách các bài quiz trắc nghiệm đã sinh của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, lecture_id, title, questions, created_at
            FROM public.lecture_quizzes
            WHERE lecture_id = %s
            ORDER BY created_at DESC;
            """,
            (lecture_id,),
        )
        rows = cur.fetchall()
        return [
            QuizResponse(
                id=r[0],
                lecture_id=r[1],
                title=r[2],
                questions=r[3],  # psycopg2 tự động chuyển đổi định dạng jsonb thành python dict/list
                created_at=r[4]
            ) for r in rows
        ]


# --- Chat & Q&A Endpoints (US-07) ---

def _parse_stored_citations(raw) -> list[ChatCitationResponse]:
    if not raw:
        return []
    if isinstance(raw, str):
        try:
            raw = json.loads(raw)
        except json.JSONDecodeError:
            return []
    if not isinstance(raw, list):
        return []
    parsed: list[ChatCitationResponse] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        try:
            parsed.append(ChatCitationResponse(**item))
        except Exception:
            continue
    return parsed


def _citations_to_db(citations: list[ChatCitationResponse]) -> str | None:
    if not citations:
        return None
    return json.dumps([c.model_dump(mode="json") for c in citations])


@router.get("/lectures/{id}/chat/messages", response_model=List[ChatMessageResponse])
def list_chat_messages(lecture_id: str = Depends(get_resolved_lecture_id)):
    """Lấy lịch sử chat Q&A của bài giảng."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT id, lecture_id, role, content, created_at, citations
            FROM public.lecture_chat_messages
            WHERE lecture_id = %s
            ORDER BY created_at ASC;
            """,
            (lecture_id,),
        )
        rows = cur.fetchall()
    return [
        ChatMessageResponse(
            id=r[0],
            lecture_id=r[1],
            role=r[2],
            content=r[3],
            created_at=r[4],
            citations=_parse_stored_citations(r[5]) if r[2] == "assistant" else [],
        )
        for r in rows
    ]


@router.get("/lectures/{id}/rag-readiness", response_model=RagReadinessResponse)
def get_lecture_rag_readiness_endpoint(
    lecture_id: str = Depends(get_resolved_lecture_id),
    mode: str = Query("hybrid", pattern="^(hybrid|transcript|materials)$"),
):
    """Trạng thái RAG của bài giảng — dùng cho FE poll khi đang index."""
    readiness = get_lecture_rag_readiness(lecture_id, mode=mode)  # type: ignore[arg-type]
    return RagReadinessResponse(**readiness.to_dict())


@router.post("/lectures/{id}/chat", response_model=ChatResponse)
async def chat_lecture(
    request: ChatRequest,
    lecture_id: str = Depends(get_resolved_lecture_id),
):
    """Hỏi đáp với AI Agent dựa trên RAG retrieval (transcript + materials)."""
    raise_if_not_rag_ready(lecture_id, mode=request.mode)

    try:
        chat_history: list[dict] = []
        with get_db_cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.lecture_chat_messages (lecture_id, role, content, tokens_input, tokens_output)
                VALUES (%s, 'user', %s, 0, 0);
                """,
                (lecture_id, request.message),
            )
            cur.execute(
                """
                SELECT role, content
                FROM public.lecture_chat_messages
                WHERE lecture_id = %s
                ORDER BY created_at DESC
                LIMIT 10;
                """,
                (lecture_id,),
            )
            rows = cur.fetchall()
            chat_history = [{"role": r[0], "content": r[1]} for r in reversed(rows)]

        result = await agent.ainvoke({
            "lecture_id": lecture_id,
            "query": request.message,
            "mode": request.mode,
            "chat_history": chat_history[:-1] if chat_history else [],
        })

        response_text = result.get("response", "")
        tokens_in = result.get("tokens_input", 0)
        tokens_out = result.get("tokens_output", 0)
        raw_citations = result.get("citations") or []
        citations = [
            ChatCitationResponse(
                source_type=c["source_type"],
                label=c["label"],
                recording_id=c.get("recording_id"),
                material_id=c.get("material_id"),
                start_time=c.get("start_time"),
            )
            for c in raw_citations
        ]

        with get_db_cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.lecture_chat_messages
                    (lecture_id, role, content, tokens_input, tokens_output, citations)
                VALUES (%s, 'assistant', %s, %s, %s, %s::jsonb);
                """,
                (
                    lecture_id,
                    response_text,
                    tokens_in,
                    tokens_out,
                    _citations_to_db(citations),
                ),
            )

        return ChatResponse(response=response_text, analysis="", citations=citations)

    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi hệ thống khi gọi AI Agent phản hồi: {str(e)}",
        )


# --- RAG Embed Indexing Endpoints (US-07 - Tuần 4+) ---

@router.post("/lectures/{id}/index")
def trigger_index_job(
    background_tasks: BackgroundTasks,
    lecture_id: str = Depends(get_resolved_lecture_id),
    user_id: str = Depends(get_current_user_id),
):
    """Yêu cầu lập chỉ mục RAG cho transcript + tài liệu PDF của bài giảng."""
    settings = get_settings()
    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_index_jobs (lecture_id, status, embedding_model)
            VALUES (%s, 'queued', %s)
            RETURNING id, status, created_at;
            """,
            (lecture_id, settings.embedding_model),
        )
        row = cur.fetchone()
        if not row:
            raise HTTPException(status_code=500, detail="Không thể lưu trữ thông tin index job")

        job_id = str(row[0])
        background_tasks.add_task(process_lecture_index_job, job_id, lecture_id, user_id)
        return {"status": "queued", "job_id": row[0], "created_at": row[2]}


# --- Direct STT/Summary endpoints (nthoc) ---

@router.post("/transcribe", response_model=STTResponse)
async def transcribe_audio(file: UploadFile = File(...)):
    """API độc lập nhận file âm thanh và bóc băng thành văn bản thô (Transcript)."""
    
    file_size = file.size
    
    # Nếu file.size không có sẵn (None), đọc file để lấy dung lượng
    if file_size is None:
        content = await file.read()
        file_size = len(content)
        await file.seek(0)  # Đưa con trỏ về đầu để chuẩn bị đọc cho STT Service
    
    # 2. Validate file bằng logic tập trung
    is_valid, message = validate_audio_file(file.filename, file_size)
    if not is_valid:
        raise HTTPException(status_code=400, detail=message)

    # 3. Xử lý file tạm
    temp_file_path = None
    try:
        # Lấy phần mở rộng gốc của file
        suffix = os.path.splitext(file.filename)[1]
        
        # Tạo file tạm với suffix đúng để model nhận diện tốt hơn
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            # Nếu đã đọc nội dung ở bước 1, ghi nội dung đó vào
            if 'content' in locals():
                temp_file.write(content)
            else:
                shutil.copyfileobj(file.file, temp_file)
            temp_file_path = temp_file.name

        # Gọi STT Service xử lý bóc băng thô
        result = stt_service.transcribe(temp_file_path, use_batch=True)
        return result

    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi xử lý âm thanh: {str(e)}")
    finally:
        # Xóa file tạm an toàn
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)


@router.post("/process-all")
async def process_lecture_content_directly(lecture_id: str, request: SummaryRequest):
    """API gộp xử lý đồng bộ: 
    Nhận transcript thô -> Chạy chuỗi LLM tuần tự -> Trả thẳng trọn gói kết quả 
    (Summary + Key Concepts + Structured Notes + Mindmap) về luôn cho Frontend hiển thị.
    """
    
    # 1. Kiểm tra dữ liệu đầu vào văn bản
    transcript = request.transcript
    if not transcript or not transcript.strip():
        raise HTTPException(status_code=400, detail="Nội dung văn bản transcript không được để trống.")
        
    model = request.model or "gemini/gemini-3.1-flash-lite"
    
    try:
        # 2. Gọi nhạc trưởng điều phối xử lý tuần tự (Nhận kết quả trực tiếp qua lệnh return)
        result = pipeline_service.run_full_pipeline(
            lecture_id=lecture_id,
            transcript=transcript,
            model=model
        )
        
        # 3. Nếu luồng xử lý bên trong gặp trục trặc nội bộ, quăng lỗi lập tức
        if result.get("status") == "error":
            raise HTTPException(status_code=500, detail=result.get("message"))
            
        # 4. Trả kết quả thành công trọn gói về thẳng cho Frontend
        return result
        
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Lỗi xử lý AI Pipeline: {str(e)}")