# Synthnote — Smart Study Assistant

Web app giúp sinh viên biến file ghi âm bài giảng (MP3/WAV/M4A) thành transcript, ghi chú có cấu trúc, tóm tắt, mindmap, quiz và Q&A grounded trên nội dung bài + tài liệu PDF.

---

## Problem → Solution

| Vấn đề | Giải pháp Synthnote |
|--------|---------------------|
| Ghi chép thiếu sót khi nghe giảng | Upload audio → STT → transcript có timestamp |
| Khó ôn tập nhanh | Summary, structured notes, mindmap (React Flow) |
| Thiếu công cụ tự kiểm tra | Quiz MCQ sinh từ retrieval context |
| Không hỏi được theo bài | Q&A LangGraph hybrid RAG (transcript + materials) |

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Frontend | Next.js · Vercel |
| Backend | FastAPI · LangGraph · Render (Docker) |
| Database | Supabase PostgreSQL + pgvector |
| Auth / Storage | Supabase Auth + Storage |
| STT / Summary | Remote service (`STT_SERVICE_URL`) |
| LLM | gpt-4o-mini (Q&A, quiz, embed) · Gemini (pipeline batch) |

Chi tiết: [docs/STACK.md](./docs/STACK.md) · Kiến trúc: [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## Local Setup

### Backend

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env   # điền DATABASE_URL, SUPABASE_*, STT_SERVICE_URL, OPENAI_API_KEY
uvicorn src.main:app --reload --port 8000
```

### Frontend

```powershell
cd frontend
npm install
# Tạo frontend/.env.local:
#   NEXT_PUBLIC_API_URL=http://localhost:8000
#   NEXT_PUBLIC_SUPABASE_URL=...
#   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
npm run dev
```

App: http://localhost:3000 · API docs: http://localhost:8000/docs

---

## Project Structure

```text
├── src/              # FastAPI, services, LangGraph agents
├── frontend/         # Next.js UI
├── tests/            # pytest
├── docs/             # Schema, stack, migrations, API notes
├── scripts/          # setup + SQL helpers
├── rule/             # Coding rules for AI / humans
├── Dockerfile        # Backend image
└── docker-compose.yml
```

---

## Database

Apply SQL in order under [docs/migrations/](./docs/migrations/) (Supabase SQL editor or `psql`). Schema overview: [docs/SCHEMA.md](./docs/SCHEMA.md).

---

## Useful commands

```powershell
make run          # uvicorn reload
make test         # pytest
make lint         # ruff check
```
