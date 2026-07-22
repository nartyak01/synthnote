# Database Schema — Synthnote

**Schema version:** 2.0  
**Last migration:** `004_lecture_chat_citations.sql`  
**Platform:** Supabase PostgreSQL + pgvector  

> SQL: [migrations/001_v2_initial.sql](./migrations/001_v2_initial.sql)  
> v1 (`001_v1_initial.sql`) — **superseded**, không apply.

---

## Changelog

| Version | Ngày | Thay đổi | Applied |
|---------|------|----------|---------|
| 0.1 | 2026-06-08 | Draft 6 bảng — lecture = 1 file | No |
| **2.0** | 2026-06-08 | Lecture-centric: `recordings`, `transcript_segments`, tách outputs, token tracking | No |
| **2.1** | 2026-07-01 | `profiles.plan` — gói dịch vụ display-only (demo/free/standard/ultra) | No |

---

## 1. Domain

| Khái niệm | Bảng | Ghi chú |
|-----------|------|---------|
| **Bài giảng** | `lectures` | Metadata only — **không** `status`, **không** `tokens_*` |
| **File ghi âm** | `recordings` | 1 lecture : n recordings; `status` + STT tokens |
| **Transcript** | `transcript_segments` | `{start_time, end_time, text}` per recording |
| **Summary / concepts** | `lecture_summaries` | 1:n (regenerate) |
| **Notes** | `lecture_notes` | 1:n |
| **Quiz** | `lecture_quizzes` | **1 lecture : n quiz** |
| **Concept map** | `lecture_concept_maps` | P1 |
| **Q&A** | `lecture_chat_messages` | tokens on `assistant` |
| **RAG index** | `lecture_index_jobs` + `lecture_chunks` | tokens on job |

Dashboard badge **derive** từ `recordings.status` + presence of output tables — không cột status trên `lectures`.

---

## 2. Sơ đồ quan hệ

```mermaid
erDiagram
  auth_users ||--o| profiles : has
  auth_users ||--o{ lectures : owns
  lectures ||--o{ recordings : contains
  recordings ||--o{ transcript_segments : has
  lectures ||--o{ lecture_summaries : has
  lectures ||--o{ lecture_notes : has
  lectures ||--o{ lecture_quizzes : has
  lectures ||--o{ lecture_concept_maps : has
  lectures ||--o{ lecture_materials : has
  lectures ||--o{ lecture_chat_messages : has
  lectures ||--o{ lecture_index_jobs : has
  lectures ||--o{ lecture_chunks : has
  lecture_index_jobs ||--o{ lecture_chunks : produces
```

---

## 3. Bảng chi tiết

### 3.1 `profiles`

| Cột | Type | Ghi chú |
|-----|------|---------|
| `id` | uuid PK | FK → `auth.users` |
| `display_name` | text | optional |
| `plan` | text NOT NULL | default `'free'`; CHECK: `demo`, `free`, `standard`, `ultra` |
| `created_at` | timestamptz | |

### 3.2 `lectures`

| Cột | Type | Ghi chú |
|-----|------|---------|
| `id` | uuid PK | |
| `user_id` | uuid FK | RLS owner |
| `title` | text | Tiêu đề buổi học (1–255 ký tự) |
| `slug` | text | URL-friendly, unique per user (1–80 ký tự) |
| `created_at`, `updated_at` | timestamptz | |

### 3.3 `recordings`

| Cột | Type | Ghi chú |
|-----|------|---------|
| `id` | uuid PK | |
| `lecture_id` | uuid FK | |
| `storage_path` | text | `{user_id}/{lecture_id}/{recording_id}.ext` |
| `file_name`, `sort_order` | text, int | Part 1, 2… |
| `status` | text | Upload + STT — §4 |
| `tokens_input`, `tokens_output` | int | STT billing |
| `stt_provider` | text | optional |
| `duration_sec`, `error_message` | | |

### 3.4 `transcript_segments`

| Cột | Type | Ghi chú |
|-----|------|---------|
| `id` | uuid PK | |
| `recording_id` | uuid FK | |
| `segment_index` | int | UNIQUE per recording |
| `start_time`, `end_time` | numeric(10,3) | Giây |
| `text` | text | |

### 3.5 `lecture_summaries` — O3

| Cột | Ghi chú |
|-----|---------|
| `summary`, `key_concepts` jsonb | |
| `tokens_input`, `tokens_output` | LLM |

### 3.6 `lecture_notes` — O2

| Cột | Ghi chú |
|-----|---------|
| `structured_notes` jsonb | |
| `tokens_*` | LLM |

### 3.7 `lecture_quizzes` — O5

| Cột | Ghi chú |
|-----|---------|
| `title`, `questions` jsonb | Nhiều quiz / lecture |
| `tokens_*` | LLM |

### 3.8 `lecture_concept_maps` — O4 P1

| Cột | Ghi chú |
|-----|---------|
| `concept_map` jsonb | |
| `tokens_*` | LLM |

### 3.9 `lecture_materials` — O7

Link/PDF metadata — gắn `lecture_id`.

### 3.10 `lecture_chat_messages` — O6

| Cột | Ghi chú |
|-----|---------|
| `role` | `user` \| `assistant` |
| `content` | |
| `tokens_*` | meaningful khi `assistant` |
| `citations` | jsonb — trích dẫn structured (assistant only); null cho user / message cũ |

### 3.11 `lecture_index_jobs` — RAG embed batch

| Cột | Ghi chú |
|-----|---------|
| `status` | queued → completed / failed |
| `chunk_count`, `tokens_*`, `embedding_model` | |

### 3.12 `lecture_chunks` — RAG

| Cột | Ghi chú |
|-----|---------|
| `source` | `'transcript'` \| `'material'` — phân biệt nguồn chunk |
| `index_job_id`, `recording_id`, `transcript_segment_id` | FK optional — transcript |
| `material_id` | FK `lecture_materials` — material (PDF/link) |
| `chunk_index` | Thứ tự chunk trong nguồn |
| `content`, `start_time`, `end_time`, `embedding` | vector(1536); time meaningful khi transcript |
| `metadata` | jsonb — page PDF, segment_index, file_name… |

**Ràng buộc:** `source='transcript'` → `material_id` null + có `recording_id` hoặc `transcript_segment_id`. `source='material'` → `material_id` set, recording FK null.

---

## 4. Status machines

### `recordings.status`

```text
pending → uploading → uploaded
  → stt_queued → stt_processing → completed
  └→ failed
```

(`completed` = STT xong, có `transcript_segments`.)

### UI badge (derive — không cột DB)

| Điều kiện | Badge |
|-----------|--------|
| Chỉ `uploaded` | Đã lưu |
| Có `stt_processing` | Đang chuyển văn bản |
| All recordings `completed`, chưa summary | Sẵn sàng tóm tắt |
| Có `lecture_summaries` | Đã tóm tắt |

---

## 5. Token tracking

| Bảng | Operation |
|------|-----------|
| `recordings` | STT |
| `lecture_summaries`, `lecture_notes`, `lecture_quizzes`, `lecture_concept_maps` | LLM generate |
| `lecture_chat_messages` | Q&A (assistant) |
| `lecture_index_jobs` | Embedding index |

Tổng theo lecture: `SUM` across tables — không cột trên `lectures`.

---

## 6. Infra (đã chốt)

| Hạng mục | Giá trị |
|----------|---------|
| Storage path | `lectures/{user_id}/{lecture_id}/{recording_id}.ext` |
| Input MVP | MP3/WAV/M4A only |
| Vector | pgvector, embedding 1536 default |

---

## 7. Migration

| File | Nội dung |
|------|----------|
| **`001_v2_initial.sql`** | **Canonical** — 12 bảng + RLS (gồm `lecture_chunks.source`) |
| `002_lecture_chunks_source.sql` | Alter `lecture_chunks` nếu đã apply v2 cũ thiếu cột source |
| `003_profiles_plan.sql` | Profiles plan columns |
| `004_lecture_chat_citations.sql` | Chat citation columns |
| `001_v1_initial.sql` | Deprecated — không apply |

Sau khi apply: đánh dấu Applied trong bảng trên / cập nhật header schema version.

---

## Liên kết

- [rule/v0/database.md](../rule/v0/database.md)
- [rule/v0/pipeline.md](../rule/v0/pipeline.md)
