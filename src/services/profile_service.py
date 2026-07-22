from typing import Optional, Tuple
from uuid import UUID

from fastapi import HTTPException, status

from src.models.schemas import ProfileResponse, ProfileUpdateRequest


def derive_display_name(email: str) -> str:
    """Suy ra tên hiển thị mặc định từ phần trước @ của email."""
    raw = email.split("@")[0].strip() if email else ""
    if not raw:
        return "Bạn"
    return raw[0].upper() + raw[1:]


def row_to_profile(row: Tuple, email: str) -> ProfileResponse:
    return ProfileResponse(
        id=row[0],
        email=email,
        display_name=row[1],
        plan=row[2],
        created_at=row[3],
    )


def _select_profile(cur, user_id: str) -> Optional[Tuple]:
    cur.execute(
        """
        SELECT id, display_name, plan, created_at
        FROM public.profiles
        WHERE id = %s;
        """,
        (user_id,),
    )
    return cur.fetchone()


def create_profile(cur, user_id: str, email: str) -> None:
    """Tạo profile mới với giá trị mặc định (idempotent)."""
    cur.execute(
        """
        INSERT INTO public.profiles (id, display_name, plan)
        VALUES (%s, %s, 'free')
        ON CONFLICT (id) DO NOTHING;
        """,
        (user_id, derive_display_name(email)),
    )


def get_or_create_profile(cur, user_id: str, email: str) -> ProfileResponse:
    row = _select_profile(cur, user_id)
    if not row:
        create_profile(cur, user_id, email)
        row = _select_profile(cur, user_id)
    if not row:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Không thể tạo hoặc đọc profile",
        )
    return row_to_profile(row, email)


def update_profile(cur, user_id: str, payload: ProfileUpdateRequest, email: str) -> ProfileResponse:
    sets = []
    params = []
    if payload.display_name is not None:
        display_name = payload.display_name.strip() or None
        sets.append("display_name = %s")
        params.append(display_name)
    if payload.plan is not None:
        sets.append("plan = %s")
        params.append(payload.plan)

    params.append(user_id)
    cur.execute(
        f"""
        UPDATE public.profiles
        SET {", ".join(sets)}
        WHERE id = %s
        RETURNING id, display_name, plan, created_at;
        """,
        params,
    )
    row = cur.fetchone()
    if not row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy profile")
    return row_to_profile(row, email)
