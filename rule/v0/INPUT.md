# Input v0 — file ghi âm MVP

**Phase 2 (out of scope):** video MP4/WebM + ffmpeg extract audio.

---

## Chấp nhận (MVP)

| Extension | MIME (gợi ý) |
|-----------|----------------|
| `.mp3` | `audio/mpeg` |
| `.wav` | `audio/wav`, `audio/x-wav` |
| `.m4a` | `audio/mp4`, `audio/x-m4a` |

## Từ chối (MVP)

- `video/*`, `.mp4` (video container), `.webm`, `.mov`
- BE trả **415 Unsupported Media Type** + message tiếng Việt

---

## Validation

| Layer | Rule |
|-------|------|
| **FE** | `accept="audio/*"` hoặc liệt kê `.mp3,.wav,.m4a`; copy UI: "Tải file ghi âm" |
| **BE** | Kiểm tra MIME + extension trước khi ghi metadata; policy Storage bucket |
| **Pipeline** | STT nhận file audio trực tiếp — **không** ffmpeg trong MVP |

---

## Pilot / demo

- Demo 17/06: file **2–5 phút** audio (PRD `MVP_DEMO.md`).
- File 2–4h: async job + giới hạn pilot (PRD rủi ro).

---

## Storage path (Supabase)

```text
lectures/{user_id}/{lecture_id}/{recording_id}.{ext}
```

Flow: tạo `lecture` trước → upload recording → POST metadata. Xem [storage-auth.md](./storage-auth.md).
