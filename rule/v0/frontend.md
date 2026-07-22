# Frontend rules v0

**Path:** `frontend/` · **Deploy:** Vercel

---

## Stack

- Next.js App Router · UI tiếng Việt
- `frontend/lib/supabase.ts` · `frontend/lib/api.ts`

---

## UI flow v2

```text
Login → Dashboard
  → /lectures/new (tạo bài)
  → /lectures/[id] (hub: recordings + actions + tabs)
  → Transcribe → Generate → tabs
```

---

## Auth (US-01)

Supabase Auth → `Authorization: Bearer` tới BE.

---

## Upload (US-02)

1. Tạo lecture (title) trước
2. Upload file → Storage path v2
3. `POST /lectures/{id}/recordings`
4. Có thể **chỉ lưu** — không bấm Transcribe

Input: [INPUT.md](./INPUT.md) — MP3/WAV/M4A only.

---

## Polling / badges

- `recordings.status` per file trong hub
- Dashboard badge **derive** (không `lectures.status`)

---

## Tabs

| Tab | API / table |
|-----|-------------|
| Transcript | `transcript_segments` |
| Summary / Concepts | `lecture_summaries` latest |
| Notes | `lecture_notes` latest |
| Quiz | list `lecture_quizzes` |
| Q&A | chat + RAG |

---

## Không làm

- Gọi STT/LLM trực tiếp từ browser
- Sửa `src/`, Dockerfile

