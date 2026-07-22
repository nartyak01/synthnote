"""Chunk + embed lecture material PDFs into lecture_chunks (Gói 3 — task 3.4)."""

from __future__ import annotations

import json
import logging
from datetime import datetime, timezone

from langchain_text_splitters import RecursiveCharacterTextSplitter

from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.embedding_service import embed_documents, embedding_to_pgvector
from src.services.material_extract_service import extract_material

logger = logging.getLogger(__name__)

_INDEX_STATUS_PROCESSING = "processing"
_INDEX_STATUS_COMPLETED = "completed"
_INDEX_STATUS_FAILED = "failed"


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def chunk_material_text(text: str) -> list[str]:
    """Chia text đã extract thành chunks (Level 2 — RecursiveCharacterTextSplitter)."""
    settings = get_settings()
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.material_chunk_size,
        chunk_overlap=settings.material_chunk_overlap,
        separators=["\n\n", "\n", ". ","? ","! ","; ",": ", " ", ""],
    )
    chunks = [c.strip() for c in splitter.split_text(text) if c.strip()]
    if not chunks:
        raise ValueError("Không tạo được chunk nào từ nội dung PDF.")
    return chunks


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Embed danh sách chunk bằng OpenAI embedding model."""
    return embed_documents(texts)


def _estimate_embed_tokens(texts: list[str]) -> int:
    return sum(max(1, len(text.split())) for text in texts)


def _create_index_job(lecture_id: str) -> str:
    settings = get_settings()
    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_index_jobs (lecture_id, status, embedding_model)
            VALUES (%s, 'queued', %s)
            RETURNING id;
            """,
            (lecture_id, settings.embedding_model),
        )
        row = cur.fetchone()
    if not row:
        raise RuntimeError("Không thể tạo lecture_index_jobs.")
    return str(row[0])


def _update_index_job(
    job_id: str,
    *,
    status: str,
    chunk_count: int | None = None,
    tokens_input: int | None = None,
    error_message: str | None = None,
) -> None:
    fields: list[str] = ["status = %s"]
    params: list[object] = [status]

    if chunk_count is not None:
        fields.append("chunk_count = %s")
        params.append(chunk_count)
    if tokens_input is not None:
        fields.append("tokens_input = %s")
        params.append(tokens_input)
    if error_message is not None:
        fields.append("error_message = %s")
        params.append(error_message)
    if status in ("completed", "failed"):
        fields.append("completed_at = now()")

    params.append(job_id)
    with get_db_cursor() as cur:
        cur.execute(
            f"""
            UPDATE public.lecture_index_jobs
            SET {", ".join(fields)}
            WHERE id = %s;
            """,
            tuple(params),
        )


def _update_material_index_metadata(material_id: str, patch: dict) -> None:
    with get_db_cursor() as cur:
        cur.execute(
            """
            UPDATE public.lecture_materials
            SET metadata = COALESCE(metadata, '{}'::jsonb) || %s::jsonb
            WHERE id = %s;
            """,
            (json.dumps(patch), material_id),
        )


def _delete_material_chunks(material_id: str) -> None:
    with get_db_cursor() as cur:
        cur.execute(
            """
            DELETE FROM public.lecture_chunks
            WHERE material_id = %s AND source = 'material';
            """,
            (material_id,),
        )


def _insert_material_chunks(
    *,
    lecture_id: str,
    job_id: str,
    material_id: str,
    chunks: list[str],
    embeddings: list[list[float]],
    file_name: str | None,
) -> None:
    with get_db_cursor() as cur:
        for idx, (content, embedding) in enumerate(zip(chunks, embeddings, strict=True)):
            metadata = {
                "file_name": file_name,
                "source_type": "pdf",
            }
            cur.execute(
                """
                INSERT INTO public.lecture_chunks (
                    lecture_id,
                    index_job_id,
                    source,
                    material_id,
                    chunk_index,
                    content,
                    metadata,
                    embedding
                )
                VALUES (%s, %s, 'material', %s, %s, %s, %s::jsonb, %s::vector);
                """,
                (
                    lecture_id,
                    job_id,
                    material_id,
                    idx,
                    content,
                    json.dumps(metadata),
                    embedding_to_pgvector(embedding),
                ),
            )


def _fetch_material_metadata(material_id: str, lecture_id: str, user_id: str) -> dict | None:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT m.metadata
            FROM public.lecture_materials m
            JOIN public.lectures l ON m.lecture_id = l.id
            WHERE m.id = %s AND m.lecture_id = %s AND l.user_id = %s AND m.type = 'pdf';
            """,
            (material_id, lecture_id, user_id),
        )
        row = cur.fetchone()
    if not row:
        raise ValueError(
            f"Không tìm thấy tài liệu PDF {material_id} thuộc bài giảng {lecture_id}."
        )
    metadata = row[0]
    if isinstance(metadata, str):
        metadata = json.loads(metadata)
    return metadata


def index_material_core(
    material_id: str,
    lecture_id: str,
    user_id: str,
    job_id: str,
) -> tuple[int, int]:
    """Extract → chunk → embed → lưu lecture_chunks. Trả về (chunk_count, tokens_input)."""
    metadata = _fetch_material_metadata(material_id, lecture_id, user_id)
    file_name = (metadata or {}).get("file_name")

    _update_material_index_metadata(
        material_id,
        {
            "index_status": _INDEX_STATUS_PROCESSING,
            "index_started_at": _utc_now_iso(),
        },
    )

    text = extract_material(material_id, lecture_id, user_id)
    chunks = chunk_material_text(text)
    embeddings = embed_texts(chunks)

    if len(embeddings) != len(chunks):
        raise RuntimeError("Số lượng embedding không khớp số chunk.")

    _delete_material_chunks(material_id)
    _insert_material_chunks(
        lecture_id=lecture_id,
        job_id=job_id,
        material_id=material_id,
        chunks=chunks,
        embeddings=embeddings,
        file_name=file_name,
    )

    _update_material_index_metadata(
        material_id,
        {
            "index_status": _INDEX_STATUS_COMPLETED,
            "index_chunk_count": len(chunks),
            "indexed_at": _utc_now_iso(),
            "index_error": None,
        },
    )
    tokens_input = _estimate_embed_tokens(chunks)
    logger.info(
        "Index material %s hoàn tất: %d chunks (lecture=%s, job=%s).",
        material_id,
        len(chunks),
        lecture_id,
        job_id,
    )
    return len(chunks), tokens_input


def index_material(material_id: str, lecture_id: str, user_id: str) -> int:
    """Index một material PDF — tạo job riêng (dùng sau upload)."""
    job_id = _create_index_job(lecture_id)
    _update_index_job(job_id, status="processing")

    try:
        chunk_count, tokens_input = index_material_core(material_id, lecture_id, user_id, job_id)
        _update_index_job(
            job_id,
            status="completed",
            chunk_count=chunk_count,
            tokens_input=tokens_input,
        )
        return chunk_count
    except Exception as exc:
        logger.error("Lỗi index material %s: %s", material_id, exc)
        _update_material_index_metadata(
            material_id,
            {
                "index_status": _INDEX_STATUS_FAILED,
                "index_error": str(exc),
                "index_failed_at": _utc_now_iso(),
            },
        )
        _update_index_job(job_id, status="failed", error_message=str(exc))
        raise


def _list_pdf_material_ids(lecture_id: str, user_id: str) -> list[str]:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT m.id
            FROM public.lecture_materials m
            JOIN public.lectures l ON m.lecture_id = l.id
            WHERE m.lecture_id = %s AND l.user_id = %s AND m.type = 'pdf'
            ORDER BY m.created_at ASC;
            """,
            (lecture_id, user_id),
        )
        rows = cur.fetchall()
    return [str(row[0]) for row in rows]


def process_lecture_index_job(job_id: str, lecture_id: str, user_id: str) -> None:
    """Worker cho POST /lectures/{id}/index — index transcript + PDF materials."""
    from src.services.transcript_index_service import index_lecture_transcript_core

    logger.info("Bắt đầu index job %s cho lecture %s", job_id, lecture_id)
    _update_index_job(job_id, status="processing")

    total_chunks = 0
    total_tokens = 0
    errors: list[str] = []

    try:
        chunk_count, tokens_input = index_lecture_transcript_core(
            lecture_id, user_id, job_id
        )
        total_chunks += chunk_count
        total_tokens += tokens_input
    except Exception as exc:
        logger.error("Index transcript trong job %s thất bại: %s", job_id, exc)
        errors.append(f"transcript: {exc}")

    material_ids = _list_pdf_material_ids(lecture_id, user_id)
    for material_id in material_ids:
        try:
            chunk_count, tokens_input = index_material_core(
                material_id, lecture_id, user_id, job_id
            )
            total_chunks += chunk_count
            total_tokens += tokens_input
        except Exception as exc:
            logger.error("Index material %s trong job %s thất bại: %s", material_id, job_id, exc)
            errors.append(f"{material_id}: {exc}")

    if errors:
        _update_index_job(
            job_id,
            status="failed",
            chunk_count=total_chunks,
            tokens_input=total_tokens,
            error_message="; ".join(errors),
        )
        return

    message = None
    if total_chunks == 0 and not material_ids:
        message = "Không có transcript segments hoặc tài liệu PDF để index."

    _update_index_job(
        job_id,
        status="completed",
        chunk_count=total_chunks,
        tokens_input=total_tokens,
        error_message=message,
    )
    logger.info(
        "Index job %s hoàn tất: %d transcript+material chunks (%d PDFs).",
        job_id,
        total_chunks,
        len(material_ids),
    )
