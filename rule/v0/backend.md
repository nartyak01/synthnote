# Backend rules v0

**Path:** `src/` · **Deploy:** Render (Docker)

---

## Cấu trúc

| Path | Vai trò |
|------|---------|
| `src/main.py` | FastAPI app, CORS |
| `src/api/routes.py` | HTTP routes |
| `src/models/schemas.py` | Pydantic |
| `src/services/` | STT, LLM, pipeline |
| `src/agents/` | LangGraph Q&A |

---

## API prefix

- **`/api/v1`** · **`GET /health`** · **`/docs`**

---

## Implemented

| Method | Path | Mô tả |
|--------|------|-------|
| GET | `/health` | Liveness |
| GET | `/api/v1/status` | Agent ready |
| POST | `/api/v1/chat` | LangGraph demo |
| GET | `/api/v1/me/profile` | Profile user (auto-create) |
| PATCH | `/api/v1/me/profile` | Cập nhật display_name / plan |
| DELETE | `/api/v1/lectures/{id}` | Xóa bài giảng |
| DELETE | `/api/v1/recordings/{id}` | Xóa bản ghi âm |
| PATCH | `/api/v1/lectures/{id}/recordings/reorder` | Sắp xếp recordings |
| POST | `/api/v1/lectures/{id}/materials/upload` | Upload PDF tài liệu |
| POST | `/api/v1/lectures/{id}/materials/search` | Semantic search chunks material (RAG) |
| GET/POST/DELETE | `/api/v1/lectures/{id}/materials` | CRUD tài liệu (link/PDF) |

---

## Planned (schema v2 + UI flow v2)

| Method | Path | Mô tả | US |
|--------|------|-------|-----|
| POST | `/api/v1/lectures` | Tạo bài giảng (title) | US-02 |
| GET | `/api/v1/lectures` | List lectures (`?search`, `?sort`) |
| GET | `/api/v1/lectures/{id}` | Hub: counts + summary/transcript flags (recordings qua `/recordings`) |
| POST | `/api/v1/lectures/{id}/recordings` | Metadata sau Storage upload | US-02 |
| GET | `/api/v1/lectures/{id}/recordings` | List recordings | US-02 |
| POST | `/api/v1/lectures/{id}/transcribe` | Queue STT (all or subset) | US-03 |
| POST | `/api/v1/recordings/{id}/transcribe` | STT one file (optional) | US-03 |
| GET | `/api/v1/lectures/{id}/transcript` | Segments joined | US-04 |
| POST | `/api/v1/lectures/{id}/generate` | Summary + notes | US-04 |
| POST | `/api/v1/lectures/{id}/quizzes` | Tạo quiz mới | US-06 |
| GET | `/api/v1/lectures/{id}/quizzes` | List quizzes | US-06 |
| POST | `/api/v1/lectures/{id}/chat` | Q&A | US-07 |
| POST | `/api/v1/lectures/{id}/index` | RAG embed job | US-07 |

Cập nhật bảng **Implemented** khi merge code.

---

## Auth

JWT Supabase → `user_id` filter mọi lecture/recording query.

---

## Liên kết

- [pipeline.md](./pipeline.md)
- [database.md](./database.md)
