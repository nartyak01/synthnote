from src.services.slug import slugify_title


def test_slugify_vietnamese_title():
    assert slugify_title("Bài giảng Python Cơ Bản") == "bai-giang-python-co-ban"


def test_slugify_strips_special_chars():
    assert slugify_title("Toán cao cấp – Buổi 5") == "toan-cao-cap-buoi-5"


def test_slugify_empty_fallback():
    assert slugify_title("!!!") == "bai-giang"


def test_slugify_truncates_long_title():
    long_title = "a" * 100
    assert len(slugify_title(long_title)) <= 60
