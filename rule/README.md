# Rule pack — Synthnote

Bộ quy tắc versioned cho **human + AI coder**. Tóm tắt contract; chi tiết sản phẩm ở `docs/STACK.md` và `docs/SCHEMA.md`.

## Version hiện tại

| Version | Trạng thái |
|---------|------------|
| **v0** | Active |

File `CURRENT_VERSION` chứa một dòng: `v0`.

## Cấu trúc `v0/`

| File | Khi nào đọc |
|------|-------------|
| [AGENTS.md](./v0/AGENTS.md) | LangGraph Q&A / agents |
| [DO_NOT.md](./v0/DO_NOT.md) | Luôn — cấm tuyệt đối |
| [INPUT.md](./v0/INPUT.md) | Upload, STT, validate file |
| [frontend.md](./v0/frontend.md) | Sửa `frontend/` |
| [backend.md](./v0/backend.md) | Sửa `src/api/`, routes, JWT |
| [pipeline.md](./v0/pipeline.md) | STT, LLM jobs, status |
| [database.md](./v0/database.md) | Schema, pgvector, SQL |
| [storage-auth.md](./v0/storage-auth.md) | Supabase Auth + Storage |
| [deploy.md](./v0/deploy.md) | Render, Vercel, env |

## Nâng version (v0 → v1)

1. Copy `v0/` → `v1/`, sửa trong `v1/` only.
2. Ghi changelog ngắn đầu `v1/AGENTS.md`.
3. Cập nhật `CURRENT_VERSION` → `v1`.
4. Cập nhật root [AGENTS.md](../AGENTS.md) nếu cần.

**Không sửa `v0/`** sau khi ship `v1`.

## Cursor

Rule always-on: [.cursor/rules/synthnote.mdc](../.cursor/rules/synthnote.mdc)
