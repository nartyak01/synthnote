from unittest.mock import patch

from src.services.hybrid_retrieval_service import HybridContext
from src.services.material_retrieval_service import RetrievedChunk
from src.services.qa_citation_service import build_qa_citations, filter_qa_citations_for_response
from src.utils.prompts import QA_NOT_FOUND_MESSAGE
from src.services.transcript_retrieval_service import TranscriptRetrievedChunk


def test_build_qa_citations_deduplicates_transcript_and_material():
    ctx = HybridContext(
        transcript_chunks=[
            TranscriptRetrievedChunk(
                chunk_id="t1",
                content="Gradient descent",
                recording_id="rec-1",
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata={"start_time": 65.0, "end_time": 80.0},
            ),
            TranscriptRetrievedChunk(
                chunk_id="t2",
                content="Duplicate time",
                recording_id="rec-1",
                chunk_index=1,
                distance=0.2,
                score=0.8,
                metadata={"start_time": 65.0, "end_time": 90.0},
            ),
        ],
        material_chunks=[
            RetrievedChunk(
                chunk_id="m1",
                content="PDF chunk",
                material_id="mat-1",
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata={"file_name": "slides.pdf"},
            ),
        ],
    )

    with patch(
        "src.services.qa_citation_service._recording_labels",
        return_value={"rec-1": "part1.mp3"},
    ), patch(
        "src.services.qa_citation_service._material_labels",
        return_value={"mat-1": "slides.pdf"},
    ):
        citations = build_qa_citations(ctx, "lecture-1")

    assert len(citations) == 2
    assert citations[0]["source_type"] == "transcript"
    assert citations[0]["label"] == "part1.mp3 · 01:05"
    assert citations[0]["start_time"] == 65.0
    assert citations[1]["source_type"] == "material"
    assert citations[1]["label"] == "slides.pdf"


def test_build_qa_citations_deduplicates_material_by_file():
    ctx = HybridContext(
        transcript_chunks=[],
        material_chunks=[
            RetrievedChunk(
                chunk_id="m1",
                content="Chunk A",
                material_id="mat-1",
                chunk_index=0,
                distance=0.1,
                score=0.9,
                metadata={"file_name": "slides.pdf"},
            ),
            RetrievedChunk(
                chunk_id="m2",
                content="Chunk B",
                material_id="mat-1",
                chunk_index=1,
                distance=0.2,
                score=0.8,
                metadata={"file_name": "slides.pdf"},
            ),
        ],
    )

    with patch(
        "src.services.qa_citation_service._material_labels",
        return_value={"mat-1": "slides.pdf"},
    ):
        citations = build_qa_citations(ctx, "lecture-1")

    assert len(citations) == 1
    assert citations[0]["source_type"] == "material"
    assert citations[0]["label"] == "slides.pdf"


def test_filter_qa_citations_for_response_hides_on_not_found():
    citations = [{"source_type": "transcript", "label": "a.mp3 · 01:00"}]
    assert filter_qa_citations_for_response(QA_NOT_FOUND_MESSAGE, citations) == []
    assert filter_qa_citations_for_response("Có thông tin.", citations) == citations
