# Architecture Document — Synthnote

## System Overview

Web app giúp sinh viên biến file ghi âm bài giảng (MP3/WAV/M4A) thành transcript, ghi chú có cấu trúc, tóm tắt, quiz và Q&A theo nội dung bài. Frontend Next.js trên Vercel; backend FastAPI + LangGraph trên Render; dữ liệu và auth trên Supabase (PostgreSQL + pgvector + Storage).

## Architecture Diagram

Xem diagram chi tiết: [docs/architecture_diagram.md](./docs/architecture_diagram.md)

```mermaid
graph TB
    subgraph Frontend
        UI[Next.js · Vercel]
    end

    subgraph Backend[FastAPI · Render]
        API[API Routes]
        Pipeline[STT / Notes / Quiz Pipeline]
        Agent[LangGraph · Lecture Q&A]
        LLM[LLM Service]
    end

    subgraph Supabase[Supabase]
        DB[(PostgreSQL)]
        Vec[pgvector]
        Auth[Auth]
        Storage[Storage]
    end

    UI -->|REST| API
    UI --> Auth
    UI --> Storage
    API --> Pipeline
    API --> Agent
    Pipeline --> LLM
    Agent --> LLM
    Pipeline --> DB
    Agent --> DB
    Agent --> Vec
```

## Components

### 1. Frontend (Next.js)
- **Purpose:** Auth, upload bài giảng, dashboard, xem kết quả xử lý, chat Q&A
- **Key Features:** Login/register (Supabase Auth), upload audio, tabs transcript/notes/quiz, lecture chat
- **Deploy:** Vercel — root directory `frontend/`

### 2. Backend (FastAPI)
- **Purpose:** REST API, async processing pipeline, LangGraph Q&A
- **API Design:** RESTful — `/lectures`, `/lectures/{id}/process`, `/lectures/{id}/chat`
- **Authentication:** Supabase JWT validated on backend; tenant-scoped by `user_id`

### 3. AI Agent (LangGraph)
- **Agent Type:** RAG-grounded Q&A over lecture content
- **State:** Query, retrieved chunks, response
- **Nodes:** Retrieve (pgvector) → Generate (LLM, grounded)
- **Tools:** Vector search over transcript/notes embeddings
- **Flow:** US-07 — answers must stay within lecture context

### 4. Database (Supabase PostgreSQL)
- **Type:** PostgreSQL + pgvector extension
- **Schema:** See [docs/SCHEMA.md](./docs/SCHEMA.md) and [docs/migrations/](./docs/migrations/)
- **Migrations:** SQL files in `docs/migrations/` (apply via Supabase SQL editor)

### 5. Vector Store (pgvector)
- **Type:** pgvector on Supabase Postgres (not ChromaDB)
- **Embeddings:** OpenAI / compatible embedding model
- **Purpose:** RAG for lecture Q&A (US-07)

## Data Flow

1. User đăng nhập qua Supabase Auth (frontend)
2. Upload file ghi âm → Supabase Storage; tạo record `lecture` (status `pending`)
3. User trigger process → backend async: STT → transcript → notes/summary/quiz → embed chunks → pgvector
4. User hỏi trong tab Q&A → API → LangGraph retrieve + generate
5. Response trả về frontend

## Deployment Architecture

```mermaid
graph LR
    Vercel[frontend/ · Vercel] -->|HTTPS + CORS| Render[src/ · Render Docker]
    Render --> Supabase[Supabase cloud]
    Render --> LLM[OpenAI / Gemini / Mistral]
```

## Security

- API keys (LLM, STT, Supabase service role) chỉ trên backend `.env`
- Input validation via Pydantic
- CORS restricted to Vercel frontend origin
- Supabase RLS — user chỉ truy cập lecture của mình

## Design Decisions

| Decision | Choice | Reason |
|----------|--------|--------|
| Framework | FastAPI | Async, OpenAPI, type-safe |
| Agent | LangGraph | Flexible pipeline for RAG Q&A |
| Database | Supabase PostgreSQL | Auth + Storage + PG in one project |
| Vector | pgvector | Same DB as relational data; no ChromaDB drift |
| Frontend | Next.js | Vercel deploy |
| Monorepo | FE + BE one repo | CI/CD và docs tập trung |

Chi tiết stack: [docs/STACK.md](./docs/STACK.md)
