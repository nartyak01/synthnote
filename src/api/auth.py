import logging
from typing import TypedDict

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
import httpx
from src.config import get_settings

logger = logging.getLogger(__name__)

# Khởi tạo HTTPBearer schema
security = HTTPBearer()


class CurrentUser(TypedDict):
    id: str
    email: str


async def _fetch_supabase_user(token: str) -> dict:
    settings = get_settings()

    if not settings.supabase_url or not settings.supabase_service_key:
        logger.error("Supabase config (URL hoặc Service Key) chưa được cấu hình!")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Supabase configuration is missing in backend settings",
        )

    headers = {
        "Authorization": f"Bearer {token}",
        "apikey": settings.supabase_service_key,
    }

    async with httpx.AsyncClient() as client:
        try:
            response = await client.get(
                f"{settings.supabase_url}/auth/v1/user",
                headers=headers,
            )
            if response.status_code != 200:
                logger.warning("Xác thực token thất bại: Token không hợp lệ hoặc đã hết hạn.")
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid or expired token",
                )

            user_data = response.json()
            user_id = user_data.get("id")
            if not user_id:
                logger.error("Response từ Supabase Auth không chứa id người dùng.")
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="User ID not found in token validation response",
                )
            return user_data

        except httpx.RequestError as exc:
            logger.error(f"Lỗi kết nối tới Supabase Auth: {exc}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=f"Authentication service unavailable: {exc}",
            )


async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security),
) -> CurrentUser:
    """Dependency xác thực JWT và trả về id + email."""
    user_data = await _fetch_supabase_user(credentials.credentials)
    return {
        "id": user_data["id"],
        "email": user_data.get("email") or "",
    }


async def get_current_user_id(credentials: HTTPAuthorizationCredentials = Depends(security)) -> str:
    """Dependency xác thực token JWT của Supabase và trả về user_id."""
    user_data = await _fetch_supabase_user(credentials.credentials)
    return user_data["id"]
