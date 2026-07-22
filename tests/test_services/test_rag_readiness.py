from unittest.mock import patch

import pytest
from fastapi import HTTPException

from src.services.rag_readiness_service import (
    RagReadiness,
    get_lecture_rag_readiness,
    raise_if_not_rag_ready,
)


def _sources(
    *,
    transcript_segments=False,
    pdf=False,
    transcript_chunks=False,
    material_chunks=False,
):
    return patch(
        "src.services.rag_readiness_service._fetch_lecture_sources",
        return_value=(transcript_segments, pdf, transcript_chunks, material_chunks),
    )


def _jobs(active_id=None, last=(None, None, None)):
    return (
        patch(
            "src.services.rag_readiness_service._fetch_active_index_job_id",
            return_value=active_id,
        ),
        patch(
            "src.services.rag_readiness_service._fetch_last_index_job",
            return_value=last,
        ),
    )


def test_get_lecture_rag_readiness_ready_hybrid():
    with _sources(transcript_chunks=True):
        p_active, p_last = _jobs()
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id", mode="hybrid")
    assert readiness.status == "ready"


def test_get_lecture_rag_readiness_indexing():
    with _sources(transcript_segments=True):
        p_active, p_last = _jobs(active_id="job-1")
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id")
    assert readiness.status == "indexing"
    assert readiness.user_action == "wait"
    assert readiness.active_job_id == "job-1"


def test_get_lecture_rag_readiness_no_source():
    with _sources():
        p_active, p_last = _jobs()
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id", mode="hybrid")
    assert readiness.status == "no_source"
    assert readiness.user_action == "transcribe_or_upload"


def test_get_lecture_rag_readiness_not_indexed():
    with _sources(transcript_segments=True):
        p_active, p_last = _jobs(last=("job-2", "completed", None))
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id")
    assert readiness.status == "not_indexed"
    assert readiness.user_action == "index"


def test_get_lecture_rag_readiness_index_failed():
    with _sources(transcript_segments=True):
        p_active, p_last = _jobs(last=("job-3", "failed", "embed error"))
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id")
    assert readiness.status == "index_failed"
    assert readiness.user_action == "retry_index"
    assert "embed error" in readiness.message


def test_get_lecture_rag_readiness_transcript_mode_no_segments():
    with _sources(material_chunks=True):
        p_active, p_last = _jobs()
        with p_active, p_last:
            readiness = get_lecture_rag_readiness("lecture-id", mode="transcript")
    assert readiness.status == "ready"


def test_raise_if_not_rag_ready_returns_when_ready():
    with _sources(material_chunks=True):
        p_active, p_last = _jobs()
        with p_active, p_last:
            readiness = raise_if_not_rag_ready("lecture-id")
    assert readiness.status == "ready"


def test_raise_if_not_rag_ready_raises_409_when_indexing():
    with _sources(transcript_segments=True):
        p_active, p_last = _jobs(active_id="job-1")
        with p_active, p_last:
            with pytest.raises(HTTPException) as exc:
                raise_if_not_rag_ready("lecture-id")
    assert exc.value.status_code == 409
    assert exc.value.detail["status"] == "indexing"


def test_raise_if_not_rag_ready_raises_400_when_no_source():
    with _sources():
        p_active, p_last = _jobs()
        with p_active, p_last:
            with pytest.raises(HTTPException) as exc:
                raise_if_not_rag_ready("lecture-id")
    assert exc.value.status_code == 400
    assert exc.value.detail["status"] == "no_source"
