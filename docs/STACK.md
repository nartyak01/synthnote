# Synthnote — Technology Stack

## 1. Kiến trúc tổng thể

```
┌──────────────┐     HTTPS      ┌─────────────────────────────┐
│   Browser    │ ─────────────► │  Frontend                   │
│   (User)     │                │  Next.js                    │
└──────────────┘                │  Vercel                     │
                                └──────────────┬──────────────┘
                                               │ REST API
                                ┌──────────────▼──────────────┐
                                │  Backend                    │
                                │  FastAPI + Uvicorn          │
                                │  LangGraph Agent            │
                                │  Render / Railway           │
                                └──────┬──────────┬───────────┘
                                       │          │
                          ┌────────────▼──┐  ┌────▼────────────┐
                          │  LLM APIs     │  │  Data Layer     │
                          │  OpenAI /     │  │  Supabase (PG)  │
                          │  Gemini       │  │  + pgvector     │
                          └───────────────┘  └─────────────────┘
```

---

## 2. Stack theo layer

| Layer | Công nghệ | Ghi chú |
|-------|-----------|---------|
| **AI Agent** | LangGraph + LangChain | State graph, nodes, tools |
| **Backend** | FastAPI + Uvicorn | Python 3.11+ |
| **LLM** | GPT-4o-mini (Q&A/quiz) · Gemini (batch) | |
| **Database** | PostgreSQL + pgvector | Supabase |
| **Vector / RAG** | pgvector | Hybrid retrieval transcript + materials |
| **Auth** | Supabase Auth | JWT → `user_id` |
| **File storage** | Supabase Storage | MP3/WAV/M4A |
| **Frontend** | Next.js (App Router) | Vercel |
| **DevOps** | Docker | Root `Dockerfile` = backend only |
| **Tracing** | LangSmith | Optional |

---

## 3. Deploy

### Backend

| Mục | Chi tiết |
|-----|----------|
| **Platform** | [Render.com](https://render.com) (hoặc Railway) |
| **Cách deploy** | Connect GitHub → **Docker** (`Dockerfile` ở root) |
| **Endpoints** | `/health`, `/docs`, `/api/v1/...` |
| **Env** | `OPENAI_API_KEY`, `DATABASE_URL`, `SUPABASE_*`, `STT_SERVICE_URL`, `CORS_ORIGINS`, `LANGCHAIN_*` (optional) |

### Frontend

| Mục | Chi tiết |
|-----|----------|
| **Framework** | Next.js App Router |
| **Deploy** | [Vercel](https://vercel.com) — Root Directory: `frontend/` |
| **Env** | `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` |

---

## 4. Local development

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Fill: OPENAI_API_KEY, DATABASE_URL, SUPABASE_*, STT_SERVICE_URL

uvicorn src.main:app --reload --port 8000
```

| Biến `.env` | Mục đích |
|-------------|----------|
| `OPENAI_API_KEY` | LLM / embeddings |
| `DATABASE_URL` | Supabase Postgres |
| `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` | BE admin (DB / Storage) |
| `STT_SERVICE_URL` | Remote STT + summary |
| `CORS_ORIGINS` | FE origins |
| `LANGCHAIN_*` | Optional tracing |

---

## 5. Cấu trúc repo

```
├── src/                 # FastAPI + LangGraph
├── frontend/            # Next.js
├── tests/
├── docs/
│   ├── STACK.md
│   ├── SCHEMA.md
│   ├── INFRASTRUCTURE.md
│   ├── architecture_diagram.md
│   ├── api/
│   └── migrations/
├── scripts/
├── rule/
├── Dockerfile
└── docker-compose.yml
```

---

## 6. Quyết định kỹ thuật

| Hạng mục | Lựa chọn |
|----------|----------|
| **Frontend** | Next.js + Vercel |
| **Backend** | FastAPI + Render (Docker) |
| **Database** | Supabase PostgreSQL + pgvector |
| **Auth + Storage** | Supabase |
| **Input MVP** | Audio only (MP3/WAV/M4A) |
| **Vector / RAG** | pgvector — không ChromaDB / Pinecone MVP |

Chi tiết: [INFRASTRUCTURE.md](./INFRASTRUCTURE.md) · [SCHEMA.md](./SCHEMA.md)
