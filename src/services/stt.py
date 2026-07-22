import logging
import os
import tempfile

import httpx

from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.stt_service import transcribe_audio_file

logger = logging.getLogger(__name__)


def _download_recording_audio(storage_path: str) -> str:
    """Tải file ghi âm từ Supabase Storage về file tạm."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise RuntimeError("Supabase configuration is missing in backend settings")

    headers = {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
    }
    url = f"{settings.supabase_url}/storage/v1/object/authenticated/lectures/{storage_path}"
    suffix = os.path.splitext(storage_path)[1] or ".mp3"

    with httpx.Client(timeout=120.0) as client:
        response = client.get(url, headers=headers)
        response.raise_for_status()
        with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as temp_file:
            temp_file.write(response.content)
            return temp_file.name


def transcribe_recording(recording_id: str, user_id: str):
    """Tiến trình chạy ngầm thực hiện STT cho một bản ghi âm."""
    logger.info("Bắt đầu xử lý STT cho recording %s của user %s", recording_id, user_id)

    with get_db_cursor() as cur:
        cur.execute(
            """
            UPDATE public.recordings r
            SET status = 'stt_processing'
            FROM public.lectures l
            WHERE r.lecture_id = l.id AND r.id = %s AND l.user_id = %s
            RETURNING r.storage_path, r.file_name;
            """,
            (recording_id, user_id),
        )
        row = cur.fetchone()
        if not row:
            logger.error(
                "Không tìm thấy recording %s hoặc không thuộc về user %s",
                recording_id,
                user_id,
            )
            return

    storage_path, file_name = row[0], row[1]
    temp_file_path = None

    try:
        temp_file_path = _download_recording_audio(storage_path)
        result = transcribe_audio_file(temp_file_path, filename=file_name)
        segments = result.get("segments", [])
        metadata = result.get("metadata", {})
        full_text = result.get("full_text", "")

        duration_sec = int(segments[-1]["end_time"]) if segments else None
        tokens_input = len(full_text.split())
        tokens_output = sum(len(seg.get("text", "").split()) for seg in segments)
        language = metadata.get("language", "unknown")
        provider = "whisper_remote"

        with get_db_cursor() as cur:
            for idx, seg in enumerate(segments):
                cur.execute(
                    """
                    INSERT INTO public.transcript_segments (recording_id, segment_index, start_time, end_time, text)
                    VALUES (%s, %s, %s, %s, %s)
                    ON CONFLICT (recording_id, segment_index) DO UPDATE
                    SET start_time = EXCLUDED.start_time,
                        end_time = EXCLUDED.end_time,
                        text = EXCLUDED.text;
                    """,
                    (
                        recording_id,
                        idx,
                        seg["start_time"],
                        seg["end_time"],
                        seg["text"],
                    ),
                )

            cur.execute(
                "SELECT duration_sec FROM public.recordings WHERE id = %s;",
                (recording_id,),
            )
            existing_dur = cur.fetchone()
            dur_to_save = (
                existing_dur[0]
                if existing_dur and existing_dur[0] is not None and existing_dur[0] > 0
                else duration_sec
            )

            cur.execute(
                """
                UPDATE public.recordings
                SET status = 'completed',
                    duration_sec = %s,
                    stt_provider = %s,
                    tokens_input = %s,
                    tokens_output = %s
                WHERE id = %s;
                """,
                (dur_to_save, f"{provider}/{language}", tokens_input, tokens_output, recording_id),
            )

        logger.info("Xử lý STT cho recording %s hoàn tất thành công.", recording_id)
        from src.services.transcript_index_service import maybe_queue_transcript_index_after_stt

        maybe_queue_transcript_index_after_stt(recording_id, user_id)

    except Exception as e:
        logger.error("Lỗi khi xử lý STT cho recording %s: %s", recording_id, e)
        with get_db_cursor() as cur:
            cur.execute(
                """
                UPDATE public.recordings
                SET status = 'failed',
                    error_message = %s
                WHERE id = %s;
                """,
                (str(e), recording_id),
            )
    finally:
        if temp_file_path and os.path.exists(temp_file_path):
            os.remove(temp_file_path)
