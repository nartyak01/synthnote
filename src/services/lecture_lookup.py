from typing import Optional, Tuple

from src.models.schemas import LectureResponse

LECTURE_ROW_SQL = """
    SELECT id, user_id, title, slug, created_at, updated_at
    FROM public.lectures
    WHERE user_id = %s AND (slug = %s OR id::text = %s)
    LIMIT 1;
"""


def resolve_lecture_id(cur, lecture_ref: str, user_id: str) -> Optional[str]:
    """Resolve uuid hoặc slug thành lecture id (uuid string)."""
    cur.execute(LECTURE_ROW_SQL, (user_id, lecture_ref, lecture_ref))
    row = cur.fetchone()
    return str(row[0]) if row else None


def resolve_lecture_row(cur, lecture_ref: str, user_id: str) -> Optional[Tuple]:
    cur.execute(LECTURE_ROW_SQL, (user_id, lecture_ref, lecture_ref))
    return cur.fetchone()


def lecture_row_to_response(row: Tuple) -> LectureResponse:
    return LectureResponse(
        id=row[0],
        user_id=row[1],
        title=row[2],
        slug=row[3],
        created_at=row[4],
        updated_at=row[5],
    )
