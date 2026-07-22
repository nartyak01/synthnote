# Agents (LangGraph) rules v0

**Path:** `src/agents/` · **US:** Lecture Q&A

---

## Vai trò

- **On-demand** Q&A theo nội dung **một bài giảng** — không batch pipeline.
- Context: transcript + structured notes (+ materials P1).
- **Không hallucinate** ngoài nội dung bài (PRD US-07).

---

## Cấu trúc hiện tại

```text
src/agents/
├── graph.py          # LangGraph entry
├── state.py          # State schema
├── nodes/            # Graph nodes
└── tools/            # Tools (RAG, retrieval)
```

Demo route: `POST /api/v1/chat` — sẽ mở rộng thành `/lectures/{id}/chat`.

---

## RAG (tuần 4+)

- Embeddings lưu **pgvector** trên Supabase Postgres — [database.md](./database.md).
- Chunk transcript/notes; retrieve top-k trước khi gọi LLM.
- Không dùng ChromaDB / Pinecone MVP.

---

## LLM

- Default: `gpt-4o-mini` (`config.py` `model_name`).
- LangSmith tracing: `LANGCHAIN_*` env (optional).

---

## Tách khỏi pipeline

| | Pipeline ([pipeline.md](./pipeline.md)) | Agents (file này) |
|--|----------------------------------------|-------------------|
| Trigger | Sau upload / process | User gửi từng message |
| Output | Artifacts lưu DB | `lecture_chat_messages` |
| Code | `src/services/` | `src/agents/` |

Không duplicate logic retrieval — shared helper trong `services/` nếu cần.

---

## Chat history

- Lưu `lecture_chat_messages` — [database.md](./database.md).
- Optional: load N message gần nhất vào graph state.

---

## Tests

- `tests/test_agents/` — mock LLM khi có thể.
