import json
import logging
import os

import httpx

from src.config import get_settings

logger = logging.getLogger(__name__)

_RESPONSE_LOG_LIMIT = 5000


def transcribe_audio_file(file_path: str, filename: str | None = None) -> dict:
    """Forward file audio tới STT service của Học."""
    settings = get_settings()
    base_url = (settings.stt_service_url or "").strip().rstrip("/")
    if not base_url:
        raise RuntimeError(
            "STT_SERVICE_URL chưa cấu hình. Backend chỉ forward STT tới server Học."
        )

    return _forward_transcribe(
        file_path,
        filename,
        base_url,
        settings.stt_request_timeout,
    )


def _forward_transcribe(
    file_path: str,
    filename: str | None,
    base_url: str,
    timeout_sec: int,
) -> dict:
    upload_name = filename or os.path.basename(file_path) or "recording.mp3"
    url = f"{base_url}/api/v1/transcribe"
    logger.info("Forward STT tới server Học: %s (file=%s)", url, upload_name)

    with open(file_path, "rb") as audio_file:
        with httpx.Client(timeout=float(timeout_sec)) as client:
            response = client.post(
                url,
                files={"file": (upload_name, audio_file, "application/octet-stream")},
            )

    if response.status_code != 200:
        detail = response.text[:500] if response.text else response.reason_phrase
        logger.error(
            "Server Học (STT) HTTP %s: %s",
            response.status_code,
            (response.text or response.reason_phrase)[:2000],
        )
        raise RuntimeError(
            f"Server Học (STT) trả về {response.status_code}: {detail}"
        )

    payload = response.json()
    if payload.get("status") != "success":
        logger.error(
            "Server Học (STT) thất bại: %s",
            json.dumps(payload, ensure_ascii=False)[:2000],
        )
        raise RuntimeError(f"Server Học (STT) thất bại: {payload}")

    logger.info(
        "Server Học (STT) response: status=%s language=%s segments=%d full_text_len=%d",
        payload.get("status"),
        payload.get("metadata", {}).get("language"),
        len(payload.get("segments") or []),
        len(payload.get("full_text") or ""),
    )
    logger.info(
        "Server Học (STT) response body: %s",
        json.dumps(payload, ensure_ascii=False)[:_RESPONSE_LOG_LIMIT],
    )
    return payload
