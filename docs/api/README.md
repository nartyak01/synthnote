# Backend API Specification (FastAPI Router)

Tài liệu này đặc tả các endpoints của Backend API cho **Synthnote**. 

---

## 1. Thông Tin Chung & Xác Thực (Authentication)

### 1.1 Base URL & Prefix
- **Môi trường chạy locally:** `http://localhost:8000` (hoặc cổng cấu hình tương đương)
- **Tiền tố API chính:** `/api/v1`
- **Đường dẫn kiểm tra trực tiếp (Liveness):** `/health` (Không sử dụng tiền tố `/api/v1`)
- **Tài liệu Swagger tự động:** `/docs` hoặc `/redoc`

### 1.2 Cơ Chế Xác Thực (JWT Supabase)
Hầu hết các API của hệ thống (ngoại trừ các endpoint kiểm tra trạng thái công khai và proxy xác thực) đều yêu cầu xác thực người dùng thông qua **Supabase JWT Access Token**.
- Token này phải được gửi kèm trong header của mọi HTTP Request dưới định dạng:
  ```http
  Authorization: Bearer <your_supabase_jwt_token>
  ```
- Backend sử dụng Dependency `get_current_user_id` để tự động xác thực token với máy chủ Supabase Auth (`/auth/v1/user`). Nếu thành công, hệ thống trích xuất `user_id` của người dùng và lọc/phân quyền toàn bộ dữ liệu (Lecture, Recording) tương ứng với user đó.

---

## 2. Danh Sách API (Tổng Quan)

| STT | Phương Thức | Đường Dẫn | Loại API | Xác Thực | Mô Tả |
| :--- | :--- | :--- | :--- | :---: | :--- |
| 1 | `GET` | `/health` | Hệ Thống | Không | Kiểm tra liveness của server |
| 2 | `GET` | `/api/v1/status` | Hệ Thống | Không | Trạng thái sẵn sàng của AI Agent |
| 3 | `POST` | `/api/v1/chat` | AI Demo | Không | Chat thử nghiệm với Agent (không lưu lịch sử) |
| 4 | `POST` | `/api/v1/auth/register` | Xác Thực | Không | Đăng ký tài khoản mới qua Supabase Auth |
| 5 | `POST` | `/api/v1/auth/login` | Xác Thực | Không | Đăng nhập nhận JWT token từ Supabase Auth |
| 6 | `GET` | `/api/v1/me/profile` | Profile | **Có** | Lấy profile user (tự tạo nếu chưa có) |
| 7 | `PATCH` | `/api/v1/me/profile` | Profile | **Có** | Cập nhật display_name và/hoặc plan |
| 8 | `POST` | `/api/v1/lectures` | Bài Giảng | **Có** | Tạo một bài giảng mới |
| 9 | `GET` | `/api/v1/lectures` | Bài Giảng | **Có** | Danh sách bài giảng (`?search`, `?sort`) |
| 10 | `GET` | `/api/v1/lectures/{id}` | Bài Giảng | **Có** | Hub metadata + counts + flags |
| 11 | `POST` | `/api/v1/lectures/{id}/recordings` | Ghi Âm | **Có** | Lưu metadata file ghi âm sau khi upload Storage |
| 12 | `GET` | `/api/v1/lectures/{id}/recordings` | Ghi Âm | **Có** | Danh sách file ghi âm của một bài giảng |
| 13 | `POST` | `/api/v1/lectures/{id}/transcribe` | Chuyển Chữ | **Có** | Chuyển đổi âm thanh thành văn bản chạy ngầm (nhiều tệp) |
| 14 | `POST` | `/api/v1/recordings/{id}/transcribe` | Chuyển Chữ | **Có** | Chuyển đổi âm thanh thành văn bản chạy ngầm (một tệp) |
| 15 | `GET` | `/api/v1/lectures/{id}/transcript` | Chuyển Chữ | **Có** | Lấy toàn bộ nội dung văn bản transcript đã ghép |
| 16 | `POST` | `/api/v1/lectures/{id}/generate` | AI Output | **Có** | Sinh Summary và Structured Notes bằng LLM chạy ngầm |
| 17 | `POST` | `/api/v1/lectures/{id}/quizzes` | AI Output | **Có** | Sinh câu hỏi kiểm tra ôn tập trắc nghiệm chạy ngầm |
| 18 | `GET` | `/api/v1/lectures/{id}/quizzes` | AI Output | **Có** | Lấy danh sách các bài quiz trắc nghiệm đã sinh |
| 19 | `POST` | `/api/v1/lectures/{id}/chat` | Q&A Agent | **Có** | Hỏi đáp dựa trên ngữ cảnh bài giảng (có lưu chat history) |
| 18 | `POST` | `/api/v1/lectures/{id}/index` | RAG Index | **Có** | Gửi yêu cầu lập chỉ mục (index job) phục vụ RAG |

---

## 3. Đặc Tả Chi Tiết Từng Endpoint

### 3.1 Hệ Thống & Demo công khai

#### GET `/health`
- **Mô tả:** Liveness Check của ứng dụng.
- **Xác thực:** Không.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:**
  - `status` (string): `"ok"`
  - `env` (string): Tên môi trường (`development`, `production`...)
- **Ví dụ phản hồi:**
  ```json
  {
    "status": "ok",
    "env": "development"
  }
  ```

#### GET `/api/v1/status`
- **Mô tả:** Kiểm tra kết nối và trạng thái của LangGraph Agent.
- **Xác thực:** Không.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:**
  - `status` (string): `"ready"`
  - `agent` (string): Phiên bản của LangGraph Agent.
- **Ví dụ phản hồi:**
  ```json
  {
    "status": "ready",
    "agent": "LangGraph Agent v1.0"
  }
  ```

#### POST `/api/v1/chat`
- **Mô tả:** Endpoint chat thử nghiệm trực tiếp với Agent (không theo ngữ cảnh bài giảng cụ thể, không lưu vết tin nhắn vào DB).
- **Xác thực:** Không.
- **HTTP Request Body (`ChatRequest`):**
  - `message` (string, bắt buộc): Nội dung câu hỏi. Độ dài $1 \le L \le 5000$.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi (`ChatResponse`):**
  - `response` (string): Câu trả lời từ AI.
  - `analysis` (string): Phân tích suy luận nội bộ của Agent.
- **Ví dụ Request:**
  ```json
  {
    "message": "Trái Đất quay quanh Mặt Trời mất bao lâu?"
  }
  ```
- **Ví dụ Response (200 OK):**
  ```json
  {
    "response": "Trái Đất hoàn thành một vòng quay quanh Mặt Trời mất khoảng 365,25 ngày (tức là 1 năm).",
    "analysis": "User asked a simple astronomy question. Retrieved knowledge about Earth\'s orbit duration and formulated direct answer."
  }
  ```

---

### 3.2 Xác Thực & Đăng Nhập (Auth Proxy)

#### POST `/api/v1/auth/register`
- **Mô tả:** Đăng ký tài khoản người dùng mới. Yêu cầu sẽ được chuyển tiếp (proxy) an toàn từ Backend đến Supabase Auth REST API.
- **Xác thực:** Không (Public).
- **HTTP Request Body (`UserRegisterRequest`):**
  - `email` (string, bắt buộc): Email đăng ký tài khoản.
  - `password` (string, bắt buộc): Mật khẩu đăng ký (tối thiểu 6 ký tự).
- **HTTP Response:** `200 OK`
- **Ví dụ Request:**
  ```json
  {
    "email": "student@example.com",
    "password": "mysecretpassword123"
  }
  ```
- **Ví dụ Response (200 OK):**
  ```json
  {
    "id": "e0a1b2c3-d4e5-4f6a-8b9c-0d1e2f3a4b5c",
    "email": "student@example.com",
    "created_at": "2026-06-12T10:00:00.123456Z",
    "updated_at": "2026-06-12T10:00:00.123456Z",
    "identities": []
  }
  ```
- **Ví dụ lỗi email đã tồn tại (400 Bad Request):**
  ```json
  {
    "detail": "User already registered"
  }
  ```

#### POST `/api/v1/auth/login`
- **Mô tả:** Đăng nhập để nhận JWT token xác thực của Supabase. API này đóng vai trò proxy chuyển tiếp thông tin đăng nhập đến Supabase Auth REST API.
- **Xác thực:** Không (Public).
- **HTTP Request Body (`UserLoginRequest`):**
  - `email` (string, bắt buộc): Email tài khoản.
  - `password` (string, bắt buộc): Mật khẩu.
- **HTTP Response:** `200 OK`
- **Ví dụ Request:**
  ```json
  {
    "email": "student@example.com",
    "password": "mysecretpassword123"
  }
  ```
- **Ví dụ Response (200 OK):**
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "expires_in": 3600,
    "refresh_token": "refresh_token_string",
    "user": {
      "id": "e0a1b2c3-d4e5-4f6a-8b9c-0d1e2f3a4b5c",
      "email": "student@example.com"
    }
  }
  ```
- **Ví dụ lỗi sai thông tin đăng nhập (400 Bad Request):**
  ```json
  {
    "detail": "Invalid login credentials"
  }
  ```

---

### 3.2.1 Profile (Hồ sơ người dùng)

#### GET `/api/v1/me/profile`
- **Mô tả:** Lấy profile của user đang đăng nhập. Tự tạo row mặc định (`plan=free`) nếu chưa có.
- **Xác thực:** Có (Bearer JWT).
- **HTTP Response:** `200 OK` (`ProfileResponse`)
- **Ví dụ Response:**
  ```json
  {
    "id": "e0a1b2c3-d4e5-4f6a-8b9c-0d1e2f3a4b5c",
    "email": "student@example.com",
    "display_name": "Student",
    "plan": "free",
    "created_at": "2026-06-12T10:00:00.123456Z"
  }
  ```

#### PATCH `/api/v1/me/profile`
- **Mô tả:** Cập nhật `display_name` và/hoặc `plan`. Plan hiện chỉ để hiển thị (chưa enforce billing).
- **Xác thực:** Có (Bearer JWT).
- **HTTP Request Body (`ProfileUpdateRequest`):**
  - `display_name` (string, tùy chọn, max 120): Tên hiển thị; chuỗi rỗng → lưu `null`.
  - `plan` (string, tùy chọn): Một trong `demo`, `free`, `standard`, `ultra`.
  - Ít nhất một field phải được gửi.
- **HTTP Response:** `200 OK` (`ProfileResponse`)
- **Ví dụ Request:**
  ```json
  {
    "display_name": "Nguyễn Văn A",
    "plan": "standard"
  }
  ```
- **Ví dụ lỗi body rỗng (422 Unprocessable Entity):**
  ```json
  {
    "detail": [
      {
        "type": "value_error",
        "loc": ["body"],
        "msg": "Value error, At least one field must be provided"
      }
    ]
  }
  ```

---

### 3.3 Nhóm Endpoint Bài Giảng (Lectures)

#### POST `/api/v1/lectures`
- **Mô tả:** Tạo một bài giảng mới rỗng. Chỉ cần gửi lên tiêu đề bài giảng.
- **Xác thực:** Có.
- **HTTP Request Body (`LectureCreate`):**
  - `title` (string, bắt buộc): Tiêu đề bài giảng. Độ dài $1 \le L \le 255$.
- **HTTP Response:** `201 Created`
- **Cấu trúc JSON phản hồi (`LectureResponse`):**
  - `id` (uuid): ID duy nhất của bài giảng.
  - `user_id` (uuid): ID chủ sở hữu (lấy từ JWT token).
  - `title` (string): Tiêu đề bài giảng.
  - `created_at` (datetime): Thời điểm khởi tạo.
  - `updated_at` (datetime): Thời điểm cập nhật.
- **Ví dụ Request:**
  ```json
  {
    "title": "Học máy cơ bản - Bài 1: Hồi quy tuyến tính"
  }
  ```
- **Ví dụ Response (201 Created):**
  ```json
  {
    "id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
    "user_id": "12345678-1234-5678-1234-567812345678",
    "title": "Học máy cơ bản - Bài 1: Hồi quy tuyến tính",
    "created_at": "2026-06-12T09:47:53.123456Z",
    "updated_at": "2026-06-12T09:47:53.123456Z"
  }
  ```

#### GET `/api/v1/lectures`
- **Mô tả:** Liệt kê bài giảng của user kèm số lượng recordings/materials và flags `has_summary`, `has_transcript`.
- **Xác thực:** Có.
- **Query Parameters:**
  - `search` (string, tùy chọn): Tìm theo `title` hoặc `slug` (ILIKE).
  - `sort` (string, tùy chọn, mặc định `created_at_desc`): `created_at_desc`, `created_at_asc`, `title_asc`, `title_desc`, `updated_at_desc`, `updated_at_asc`.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:** Mảng `LectureListItemResponse`.
- **Ví dụ Response:**
  ```json
  [
    {
      "lecture": {
        "id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
        "user_id": "12345678-1234-5678-1234-567812345678",
        "title": "Học máy cơ bản - Bài 1: Hồi quy tuyến tính",
        "slug": "hoc-may-co-ban-bai-1",
        "created_at": "2026-06-12T09:47:53.123Z",
        "updated_at": "2026-06-12T09:47:53.123Z"
      },
      "recording_count": 2,
      "material_count": 0,
      "has_summary": true,
      "has_transcript": true
    }
  ]
  ```

#### GET `/api/v1/lectures/{id}`
- **Mô tả:** Hub API bài giảng — metadata, số lượng recordings/materials, trạng thái summary/transcript. Danh sách file ghi âm lấy riêng qua `GET /lectures/{id}/recordings`.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid hoặc slug, bắt buộc): Bài giảng cần truy vấn.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi (`LectureDetailResponse` = `LectureListItemResponse`):**
  - `lecture` (`LectureResponse`): Thông tin cơ bản của bài giảng.
  - `recording_count` (integer): Số bản ghi âm.
  - `material_count` (integer): Số tài liệu học tập.
  - `has_summary` (boolean): Đã có tóm tắt trong DB.
  - `has_transcript` (boolean): Đã có transcript segments.
- **Ví dụ Response:**
  ```json
  {
    "lecture": {
      "id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
      "user_id": "12345678-1234-5678-1234-567812345678",
      "title": "Học máy cơ bản - Bài 1: Hồi quy tuyến tính",
      "slug": "hoc-may-co-ban-bai-1",
      "created_at": "2026-06-12T09:47:53.123Z",
      "updated_at": "2026-06-12T09:47:53.123Z"
    },
    "recording_count": 2,
    "material_count": 1,
    "has_summary": true,
    "has_transcript": true
  }
  ```

---

### 3.4 Nhóm Endpoint File Ghi Âm (Recordings)

#### POST `/api/v1/lectures/{id}/recordings`
- **Mô tả:** Đăng ký thông tin metadata cho tệp âm thanh (ghi âm bài học) sau khi giao diện frontend đã tải tệp thành công lên **Supabase Storage**.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID của bài giảng đính kèm.
- **HTTP Request Body (`RecordingCreate`):**
  - `storage_path` (string, bắt buộc): Đường dẫn lưu trữ vật lý của tệp trên Supabase Storage (ví dụ: `{user_id}/{lecture_id}/{recording_id}.ext`).
  - `file_name` (string, tùy chọn): Tên file gốc ban đầu từ máy người dùng.
  - `sort_order` (integer, tùy chọn, mặc định `0`): Thứ tự sắp xếp các tệp âm thanh (để ghép thành bài hoàn chỉnh theo tuyến tính thời gian). Phải $\ge 0$.
- **HTTP Response:** `201 Created`
- **Ràng buộc định dạng âm thanh:** API kiểm tra đuôi mở rộng của tệp. Hệ thống **chỉ chấp nhận các tệp âm thanh định dạng `.mp3`, `.wav`, hoặc `.m4a`**. Nếu gửi định dạng không hợp lệ, API sẽ trả về lỗi `415 Unsupported Media Type`.
- **Ví dụ Request:**
  ```json
  {
    "storage_path": "12345678-1234-5678-1234-567812345678/a9c7b0e1-4d33-4f11-ba2c-56789abcdef0/d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2.mp3",
    "file_name": "lin_reg_part1.mp3",
    "sort_order": 0
  }
  ```
- **Ví dụ Response (201 Created):**
  ```json
  {
    "id": "d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2",
    "lecture_id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
    "storage_path": "12345678-1234-5678-1234-567812345678/a9c7b0e1-4d33-4f11-ba2c-56789abcdef0/d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2.mp3",
    "file_name": "lin_reg_part1.mp3",
    "sort_order": 0,
    "status": "uploaded",
    "tokens_input": 0,
    "tokens_output": 0,
    "stt_provider": null,
    "duration_sec": null,
    "error_message": null,
    "created_at": "2026-06-12T09:50:00.123Z",
    "updated_at": "2026-06-12T09:50:00.123Z"
  }
  ```

#### GET `/api/v1/lectures/{id}/recordings`
- **Mô tả:** Lấy danh sách tất cả các bản ghi âm thuộc một bài giảng cụ thể, sắp xếp theo thứ tự `sort_order ASC, created_at ASC`.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:** Mảng chứa các đối tượng `RecordingResponse`.

---

### 3.5 Nhóm Endpoint Chuyển Văn Bản (Speech-to-Text)

#### POST `/api/v1/lectures/{id}/transcribe`
- **Mô tả:** Kích hoạt tiến trình chuyển đổi giọng nói thành văn bản chạy ngầm (FastAPI Background Tasks) cho một số hoặc toàn bộ các file ghi âm thuộc bài giảng. Trạng thái của các file ghi âm được đưa vào hàng đợi sẽ chuyển thành `stt_queued`.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Request Body (`TranscribeRequest`):**
  - `recording_ids` (array of uuids, tùy chọn): Mảng chứa danh sách ID các bản ghi cụ thể cần thực hiện transcribe. Nếu truyền rỗng hoặc `null`, hệ thống sẽ tự động quét tất cả các file ghi âm của bài giảng có trạng thái `uploaded` hoặc `failed` để đưa vào hàng đợi.
- **HTTP Response:** `200 OK`
- **Ví dụ Request 1 (Chỉ định file):**
  ```json
  {
    "recording_ids": ["d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2"]
  }
  ```
- **Ví dụ Response 1 (Có tệp đưa vào hàng đợi thành công):**
  ```json
  {
    "status": "stt_queued",
    "queued_recordings": [
      "d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2"
    ]
  }
  ```
- **Ví dụ Request 2 (Quét toàn bộ):**
  ```json
  {
    "recording_ids": null
  }
  ```
- **Ví dụ Response 2 (Không có tệp nào đủ điều kiện):**
  ```json
  {
    "status": "no_recordings_queued",
    "message": "Không có tệp âm thanh nào đủ điều kiện để chuyển đổi văn bản."
  }
  ```

#### POST `/api/v1/recordings/{id}/transcribe`
- **Mô tả:** Kích hoạt tiến trình chuyển đổi giọng nói thành văn bản chạy ngầm cho duy nhất **một** tệp ghi âm độc lập dựa trên ID bản ghi.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID duy nhất của bản ghi cần dịch.
- **HTTP Response:** `200 OK`
- **Ví dụ Response:**
  ```json
  {
    "status": "stt_queued",
    "recording_id": "d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2"
  }
  ```
- **Ví dụ lỗi khi bản ghi không tồn tại hoặc không ở trạng thái sẵn sàng (`uploaded` hoặc `failed`) (404 Not Found):**
  ```json
  {
    "detail": "Không tìm thấy bản ghi âm hợp lệ ở trạng thái sẵn sàng"
  }
  ```

#### GET `/api/v1/lectures/{id}/transcript`
- **Mô tả:** Thu thập và trả về toàn bộ nội dung văn bản transcript đã được xử lý của bài giảng. API thực hiện ghép (join) tuần tự tất cả các phân đoạn văn bản (`transcript_segments`) thuộc mọi bản ghi thuộc bài giảng đó, sắp xếp theo thứ tự `sort_order ASC` của recording và `segment_index ASC` của từng phân đoạn.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi (`FullTranscriptResponse`):**
  - `lecture_id` (uuid): ID của bài giảng.
  - `segments` (array of `TranscriptSegmentResponse`): Danh sách phân đoạn chi tiết:
    - `id` (uuid): ID duy nhất của phân đoạn transcript.
    - `recording_id` (uuid): ID của bản ghi âm chứa đoạn nói này.
    - `segment_index` (integer): Chỉ số thứ tự của phân đoạn trong bản ghi âm.
    - `start_time` (decimal): Thời điểm bắt đầu phân đoạn (giây).
    - `end_time` (decimal): Thời điểm kết thúc phân đoạn (giây).
    - `text` (string): Nội dung văn bản giọng nói đã giải mã.
    - `created_at` (datetime): Thời điểm tạo phân đoạn.
- **Ví dụ Response:**
  ```json
  {
    "lecture_id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
    "segments": [
      {
        "id": "e8c5d9f0-2a3c-4b5d-ae6f-7890abcdef12",
        "recording_id": "d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2",
        "segment_index": 0,
        "start_time": 0.000,
        "end_time": 6.800,
        "text": "Chào mừng các bạn đến với bài giảng giới thiệu về mô hình hồi quy tuyến tính.",
        "created_at": "2026-06-12T09:53:15.123Z"
      },
      {
        "id": "f9d6e0f1-3b4d-5c6e-bf7f-8901abcdef23",
        "recording_id": "d7b6a5f4-3e2d-1c0b-a9f8-e7d6c5b4a3f2",
        "segment_index": 1,
        "start_time": 6.800,
        "end_time": 12.500,
        "text": "Mô hình hồi quy tuyến tính giúp chúng ta tìm mối quan hệ tuyến tính giữa biến độc lập và biến phụ thuộc.",
        "created_at": "2026-06-12T09:53:15.456Z"
      }
    ]
  }
  ```

---

### 3.6 Nhóm Endpoint Sinh Nội Dung Tự Động (AI Outputs)

#### POST `/api/v1/lectures/{id}/generate`
- **Mô tả:** Kích hoạt tiến trình chạy ngầm bằng mô hình LLM để tự động sinh **Tóm tắt bài giảng (Summary)** và **Ghi chú cấu trúc (Structured Notes)** dựa trên dữ liệu văn bản transcript đã có.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Response:** `200 OK`
- **Điều kiện tiên quyết:** Bài giảng phải có tối thiểu một phân đoạn transcript (`transcript_segments`) trong DB. Nếu chưa có văn bản transcript, API sẽ báo lỗi `400 Bad Request`.
- **Ví dụ Response (Thành công bắt đầu tiến trình chạy ngầm):**
  ```json
  {
    "status": "generating",
    "message": "Tiến trình sinh tóm tắt bài giảng và ghi chú cấu trúc đang chạy ngầm."
  }
  ```
- **Ví dụ Response (Lỗi 400 do thiếu transcript):**
  ```json
  {
    "detail": "Không thể tạo tóm tắt/ghi chú học tập vì chưa có dữ liệu văn bản transcript."
  }
  ```

#### POST `/api/v1/lectures/{id}/quizzes`
- **Mô tả:** Kích hoạt tiến trình chạy ngầm sử dụng LLM để sinh bộ câu hỏi trắc nghiệm ôn tập kiến thức (Quiz) dựa trên transcript bài giảng.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Response:** `200 OK`
- **Điều kiện tiên quyết:** Phải có dữ liệu văn bản transcript của bài giảng trong DB.
- **Ví dụ Response:**
  ```json
  {
    "status": "generating",
    "message": "Tiến trình tạo câu hỏi quiz kiểm tra trắc nghiệm đang chạy ngầm."
  }
  ```

#### GET `/api/v1/lectures/{id}/quizzes`
- **Mô tả:** Lấy danh sách các bộ câu hỏi ôn tập trắc nghiệm đã được sinh thành công của bài giảng, sắp xếp theo thứ tự mới nhất trước (`created_at DESC`).
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:** Mảng các đối tượng chứa thông tin bộ quiz trắc nghiệm (`QuizResponse`):
  - `id` (uuid): ID của bộ quiz.
  - `lecture_id` (uuid): ID bài giảng đính kèm.
  - `title` (string): Tiêu đề của bộ quiz.
  - `questions` (array of objects): Danh sách các câu hỏi trắc nghiệm:
    - `question` (string): Câu hỏi ôn tập.
    - `options` (array of strings): Các phương án chọn (thường từ 3-4 phương án).
    - `answer` (string): Nội dung phương án trả lời đúng.
    - `explanation` (string, tùy chọn): Giải thích lý do đáp án đó đúng.
  - `created_at` (datetime): Thời điểm sinh bộ quiz.
- **Ví dụ Response:**
  ```json
  [
    {
      "id": "11ab22cd-33ef-44ab-55cd-66ef77ab88cd",
      "lecture_id": "a9c7b0e1-4d33-4f11-ba2c-56789abcdef0",
      "title": "Trắc nghiệm kiểm tra kiến thức: Hồi quy tuyến tính",
      "questions": [
        {
          "question": "Thuật toán nào thường được dùng để tối ưu hàm mất mát trong hồi quy tuyến tính?",
          "options": [
            "Gradient Descent (Cực tiểu hóa gradient)",
            "K-Means",
            "Decision Tree",
            "Dijkstra"
          ],
          "answer": "Gradient Descent (Cực tiểu hóa gradient)",
          "explanation": "Gradient Descent là phương pháp tối ưu hóa lặp giúp tìm các tham số w và b tối ưu để giảm thiểu hàm mất mát MSE."
        }
      ],
      "created_at": "2026-06-12T10:05:00.000Z"
    }
  ]
  ```

---

### 3.7 Nhóm Endpoint AI Agent & Hỏi Đáp (Contextual Q&A)

#### POST `/api/v1/lectures/{id}/chat`
- **Mô tả:** Thực hiện gửi câu hỏi và nhận câu trả lời từ AI Agent dựa trên nội dung bài giảng hiện tại (Contextual Q&A). API tự động lưu các câu hỏi của người dùng (`role: 'user'`) và phản hồi của trợ lý (`role: 'assistant'`) vào bảng `lecture_chat_messages` để duy trì lịch sử hội thoại và theo dõi lượng token tiêu thụ.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng làm ngữ cảnh Q&A.
- **HTTP Request Body (`ChatRequest`):**
  - `message` (string, bắt buộc): Nội dung câu hỏi từ học viên. Độ dài $1 \le L \le 5000$.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi (`ChatResponse`):**
  - `response` (string): Câu trả lời từ AI Agent tương ứng với ngữ cảnh bài học.
  - `analysis` (string): Phân tích chi tiết hoặc suy luận của Agent.
- **Ví dụ Request:**
  ```json
  {
    "message": "Hàm mất mát MSE được định nghĩa thế nào trong bài giảng?"
  }
  ```
- **Ví dụ Response:**
  ```json
  {
    "response": "Theo bài giảng, hàm mất mát MSE (Mean Squared Error) hay sai số bình phương trung bình được định nghĩa là trung bình cộng bình phương sai lệch giữa giá trị dự đoán của mô hình và giá trị thực tế.",
    "analysis": "Checked combined transcript context for \"MSE\" or \"sai số bình phương trung bình\". Found exact matches in recording part 1. Synthesized response directly from context."
  }
  ```

#### POST `/api/v1/lectures/{id}/index`
- **Mô tả:** Yêu cầu đưa tiến trình trích xuất văn bản transcript và lập chỉ mục tìm kiếm ngữ nghĩa (RAG Indexing) cho bài giảng vào hàng đợi. Tính năng này phục vụ cho việc hỏi đáp nâng cao, chia nhỏ văn bản và lưu trữ vector embeddings trong tương lai.
- **Xác thực:** Có.
- **Path Parameters:**
  - `id` (uuid, bắt buộc): ID bài giảng cần lập chỉ mục RAG.
- **HTTP Response:** `200 OK`
- **Cấu trúc JSON phản hồi:**
  - `status` (string): Trạng thái của job (`"queued"`).
  - `job_id` (uuid): ID duy nhất của tiến trình index job được tạo.
  - `created_at` (datetime): Thời điểm yêu cầu.
- **Ví dụ Response:**
  ```json
  {
    "status": "queued",
    "job_id": "aa33bb44-cc55-dd66-ee77-ff88aa99bb00",
    "created_at": "2026-06-12T10:15:30.123Z"
  }
  ```

---

## 4. Các Mã Lỗi Thường Gặp (Error Responses)

Mọi phản hồi lỗi đều tuân thủ cấu trúc chuẩn của FastAPI. Chi tiết như sau:

### 4.01 Lỗi Xác Thực (`401 Unauthorized`)
Xảy ra khi thiếu header `Authorization`, token sai định dạng hoặc token JWT đã hết hạn từ phía Supabase.
```json
{
  "detail": "Invalid or expired token"
}
```

### 4.02 Lỗi Tài Nguyên Không Tồn Tại / Không Phải Chủ Sở Hữu (`404 Not Found`)
Trả về khi ID của bài giảng hoặc bản ghi âm âm thanh không tồn tại trong DB, hoặc tài nguyên đó thuộc về người dùng khác (bảo vệ bởi cơ chế lọc RLS/chính chủ).
```json
{
  "detail": "Không tìm thấy bài giảng"
}
```

### 4.03 Lỗi Định Dạng Âm Thanh Không Hợp Lệ (`415 Unsupported Media Type`)
Trả về khi người dùng đăng ký metadata âm thanh chứa định dạng tệp tin không nằm trong danh sách hỗ trợ của MVP (`.mp3`, `.wav`, `.m4a`).
```json
{
  "detail": "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận các tệp âm thanh .mp3, .wav, .m4a."
}
```

### 4.04 Lỗi Dữ Liệu Đầu Vào Không Hợp Lệ (`422 Unprocessable Entity`)
Do thư viện Pydantic tự động bắt lỗi khi thiếu trường bắt buộc, sai kiểu dữ liệu truyền vào hoặc không đạt ràng buộc định dạng (ví dụ gửi tin nhắn rỗng).
```json
{
  "detail": [
    {
      "type": "string_too_short",
      "loc": ["body", "message"],
      "msg": "String should have at least 1 character",
      "input": ""
    }
  ]
}
```

### 4.05 Lỗi Yêu Cầu Không Hợp Lệ (`400 Bad Request`)
Ví dụ khi yêu cầu LLM sinh các tài liệu học tập (tóm tắt, câu hỏi quiz) nhưng bài giảng hiện tại chưa từng có bất kỳ dữ liệu văn bản transcript nào.
```json
{
  "detail": "Không thể tạo tóm tắt/ghi chú học tập vì chưa có dữ liệu văn bản transcript."
}
```
