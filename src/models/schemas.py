from datetime import datetime
from decimal import Decimal
from typing import Any, Dict, List, Literal, Optional
from uuid import UUID
from pydantic import BaseModel, Field, HttpUrl, model_validator


# --- Chat schemas ---
class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=5000, description="Tin nhắn từ user")
    mode: Literal["hybrid", "transcript", "materials"] = Field(
        default="hybrid",
        description="Chế độ retrieval: hybrid | transcript | materials",
    )


class ChatCitationResponse(BaseModel):
    source_type: Literal["transcript", "material"] = Field(
        ..., description="Nguồn trích dẫn: transcript hoặc material"
    )
    label: str = Field(..., description="Nhãn hiển thị cho người dùng")
    recording_id: Optional[UUID] = Field(None, description="Recording liên quan (transcript)")
    material_id: Optional[UUID] = Field(None, description="Material liên quan (PDF/slide)")
    start_time: Optional[float] = Field(None, description="Thời điểm trên recording (giây)")


class ChatResponse(BaseModel):
    response: str = Field(..., description="Phản hồi từ agent")
    analysis: str = Field(default="", description="Phân tích nội bộ")
    citations: List[ChatCitationResponse] = Field(
        default_factory=list,
        description="Trích dẫn nguồn từ retrieval",
    )


class ChatMessageResponse(BaseModel):
    id: UUID
    lecture_id: UUID
    role: Literal["user", "assistant"]
    content: str
    created_at: datetime
    citations: List[ChatCitationResponse] = Field(
        default_factory=list,
        description="Trích dẫn nguồn (assistant); rỗng với user hoặc message cũ",
    )


# --- Lecture schemas ---
class LectureCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=255, description="Tiêu đề bài giảng")


class LectureResponse(BaseModel):
    id: UUID
    user_id: UUID
    title: str
    slug: str
    created_at: datetime
    updated_at: datetime


# --- Recording schemas ---
class RecordingCreate(BaseModel):
    storage_path: str = Field(..., description="Đường dẫn lưu trữ trên Supabase Storage")
    file_name: Optional[str] = Field(None, description="Tên file gốc")
    sort_order: int = Field(0, ge=0, description="Thứ tự sắp xếp của file ghi âm")
    duration_sec: Optional[int] = Field(None, description="Thời lượng file ghi âm tính bằng giây")


class RecordingResponse(BaseModel):
    id: UUID
    lecture_id: UUID
    storage_path: str
    file_name: Optional[str]
    sort_order: int
    status: str
    tokens_input: int
    tokens_output: int
    stt_provider: Optional[str]
    duration_sec: Optional[int]
    error_message: Optional[str]
    created_at: datetime
    updated_at: datetime


class LectureListItemResponse(BaseModel):
    lecture: LectureResponse
    recording_count: int = Field(0, ge=0, description="Số lượng bản ghi âm")
    material_count: int = Field(0, ge=0, description="Số lượng tài liệu học tập")
    has_summary: bool
    has_transcript: bool
    has_index: bool = Field(False, description="Đã có lecture_chunks indexed cho RAG")


LectureDetailResponse = LectureListItemResponse


class RecordingReorderItem(BaseModel):
    recording_id: UUID = Field(..., description="ID bản ghi âm cần cập nhật thứ tự")
    sort_order: int = Field(..., ge=0, description="Thứ tự mới")


class RecordingReorderRequest(BaseModel):
    items: List[RecordingReorderItem] = Field(..., min_length=1, description="Danh sách recording và sort_order mới")


class MaterialLinkCreate(BaseModel):
    type: Literal["link"] = "link"
    url: HttpUrl = Field(..., description="URL tài liệu học tập")


class MaterialResponse(BaseModel):
    id: UUID
    lecture_id: UUID
    type: str
    url: Optional[str]
    storage_path: Optional[str]
    metadata: Optional[Dict[str, Any]]
    created_at: datetime


class MaterialSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000, description="Câu truy vấn tìm kiếm")
    top_k: int = Field(5, ge=1, le=20, description="Số chunk trả về")
    material_id: Optional[UUID] = Field(None, description="Lọc theo một tài liệu PDF cụ thể")


class RetrievedChunkResponse(BaseModel):
    chunk_id: UUID
    chunk_index: int
    content: str
    material_id: UUID
    distance: float
    score: float
    metadata: Optional[Dict[str, Any]] = None


class MaterialSearchResponse(BaseModel):
    query: str
    top_k: int
    chunks: List[RetrievedChunkResponse]


class TranscriptSearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000, description="Câu truy vấn tìm kiếm")
    top_k: int = Field(5, ge=1, le=20, description="Số chunk trả về")
    recording_id: Optional[UUID] = Field(None, description="Lọc theo một bản ghi âm cụ thể")


class TranscriptRetrievedChunkResponse(BaseModel):
    chunk_id: UUID
    chunk_index: int
    content: str
    recording_id: Optional[UUID] = None
    distance: float
    score: float
    metadata: Optional[Dict[str, Any]] = None


class TranscriptSearchResponse(BaseModel):
    query: str
    top_k: int
    chunks: List[TranscriptRetrievedChunkResponse]


class RagReadinessResponse(BaseModel):
    status: Literal["ready", "indexing", "not_indexed", "no_source", "index_failed"]
    message: str
    user_action: Optional[str] = None
    has_transcript_segments: bool
    has_pdf_materials: bool
    has_transcript_chunks: bool
    has_material_chunks: bool
    active_job_id: Optional[UUID] = None
    last_job_id: Optional[UUID] = None
    last_job_status: Optional[str] = None
    index_error: Optional[str] = None


# --- STT & Transcript schemas ---
class TranscribeRequest(BaseModel):
    recording_ids: Optional[List[UUID]] = Field(None, description="Mảng chứa các UUID của recording cần transcribe")


class TranscriptSegmentResponse(BaseModel):
    id: UUID
    recording_id: UUID
    segment_index: int
    start_time: Decimal
    end_time: Decimal
    text: str
    created_at: datetime


class FullTranscriptResponse(BaseModel):
    lecture_id: UUID
    segments: List[TranscriptSegmentResponse]


# --- Quiz schemas ---
class QuizQuestion(BaseModel):
    question: str = Field(..., description="Nội dung câu hỏi")
    options: List[str] = Field(..., description="Các phương án lựa chọn")
    answer: str = Field(..., description="Đáp án đúng")
    explanation: Optional[str] = Field(None, description="Giải thích đáp án")


class QuizQuestionGenerated(BaseModel):
    question: str = Field(..., description="Nội dung câu hỏi")
    options: List[str] = Field(..., min_length=4, max_length=4, description="4 phương án")
    answer: str = Field(..., description="Đáp án đúng")
    explanation: Optional[str] = Field(None, description="Giải thích đáp án")


class GeneratedQuiz(BaseModel):
    """Schema response_format cho LLM sinh quiz."""
    title: str = Field(..., description="Tiêu đề bài quiz")
    questions: List[QuizQuestionGenerated] = Field(..., min_length=5, max_length=10)


class QuizResponse(BaseModel):
    id: UUID
    lecture_id: UUID
    title: str
    questions: List[QuizQuestion]
    created_at: datetime


# --- Auth schemas ---
class UserRegisterRequest(BaseModel):
    email: str = Field(..., description="Địa chỉ email đăng ký")
    password: str = Field(..., min_length=6, description="Mật khẩu đăng ký (tối thiểu 6 ký tự)")


class UserLoginRequest(BaseModel):
    email: str = Field(..., description="Địa chỉ email đăng nhập")
    password: str = Field(..., description="Mật khẩu đăng nhập")


class UserRefreshRequest(BaseModel):
    refresh_token: str = Field(..., description="Refresh token từ lần đăng nhập trước")


# --- Profile schemas ---
ProfilePlan = Literal["demo", "free", "standard", "ultra"]


class ProfileResponse(BaseModel):
    id: UUID
    email: str
    display_name: Optional[str]
    plan: ProfilePlan
    created_at: datetime


class ProfileUpdateRequest(BaseModel):
    display_name: Optional[str] = Field(None, max_length=120)
    plan: Optional[ProfilePlan] = None

    @model_validator(mode="after")
    def at_least_one_field(self) -> "ProfileUpdateRequest":
        if self.display_name is None and self.plan is None:
            raise ValueError("At least one field must be provided")
        return self


# --- STT/Summary utility schemas (nthoc) ---
class SummaryRequest(BaseModel):
    transcript: str = Field(..., description="Nội dung văn bản thô cần tóm tắt")
    model: str = Field(
        default="gemini/gemini-3.1-flash-lite",
        description="Tên mô hình LLM theo chuẩn LiteLLM",
    )
    system_prompt: Optional[str] = Field(
        default=None,
        description="Prompt tùy chỉnh (nếu có)",
    )

class STTResponse(BaseModel):
    status: str
    metadata: Dict[str, Any]
    full_text: str
    segments: List[Dict[str, Any]]

class KeyConcept(BaseModel):
    concept: str = Field(..., description="Tên khái niệm chính")
    description: str = Field(..., description="Mô tả hoặc giải thích ngắn gọn về khái niệm")

class SectionNote(BaseModel):
    heading: str = Field(..., description="Tiêu đề phần")
    summary: str = Field(..., description="Tóm tắt phần 1-2 câu")
    bullets: List[str] = Field(..., description="Các điểm chính")
    key_terms: List[str] = Field(..., description="Thuật ngữ quan trọng")

class LectureContent(BaseModel):
    summary: str = Field(..., description="Bản tóm tắt bài giảng chuẩn Markdown.")
    key_concepts: List[KeyConcept] = Field(..., description="Danh sách các khái niệm cốt lõi.")
    structured_notes: List[SectionNote] = Field(..., description="Ghi chú phân cấp chi tiết để vẽ mindmap.")

class NoteSection(BaseModel):
    heading: str = Field(..., description="Tiêu đề phần")
    summary: str = Field(default="", description="Tóm tắt ngắn của phần")
    bullets: List[str] = Field(default_factory=list, description="Các điểm ghi chú chính")
    examples: List[str] = Field(default_factory=list, description="Ví dụ cụ thể, công thức, con số")
    key_terms: List[str] = Field(default_factory=list, description="Thuật ngữ quan trọng trong phần")


class StructuredNotes(BaseModel):
    title: str = Field(..., description="Tiêu đề tài liệu ghi chú")
    sections: List[NoteSection] = Field(..., description="Các phần ghi chú chi tiết")


class SummaryResponse(BaseModel):
    status: str
    model_used: str
    usage: Dict[str, int]
    summary: str
    key_concepts: List[Dict[str, Any]] 
    structured_notes: List[Dict[str, Any]]

class MindmapNode(BaseModel):
    id: str = Field(..., description="Chuỗi ASCII ngắn gọn (vd: root, l1_0)")
    label: str = Field(..., description="Tên node hiển thị, tối đa 5 từ")
    level: int = Field(..., description="0=root, 1=topic, 2=subtopic")
    parent_id: Optional[str] = Field(None, description="null nếu là root")
    description: str = Field(..., description="Giải thích ngắn 1-2 câu")
    example: Optional[str] = Field(None, description="Ví dụ cụ thể")
    importance: str = Field(..., description="'high' | 'medium' | 'low'")
    type: str = Field(..., description="'concept' | 'process' | 'formula' | 'term'")

class MindmapEdge(BaseModel):
    source: str
    target: str
    relation: str
    label: str

class MindmapEnriched(BaseModel):
    nodes: List[MindmapNode]
    edges: List[MindmapEdge]
