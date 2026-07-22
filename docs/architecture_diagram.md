# Architecture Diagram — Synthnote

## System Overview

```mermaid
graph TB
    User([Sinh viên]) --> UI[Frontend<br/>Next.js · Vercel]
    UI -->|Supabase Auth| Auth[Supabase Auth]
    UI -->|REST API| API[FastAPI Backend<br/>Render]
    UI -->|Upload audio| Storage[Supabase Storage<br/>MP3/WAV/M4A]
    API --> Pipeline[Processing Pipeline<br/>STT → Notes → Quiz]
    API --> Agent[LangGraph Agent<br/>Lecture Q&A]
    Pipeline --> LLM[LLM Service<br/>GPT-4o-mini / Gemini]
    Agent --> LLM
    Pipeline --> DB[(Supabase PostgreSQL)]
    Agent --> DB
    Agent --> Vec[pgvector<br/>RAG embeddings]
    Storage --> DB
    Auth --> DB
```

## Processing Pipeline

```mermaid
graph LR
    Upload[Upload audio] --> STT[Speech-to-Text]
    STT --> Transcript[Transcript]
    Transcript --> Notes[Structured Notes]
    Transcript --> Summary[Summary + Key Concepts]
    Transcript --> Quiz[Quiz MCQ]
    Transcript --> Map[Concept Map]
    Transcript --> Embed[Embed chunks]
    Embed --> Vec[(pgvector)]
```

## Agent Flow (Lecture Q&A)

```mermaid
graph LR
    START((Start)) --> Retrieve[Retrieve context<br/>pgvector RAG]
    Retrieve --> Analyze[Analyze query]
    Analyze --> Generate[Generate answer<br/>grounded in lecture]
    Generate --> END((End))
```

## Component Details

| Component | Technology | Purpose |
|-----------|-----------|---------|
| Frontend | Next.js 14+ · Vercel | Auth, upload, dashboard, lecture tabs, Q&A chat |
| Backend | FastAPI · Render | REST API, async processing, agent orchestration |
| Agent | LangGraph | Lecture Q&A with RAG (US-07) |
| LLM | OpenAI / Gemini / Mistral | STT post-processing, notes, quiz, chat |
| Database | Supabase PostgreSQL | Users, lectures, artifacts, metadata |
| Vector Store | pgvector (Supabase) | RAG over transcript/notes chunks |
| Auth | Supabase Auth | Login/register; row-level access by user |
| File Storage | Supabase Storage | Audio uploads |

## Deployment

```mermaid
graph LR
    Vercel[Vercel<br/>frontend/] -->|HTTPS| Render[Render<br/>Docker backend]
    Render --> Supabase[Supabase<br/>PG + Auth + Storage]
    Render --> LLM[LLM APIs]
```
