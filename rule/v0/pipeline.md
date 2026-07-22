# Pipeline rules v0

**Path:** `src/services/` · **Schema:** v2

---

## Tách luồng

| Luồng | Mô tả | Async |
|-------|--------|-------|
| **A — Create lecture** | `POST /lectures` — title only | Sync |
| **B — Upload recording** | Storage + `recordings` row | Sync (vài giây) |
| **C — STT** | Per recording → `transcript_segments` | **Async** |
| **D — LLM generate** | Summary, notes (lecture-level) | **Async** — sau C |
| **E — Quiz** | `lecture_quizzes` row mới | **Async** — sau transcript |
| **F — Q&A** | On-demand chat | Per message |
| **G — RAG index** | `lecture_index_jobs` → chunks | Async — tuần 4 |

**Upload-only:** dừng sau B — không gọi C.

**STT chỉ khi user bấm Transcribe** — không auto sau upload.

---

## Luồng chuẩn

```text
POST /lectures
  → POST /lectures/{id}/recordings (uploaded)
  → POST /lectures/{id}/transcribe
       → recordings: stt_* → completed
       → INSERT transcript_segments
  → POST /lectures/{id}/generate
       → INSERT lecture_summaries, lecture_notes (write once)
  → POST /lectures/{id}/quizzes (tuần 4)
  → POST /lectures/{id}/chat
```

---

## Status: `recordings.status`

```text
pending → uploading → uploaded
  → stt_queued → stt_processing → completed
  └→ failed
```

**Không** `lectures.status` — UI badge derive từ recordings / artifacts.

---

## STT (O1) — Owner H

- `src/services/stt.py`
- BE đọc audio từ Storage (service role)
- Persist segments → `transcript_segments` (không json trên `recordings`)
- Update `recordings.tokens_*`, `stt_provider`, `duration_sec`

Handoff segment format:

```json
{
  "segments": [
    { "start_time": 0.0, "end_time": 3.0, "text": "..." }
  ],
  "language": "vi",
  "duration_sec": 1234
}
```

---

## LLM (O2–O5) — H + K

- Input: merged `transcript_segments` for lecture (ORDER BY recording.sort_order, segment_index)
- Output tables: `lecture_summaries`, `lecture_notes`, `lecture_quizzes`, `lecture_concept_maps`
- **Ghi 1 lần** khi job xong — không stream-update row

---

## Không làm

- STT sync trong HTTP với file dài
- ffmpeg / video (phase 2)
- Gộp transcript + summary vào 1 bảng `lecture_artifacts`
