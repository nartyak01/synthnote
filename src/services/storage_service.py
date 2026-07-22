"""Supabase Storage helpers."""

import logging

import httpx

from src.config import get_settings

logger = logging.getLogger(__name__)

BUCKET = "lectures"


def _storage_headers() -> dict[str, str]:
    settings = get_settings()
    return {
        "Authorization": f"Bearer {settings.supabase_service_key}",
        "apikey": settings.supabase_service_key,
    }


async def delete_storage_object(storage_path: str) -> None:
    """Xóa một object trong bucket lectures. Bỏ qua lỗi 404."""
    if not storage_path:
        return

    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        logger.warning("Supabase chưa cấu hình — bỏ qua xóa storage: %s", storage_path)
        return

    url = f"{settings.supabase_url}/storage/v1/object/{BUCKET}/{storage_path}"
    async with httpx.AsyncClient() as client:
        try:
            response = await client.delete(url, headers=_storage_headers())
            if response.status_code not in (200, 204, 404):
                logger.warning(
                    "Không thể xóa storage object %s: status=%s body=%s",
                    storage_path,
                    response.status_code,
                    response.text,
                )
        except httpx.RequestError as exc:
            logger.warning("Lỗi kết nối khi xóa storage object %s: %s", storage_path, exc)


async def upload_storage_object(
    storage_path: str,
    content: bytes,
    content_type: str,
) -> None:
    """Upload bytes lên Supabase Storage bucket lectures."""
    settings = get_settings()
    if not settings.supabase_url or not settings.supabase_service_key:
        raise RuntimeError("Supabase configuration is missing in backend settings")

    headers = {
        **_storage_headers(),
        "Content-Type": content_type,
    }
    url = f"{settings.supabase_url}/storage/v1/object/{BUCKET}/{storage_path}"

    async with httpx.AsyncClient() as client:
        response = await client.post(url, headers=headers, content=content)
        if response.status_code != 200:
            try:
                err_json = response.json()
                err_msg = err_json.get("error") or err_json.get("message") or "Upload to Supabase Storage failed"
            except Exception:
                err_msg = response.text or "Upload failed"
            raise RuntimeError(err_msg)
