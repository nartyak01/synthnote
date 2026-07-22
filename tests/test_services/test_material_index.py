from src.services.material_index_service import chunk_material_text, _estimate_embed_tokens


def test_chunk_material_text_splits_long_text():
    text = "Đoạn một. " * 200
    chunks = chunk_material_text(text)
    assert len(chunks) > 1
    assert all(chunk.strip() for chunk in chunks)


def test_estimate_embed_tokens():
    assert _estimate_embed_tokens(["hello world", "foo bar baz"]) == 5
