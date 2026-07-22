# DO NOT v0 — Synthnote

Agent và dev **không được**:

## Bảo mật

- Commit `.env`, API keys, `SUPABASE_SERVICE_KEY` vào git.
- Expose `OPENAI_API_KEY`, STT keys, service role trên FE hoặc `NEXT_PUBLIC_*` (trừ Supabase anon key).

## Stack & infra

- Dùng **SQLite**, **ChromaDB**, hoặc DB local `./data/`.
- Dùng **R2/S3** cho MVP (deferred — Supabase Storage trước).
- Deploy BE từ `frontend/` hoặc FE từ root `Dockerfile` (Dockerfile = BE only).
- Đổi stack đã chốt mà không cập nhật `docs/STACK.md` / `docs/INFRASTRUCTURE.md`.

## Product & input

- Upload **video** (MP4/WebM) trong MVP — xem [INPUT.md](./INPUT.md).
- Feature out-of-scope (flashcard, study plan, video pipeline…) trừ khi được yêu cầu rõ.
- Q&A hallucinate ngoài nội dung bài.

## Code

- Hardcode `user_id` / `tenant_id = 1` trên prod paths.
- **Đoán** URL API — phải khớp [backend.md](./backend.md) hoặc Swagger `/docs`.
- Copy-paste logic giữa `services/` và `agents/` — extract shared helper nếu cần.
- Block HTTP sync với file audio dài — dùng job async ([pipeline.md](./pipeline.md)).
- Tạo file `.md` mới khi task không yêu cầu.
