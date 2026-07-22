import json

from src.api.routes import _citations_to_db, _parse_stored_citations
from src.models.schemas import ChatCitationResponse


def test_parse_stored_citations_empty():
    assert _parse_stored_citations(None) == []
    assert _parse_stored_citations([]) == []


def test_citations_roundtrip_json():
    citations = [
        ChatCitationResponse(
            source_type="transcript",
            label="part1.mp3 · 01:05",
            recording_id="550e8400-e29b-41d4-a716-446655440000",
            start_time=65.0,
        ),
        ChatCitationResponse(
            source_type="material",
            label="slides.pdf",
            material_id="660e8400-e29b-41d4-a716-446655440000",
        ),
    ]
    raw = _citations_to_db(citations)
    assert raw is not None
    parsed = _parse_stored_citations(json.loads(raw))
    assert len(parsed) == 2
    assert parsed[0].label == "part1.mp3 · 01:05"
    assert parsed[1].label == "slides.pdf"
