"""Chunk + embed transcript segments into lecture_chunks (Gói 2 — tasks 2.1–2.3).

Chunk strategy: merge consecutive STT segments (whole segments only) until
transcript_chunk_size; overlap via trailing segments from the previous window.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass

from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.embedding_service import embed_documents, embedding_to_pgvector
from src.services.material_index_service import _create_index_job, _update_index_job

logger = logging.getLogger(__name__)


@dataclass
class SegmentRow:
    segment_id: str
    recording_id: str
    segment_index: int
    start_time: float
    end_time: float
    text: str


@dataclass
class TranscriptChunkDraft:
    recording_id: str
    chunk_index: int
    content: str
    start_time: float
    end_time: float
    segment_indices: list[int]
    first_segment_id: str | None


def fetch_lecture_segments(lecture_id: str, user_id: str) -> list[SegmentRow]:
    """Load transcript segments ordered by recording sort_order and segment_index."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT ts.id, ts.recording_id, ts.segment_index,
                   ts.start_time, ts.end_time, ts.text
            FROM public.transcript_segments ts
            JOIN public.recordings r ON ts.recording_id = r.id
            JOIN public.lectures l ON r.lecture_id = l.id
            WHERE l.id = %s AND l.user_id = %s
            ORDER BY r.sort_order ASC, ts.segment_index ASC;
            """,
            (lecture_id, user_id),
        )
        rows = cur.fetchall()

    segments: list[SegmentRow] = []
    for row in rows:
        text = (row[5] or "").strip()
        if not text:
            continue
        segments.append(
            SegmentRow(
                segment_id=str(row[0]),
                recording_id=str(row[1]),
                segment_index=int(row[2]),
                start_time=float(row[3]),
                end_time=float(row[4]),
                text=text,
            )
        )
    return segments


def chunk_transcript_segments(segments: list[SegmentRow]) -> list[TranscriptChunkDraft]:
    """Merge consecutive segments into chunks without splitting mid-segment."""
    if not segments:
        return []

    settings = get_settings()
    max_size = settings.transcript_chunk_size
    overlap = settings.transcript_chunk_overlap

    chunks: list[TranscriptChunkDraft] = []
    i = 0
    chunk_index = 0

    while i < len(segments):
        window: list[SegmentRow] = []
        size = 0
        j = i
        while j < len(segments):
            seg_text = segments[j].text
            added = len(seg_text) + (1 if window else 0)
            if window and size + added > max_size:
                break
            window.append(segments[j])
            size += added
            j += 1

        if not window:
            i += 1
            continue

        content = " ".join(seg.text for seg in window)
        chunks.append(
            TranscriptChunkDraft(
                recording_id=window[0].recording_id,
                chunk_index=chunk_index,
                content=content,
                start_time=window[0].start_time,
                end_time=window[-1].end_time,
                segment_indices=[seg.segment_index for seg in window],
                first_segment_id=window[0].segment_id,
            )
        )
        chunk_index += 1

        if j >= len(segments):
            break

        overlap_chars = 0
        overlap_count = 0
        k = len(window) - 1
        while k >= 0 and overlap_chars < overlap:
            overlap_chars += len(window[k].text) + 1
            overlap_count += 1
            k -= 1

        next_i = j - overlap_count
        if next_i <= i:
            next_i = j
        i = next_i

    return chunks


def _estimate_embed_tokens(texts: list[str]) -> int:
    return sum(max(1, len(text.split())) for text in texts)


def _delete_transcript_chunks(lecture_id: str) -> None:
    with get_db_cursor() as cur:
        cur.execute(
            """
            DELETE FROM public.lecture_chunks
            WHERE lecture_id = %s AND source = 'transcript';
            """,
            (lecture_id,),
        )


def _insert_transcript_chunks(
    *,
    lecture_id: str,
    job_id: str,
    drafts: list[TranscriptChunkDraft],
    embeddings: list[list[float]],
) -> None:
    with get_db_cursor() as cur:
        for draft, embedding in zip(drafts, embeddings, strict=True):
            metadata = {
                "start_time": draft.start_time,
                "end_time": draft.end_time,
                "segment_indices": draft.segment_indices,
            }
            cur.execute(
                """
                INSERT INTO public.lecture_chunks (
                    lecture_id,
                    index_job_id,
                    source,
                    recording_id,
                    transcript_segment_id,
                    chunk_index,
                    content,
                    start_time,
                    end_time,
                    metadata,
                    embedding
                )
                VALUES (%s, %s, 'transcript', %s, %s, %s, %s, %s, %s, %s::jsonb, %s::vector);
                """,
                (
                    lecture_id,
                    job_id,
                    draft.recording_id,
                    draft.first_segment_id,
                    draft.chunk_index,
                    draft.content,
                    draft.start_time,
                    draft.end_time,
                    json.dumps(metadata),
                    embedding_to_pgvector(embedding),
                ),
            )


def index_lecture_transcript_core(
    lecture_id: str,
    user_id: str,
    job_id: str,
) -> tuple[int, int]:
    """Chunk + embed transcript segments. Returns (chunk_count, tokens_input)."""
    segments = fetch_lecture_segments(lecture_id, user_id)
    if not segments:
        return 0, 0

    drafts = chunk_transcript_segments(segments)
    if not drafts:
        return 0, 0

    texts = [d.content for d in drafts]
    embeddings = embed_documents(texts)
    if len(embeddings) != len(drafts):
        raise RuntimeError("Số lượng embedding không khớp số chunk transcript.")

    _delete_transcript_chunks(lecture_id)
    _insert_transcript_chunks(
        lecture_id=lecture_id,
        job_id=job_id,
        drafts=drafts,
        embeddings=embeddings,
    )

    tokens_input = _estimate_embed_tokens(texts)
    logger.info(
        "Index transcript lecture %s hoàn tất: %d chunks (job=%s).",
        lecture_id,
        len(drafts),
        job_id,
    )
    return len(drafts), tokens_input


def process_transcript_index_job(job_id: str, lecture_id: str, user_id: str) -> None:
    """Worker index transcript only — lecture_index_jobs lifecycle."""
    logger.info("Bắt đầu transcript index job %s cho lecture %s", job_id, lecture_id)
    _update_index_job(job_id, status="processing")

    try:
        chunk_count, tokens_input = index_lecture_transcript_core(lecture_id, user_id, job_id)
        if chunk_count == 0:
            _update_index_job(
                job_id,
                status="completed",
                chunk_count=0,
                tokens_input=0,
                error_message="Không có transcript segments để index.",
            )
            return

        _update_index_job(
            job_id,
            status="completed",
            chunk_count=chunk_count,
            tokens_input=tokens_input,
        )
    except Exception as exc:
        logger.error("Transcript index job %s thất bại: %s", job_id, exc)
        _update_index_job(job_id, status="failed", error_message=str(exc))


def all_recordings_stt_completed(lecture_id: str) -> bool:
    """True when lecture has recordings and every one has status='completed'."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'completed')
            FROM public.recordings
            WHERE lecture_id = %s;
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    if not row or row[0] == 0:
        return False
    return row[0] == row[1]


def has_active_index_job(lecture_id: str) -> bool:
    """True if a queued or processing index job exists for the lecture."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1
                FROM public.lecture_index_jobs
                WHERE lecture_id = %s
                  AND status IN ('queued', 'processing')
            );
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    return bool(row and row[0])


def delete_transcript_chunks_for_recording(recording_id: str) -> None:
    """Remove RAG chunks tied to a recording before the recording row is deleted."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            DELETE FROM public.lecture_chunks
            WHERE recording_id = %s AND source = 'transcript';
            """,
            (recording_id,),
        )


def lecture_has_stt_in_progress(lecture_id: str) -> bool:
    """True when any recording is queued or actively being transcribed."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT EXISTS (
                SELECT 1
                FROM public.recordings
                WHERE lecture_id = %s
                  AND status IN ('stt_queued', 'stt_processing', 'processing')
            );
            """,
            (lecture_id,),
        )
        row = cur.fetchone()
    return bool(row and row[0])


def reindex_lecture_transcript(lecture_id: str, user_id: str) -> None:
    """Rebuild or clear transcript RAG chunks from current segments (e.g. after reorder/delete)."""
    if has_active_index_job(lecture_id):
        logger.info(
            "Skip transcript reindex for lecture %s — index job already active.",
            lecture_id,
        )
        return

    segments = fetch_lecture_segments(lecture_id, user_id)
    if not segments:
        _delete_transcript_chunks(lecture_id)
        logger.info(
            "Cleared transcript chunks for lecture %s — no segments remain.",
            lecture_id,
        )
        return

    job_id = _create_index_job(lecture_id)
    process_transcript_index_job(job_id, lecture_id, user_id)


def reindex_lecture_transcript_after_recording_removed(lecture_id: str, user_id: str) -> None:
    """Rebuild or clear transcript chunks after a recording is deleted."""
    reindex_lecture_transcript(lecture_id, user_id)


def maybe_queue_transcript_index_after_stt(recording_id: str, user_id: str) -> None:
    """After STT success: auto-index transcript when all recordings are completed."""
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT r.lecture_id
            FROM public.recordings r
            JOIN public.lectures l ON r.lecture_id = l.id
            WHERE r.id = %s AND l.user_id = %s;
            """,
            (recording_id, user_id),
        )
        row = cur.fetchone()
    if not row:
        return

    lecture_id = str(row[0])
    if not all_recordings_stt_completed(lecture_id):
        logger.info(
            "Skip auto transcript index for lecture %s — not all recordings completed.",
            lecture_id,
        )
        return

    if has_active_index_job(lecture_id):
        logger.info(
            "Skip auto transcript index for lecture %s — index job already active.",
            lecture_id,
        )
        return

    job_id = _create_index_job(lecture_id)
    process_transcript_index_job(job_id, lecture_id, user_id)
