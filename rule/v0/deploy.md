# Deploy rules v0

**Deploy:** Render (BE), Vercel (FE)

---

## Mapping

| Artifact | Platform | Path / ghi chú |
|----------|----------|----------------|
| Frontend | **Vercel** | Root Directory: `frontend/` |
| Backend | **Render** | Docker — `Dockerfile` ở repo root, code `src/` |
| Database | **Supabase** | Postgres + pgvector |
| Auth + Storage | **Supabase** | Cùng project |
| STT / LLM | External API | Keys chỉ trên BE |

---

## Backend env (Render + local `.env`)

```env
OPENAI_API_KEY=
DATABASE_URL=postgresql://...@db.<project>.supabase.co:5432/postgres
SUPABASE_URL=https://<project>.supabase.co
SUPABASE_SERVICE_KEY=
STT_SERVICE_URL=
CORS_ORIGINS=http://localhost:3000
# LANGCHAIN_API_KEY=
# LANGCHAIN_PROJECT=synthnote
APP_ENV=development|production
```

Mẫu đầy đủ: `.env.example` · `docs/INFRASTRUCTURE.md`

---

## Frontend env (Vercel + `frontend/.env.local`)

```env
NEXT_PUBLIC_API_URL=
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

---

## Local dev

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
uvicorn src.main:app --reload --port 8000
```

FE: `cd frontend && npm run dev` — port 3000.

---

## Docker

- `Dockerfile` — backend only; `.dockerignore` loại `frontend/`
- `docker-compose.yml` — local BE, env từ `.env` (không mount `./data` DB local)

---

## Render free tier

- Sleep sau 15 phút — ping `/health` trước khi demo.

## Supabase free tier

- Project pause sau 7 ngày không dùng — ping trước demo.

---

## CORS

`CORS_ORIGINS` phải gồm FE prod URL + `http://localhost:3000`.
