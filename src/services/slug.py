import re
import unicodedata

SLUG_MAX_LEN = 60


def slugify_title(title: str, max_length: int = SLUG_MAX_LEN) -> str:
    """Chuyển tiêu đề thành slug URL-friendly (bỏ dấu tiếng Việt)."""
    normalized = unicodedata.normalize("NFKD", title.strip())
    ascii_text = "".join(c for c in normalized if not unicodedata.combining(c))
    slug = ascii_text.lower()
    slug = re.sub(r"[^\w\s-]", "", slug, flags=re.UNICODE)
    slug = re.sub(r"[\s_]+", "-", slug.strip())
    slug = re.sub(r"-+", "-", slug).strip("-")
    slug = slug[:max_length].rstrip("-")
    return slug or "bai-giang"


def ensure_unique_slug(cur, user_id: str, base_slug: str) -> str:
    """Đảm bảo slug duy nhất trong phạm vi user."""
    slug = base_slug
    suffix = 2
    while True:
        cur.execute(
            "SELECT 1 FROM public.lectures WHERE user_id = %s AND slug = %s;",
            (user_id, slug),
        )
        if not cur.fetchone():
            return slug
        tail = f"-{suffix}"
        slug = f"{base_slug[: SLUG_MAX_LEN - len(tail)]}{tail}"
        suffix += 1
