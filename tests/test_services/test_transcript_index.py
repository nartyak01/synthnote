from unittest.mock import MagicMock, patch

import pytest

from src.services.transcript_index_service import (
    SegmentRow,
    all_recordings_stt_completed,
    chunk_transcript_segments,
    has_active_index_job,
    index_lecture_transcript_core,
    maybe_queue_transcript_index_after_stt,
)


def _seg(
    idx: int,
    text: str,
    recording_id: str = "rec-1",
    segment_id: str | None = None,
) -> SegmentRow:
    return SegmentRow(
        segment_id=segment_id or f"seg-{idx}",
        recording_id=recording_id,
        segment_index=idx,
        start_time=float(idx * 10),
        end_time=float(idx * 10 + 9),
        text=text,
    )


def test_chunk_transcript_segments_empty():
    assert chunk_transcript_segments([]) == []


def test_chunk_transcript_segments_merges_small_segments():
    segments = [_seg(0, "Hello world"), _seg(1, "How are you")]
    chunks = chunk_transcript_segments(segments)
    assert len(chunks) == 1
    assert chunks[0].content == "Hello world How are you"
    assert chunks[0].start_time == 0.0
    assert chunks[0].end_time == 19.0
    assert chunks[0].segment_indices == [0, 1]


def test_chunk_transcript_segments_splits_when_exceeding_size():
    long_text = "word " * 200
    segments = [_seg(0, long_text.strip()), _seg(1, "tail segment")]
    chunks = chunk_transcript_segments(segments)
    assert len(chunks) >= 2


@patch("src.services.transcript_index_service.get_settings")
def test_chunk_transcript_segments_overlap(mock_settings):
    mock_settings.return_value.transcript_chunk_size = 30
    mock_settings.return_value.transcript_chunk_overlap = 10

    segments = [
        _seg(0, "aaaa bbbb cccc dddd"),
        _seg(1, "eeee ffff gggg hhhh"),
        _seg(2, "iiii jjjj kkkk llll"),
    ]
    chunks = chunk_transcript_segments(segments)
    assert len(chunks) >= 2


@patch("src.services.transcript_index_service._insert_transcript_chunks")
@patch("src.services.transcript_index_service._delete_transcript_chunks")
@patch("src.services.transcript_index_service.embed_documents")
@patch("src.services.transcript_index_service.fetch_lecture_segments")
def test_index_lecture_transcript_core(
    mock_fetch,
    mock_embed,
    mock_delete,
    mock_insert,
):
    mock_fetch.return_value = [_seg(0, "Machine learning basics")]
    mock_embed.return_value = [[0.1, 0.2]]

    count, tokens = index_lecture_transcript_core("lecture-id", "user-id", "job-id")

    assert count == 1
    assert tokens >= 1
    mock_delete.assert_called_once_with("lecture-id")
    mock_insert.assert_called_once()


@patch("src.services.transcript_index_service.fetch_lecture_segments")
def test_index_lecture_transcript_core_empty(mock_fetch):
    mock_fetch.return_value = []
    count, tokens = index_lecture_transcript_core("lecture-id", "user-id", "job-id")
    assert count == 0
    assert tokens == 0


@patch("src.services.transcript_index_service.get_db_cursor")
def test_all_recordings_stt_completed(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = (2, 2)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    assert all_recordings_stt_completed("lecture-id") is True


@patch("src.services.transcript_index_service.get_db_cursor")
def test_all_recordings_stt_not_completed(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = (2, 1)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    assert all_recordings_stt_completed("lecture-id") is False


@patch("src.services.transcript_index_service.get_db_cursor")
def test_has_active_index_job(mock_get_db_cursor):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = (True,)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    assert has_active_index_job("lecture-id") is True


@patch("src.services.transcript_index_service.process_transcript_index_job")
@patch("src.services.transcript_index_service._create_index_job")
@patch("src.services.transcript_index_service.has_active_index_job", return_value=False)
@patch("src.services.transcript_index_service.all_recordings_stt_completed", return_value=True)
@patch("src.services.transcript_index_service.get_db_cursor")
def test_maybe_queue_transcript_index_after_stt(
    mock_get_db_cursor,
    mock_all_completed,
    mock_has_active,
    mock_create_job,
    mock_process,
):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = ("lecture-id",)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)
    mock_create_job.return_value = "job-id"

    maybe_queue_transcript_index_after_stt("recording-id", "user-id")

    mock_create_job.assert_called_once_with("lecture-id")
    mock_process.assert_called_once_with("job-id", "lecture-id", "user-id")


@patch("src.services.transcript_index_service.process_transcript_index_job")
@patch("src.services.transcript_index_service.all_recordings_stt_completed", return_value=False)
@patch("src.services.transcript_index_service.get_db_cursor")
def test_maybe_queue_skips_when_not_all_completed(
    mock_get_db_cursor,
    mock_all_completed,
    mock_process,
):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = ("lecture-id",)
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    maybe_queue_transcript_index_after_stt("recording-id", "user-id")

    mock_process.assert_not_called()
