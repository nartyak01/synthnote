from unittest.mock import patch

from src.services.transcript_index_service import (
    delete_transcript_chunks_for_recording,
    lecture_has_stt_in_progress,
    reindex_lecture_transcript,
    reindex_lecture_transcript_after_recording_removed,
)


@patch("src.services.transcript_index_service.process_transcript_index_job")
@patch("src.services.transcript_index_service._create_index_job", return_value="job-1")
@patch("src.services.transcript_index_service.fetch_lecture_segments")
@patch("src.services.transcript_index_service.has_active_index_job", return_value=False)
def test_reindex_after_recording_delete_rebuilds_when_segments_remain(
    mock_active, mock_fetch, mock_create_job, mock_process
):
    mock_fetch.return_value = [object()]

    reindex_lecture_transcript("lecture-1", "user-1")

    mock_create_job.assert_called_once_with("lecture-1")
    mock_process.assert_called_once_with("job-1", "lecture-1", "user-1")


@patch("src.services.transcript_index_service._delete_transcript_chunks")
@patch("src.services.transcript_index_service.fetch_lecture_segments", return_value=[])
@patch("src.services.transcript_index_service.has_active_index_job", return_value=False)
def test_reindex_after_recording_delete_clears_chunks_when_no_segments(
    mock_active, mock_fetch, mock_delete_all
):
    reindex_lecture_transcript_after_recording_removed("lecture-1", "user-1")

    mock_delete_all.assert_called_once_with("lecture-1")


@patch("src.services.transcript_index_service.get_db_cursor")
def test_lecture_has_stt_in_progress(mock_db):
    mock_cursor = mock_db.return_value.__enter__.return_value
    mock_cursor.fetchone.return_value = (True,)

    assert lecture_has_stt_in_progress("lecture-1") is True


@patch("src.services.transcript_index_service.get_db_cursor")
def test_delete_transcript_chunks_for_recording(mock_db):
    mock_cursor = mock_db.return_value.__enter__.return_value

    delete_transcript_chunks_for_recording("rec-1")

    mock_cursor.execute.assert_called_once()
    sql, params = mock_cursor.execute.call_args.args
    assert "DELETE FROM public.lecture_chunks" in sql
    assert params == ("rec-1",)
