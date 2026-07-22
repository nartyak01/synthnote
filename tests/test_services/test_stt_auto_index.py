from unittest.mock import MagicMock, patch

from src.services.stt import transcribe_recording


@patch("src.services.stt.maybe_queue_transcript_index_after_stt")
@patch("src.services.stt.transcribe_audio_file")
@patch("src.services.stt._download_recording_audio")
@patch("src.services.stt.get_db_cursor")
@patch("src.services.stt.os.path.exists", return_value=False)
def test_transcribe_recording_queues_index_after_success(
    mock_exists,
    mock_get_db_cursor,
    mock_download,
    mock_transcribe,
    mock_maybe_queue,
):
    mock_download.return_value = "/tmp/audio.mp3"
    mock_transcribe.return_value = {
        "segments": [{"start_time": 0.0, "end_time": 3.0, "text": "Hello"}],
        "metadata": {"language": "vi"},
        "full_text": "Hello",
    }

    mock_cursor = MagicMock()
    mock_cursor.fetchone.side_effect = [
        ("path/audio.mp3", "audio.mp3"),
        (None,),
    ]
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    transcribe_recording("recording-id", "user-id")

    mock_maybe_queue.assert_called_once_with("recording-id", "user-id")


@patch("src.services.stt.maybe_queue_transcript_index_after_stt")
@patch("src.services.stt.get_db_cursor")
def test_transcribe_recording_skips_index_on_failure(
    mock_get_db_cursor,
    mock_maybe_queue,
):
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = None
    mock_get_db_cursor.return_value.__enter__ = MagicMock(return_value=mock_cursor)
    mock_get_db_cursor.return_value.__exit__ = MagicMock(return_value=False)

    transcribe_recording("recording-id", "user-id")

    mock_maybe_queue.assert_not_called()
