# Database migrations — Synthnote

Migration SQL — chạy trên **Supabase SQL Editor** theo [SCHEMA.md](../SCHEMA.md).

## Quy tắc

1. **Không sửa** file migration đã apply — tạo file số mới.
2. Sau khi chạy: cập nhật trạng thái Applied trong `SCHEMA.md`.

## Trạng thái

| File | Schema | Notes |
|------|--------|-------|
| `001_v1_initial.sql` | 1.0 (deprecated) | **Không dùng** |
| **`001_v2_initial.sql`** | **2.0 (canonical)** | Apply trên project của bạn |
| `002_lecture_chunks_source.sql` | 2.1 | Chỉ khi v2 cũ thiếu cột source |
| `003_profiles_plan.sql` | profiles plan | Theo thứ tự |
| `004_lecture_chat_citations.sql` | chat citations | Theo thứ tự |

## Chạy

```text
001_v2_initial.sql
002_lecture_chunks_source.sql   # chỉ nếu cần
003_profiles_plan.sql
004_lecture_chat_citations.sql
```
