# Storage & Auth rules v0

**Platform:** Supabase Auth + Supabase Storage

---

## Supabase Auth (US-01)

- FE: `frontend/lib/supabase.ts`
- BE: verify JWT → `sub` = `user_id` on `lectures`

---

## Supabase Storage (US-02)

### Bucket

- `lectures` (private)

### Path (v2)

```text
lectures/{user_id}/{lecture_id}/{recording_id}.{ext}
```

### Upload flow

```text
1. POST /lectures → lecture_id (title)
2. FE upload file → Storage path above
3. POST /lectures/{id}/recordings { storage_path, file_name, sort_order }
4. (Optional) User dừng — upload-only
5. POST /lectures/{id}/transcribe → STT ([pipeline.md](./pipeline.md))
```

---

## RLS

- Storage: user folder `{user_id}/`
- BE STT: `SUPABASE_SERVICE_KEY` read object

---

## Liên kết

- [INPUT.md](./INPUT.md) — MIME validation
- [database.md](./database.md) — schema v2
