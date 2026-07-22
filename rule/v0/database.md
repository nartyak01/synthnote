# Database rules v0

**Platform:** Supabase PostgreSQL · **Vector:** pgvector · **Schema:** [docs/SCHEMA.md](../../docs/SCHEMA.md) v2.0

---

## Không dùng

- SQLite `./data/app.db`
- ChromaDB local
- DB local riêng dev/prod
- `lecture_artifacts` (v1 — superseded)

---

## Extension

```sql
CREATE EXTENSION IF NOT EXISTS vector;
```

---

## Entities (schema v2)

> SQL: [docs/migrations/001_v2_initial.sql](../../docs/migrations/001_v2_initial.sql)

### `lectures`

Metadata **bài giảng** — `title`, `slug` (URL UI), `user_id`. **Không** `status`, **không** tokens.

### `recordings`

File audio — `lecture_id`, `storage_path`, `status` (upload/STT), `tokens_*`, `stt_provider`.

### `transcript_segments`

STT output — `recording_id`, `segment_index`, `start_time`, `end_time`, `text`.

### Outputs (per lecture)

| Bảng | Outcome |
|------|---------|
| `lecture_summaries` | O3 — summary + key_concepts (1:n) |
| `lecture_notes` | O2 — structured_notes |
| `lecture_quizzes` | O5 — **1:n** quiz |
| `lecture_concept_maps` | O4 P1 |

### Khác

- `lecture_materials` — O7
- `lecture_chat_messages` — O6; `tokens_*` on assistant
- `lecture_index_jobs` — embed batch tokens
- `lecture_chunks` — RAG; `source` transcript \| material; link `transcript_segment_id` / `material_id`

---

## Quy tắc SQL

- Parameterized queries only.
- Filter theo `user_id` / RLS.
- **Không invent bảng** ngoài SCHEMA v2 mà không cập nhật migration + PRD.

---

## RLS

Tất cả bảng `public` — owner via `lectures.user_id`. BE job: `SUPABASE_SERVICE_KEY`.

Chi tiết Auth/Storage: [storage-auth.md](./storage-auth.md).
