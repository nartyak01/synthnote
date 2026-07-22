# Hạ tầng — Synthnote

> **Trạng thái:** Supabase all-in (Postgres + Auth + Storage + pgvector); input MVP = ghi âm.

---

## 1. Kiến trúc tổng thể

```
Browser
   → Next.js (Vercel)              ← frontend/
        → REST API
   → FastAPI + LangGraph (Render)  ← src/
        → Supabase (DB + Auth + Storage)
        → STT API (remote)
        → LLM API (OpenAI / Gemini)
```

---

## 2. Quyết định đã chốt

| Layer | Công nghệ | Deploy / Môi trường |
|-------|-----------|---------------------|
| **Frontend** | Next.js (App Router) | **Vercel** — Root Directory: `frontend/` |
| **Backend** | FastAPI + Uvicorn + LangGraph | **Render** — Docker (`Dockerfile` ở root) |
| **Database** | PostgreSQL + pgvector | **Supabase** |
| **Vector / RAG** | pgvector | Cùng Supabase Postgres |
| **Auth** | Supabase Auth | Login / Register |
| **File ghi âm** | Supabase Storage | MP3 / WAV / M4A (MVP) |
| **STT / Summary** | Remote HTTP service | `STT_SERVICE_URL` |
| **LLM** | GPT-4o-mini ưu tiên | Gemini dự phòng / batch |

> Supabase lưu vector qua **pgvector** — không cần Pinecone cho MVP.

---

## 3. Biến môi trường

### Backend (`.env`)

```env
OPENAI_API_KEY=
DATABASE_URL=postgresql://postgres:[PASSWORD]@db.[PROJECT].supabase.co:5432/postgres
SUPABASE_URL=https://[PROJECT].supabase.co
SUPABASE_SERVICE_KEY=
STT_SERVICE_URL=
CORS_ORIGINS=http://localhost:3000
# LANGCHAIN_API_KEY=
# LANGCHAIN_PROJECT=synthnote
```

### Frontend (`frontend/.env.local`)

```env
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

---

## 4. Tài khoản cần có

| Dịch vụ | Mục đích |
|---------|----------|
| GitHub | Code |
| Supabase | DB + Auth + Storage |
| Render (hoặc tương đương) | Backend |
| Vercel | Frontend |
| OpenAI / Gemini | LLM |
| STT service | Whisper / summarize remote |

---

*Stack chi tiết: [STACK.md](./STACK.md)*
