import json
import logging
import math

from litellm import completion as litellm_completion

from src.config import get_settings
from src.services.db import get_db_cursor
from src.services.summary_service import summarize_transcript

logger = logging.getLogger(__name__)

completion = litellm_completion


def _fetch_lecture_transcript(lecture_id: str, user_id: str) -> str:
    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT ts.text
            FROM public.transcript_segments ts
            JOIN public.recordings r ON ts.recording_id = r.id
            JOIN public.lectures l ON r.lecture_id = l.id
            WHERE l.id = %s AND l.user_id = %s
            ORDER BY r.sort_order ASC, ts.segment_index ASC;
            """,
            (lecture_id, user_id),
        )
        rows = cur.fetchall()

    if not rows:
        raise ValueError("Không có transcript để tóm tắt. Hãy chạy STT trước.")

    return " ".join(row[0] for row in rows if row[0])


def _normalize_key_concepts(raw: list | None) -> list[dict]:
    if not raw:
        return []
    concepts: list[dict] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        concept = (item.get("concept") or "").strip()
        if not concept:
            continue
        concepts.append(
            {
                "concept": concept,
                "description": (item.get("description") or "").strip(),
            }
        )
    return concepts


def _generate_structured_notes(summary: str, key_concepts: list[dict], model: str) -> dict:
    """LLM #2: sinh structured_notes từ summary + key_concepts. Retry 3 lần khi lỗi."""
    import time
    from litellm.exceptions import ServiceUnavailableError
    from src.models.schemas import StructuredNotes

    concepts_text = "\n".join(
        f"- {c.get('concept', '')}: {c.get('description', '')}"
        for c in key_concepts
    )
    # Giới hạn summary để tránh output bị truncate
    summary_trimmed = summary[:6000] if len(summary) > 6000 else summary

    messages = [
        {
            "role": "system",
            "content": (
                "Bạn là chuyên gia sư phạm. Dựa trên summary và key_concepts của bài giảng, "
                "hãy soạn ghi chú học tập chi tiết, đầy đủ theo cấu trúc sau:\n"
                "- title: tiêu đề tài liệu\n"
                "- sections: danh sách các phần, mỗi phần gồm:\n"
                "  - heading: tiêu đề phần\n"
                "  - summary: tóm tắt ngắn 1-2 câu\n"
                "  - bullets: danh sách các điểm ghi chú chính\n"
                "  - examples: ví dụ cụ thể, công thức, con số (có thể rỗng)\n"
                "  - key_terms: thuật ngữ quan trọng trong phần\n\n"
                "Tạo ít nhất 3 sections, mỗi section có ít nhất 3 bullets. "
                "Trả về JSON theo schema StructuredNotes."
            ),
        },
        {
            "role": "user",
            "content": f"Summary:\n{summary_trimmed}\n\nKey Concepts:\n{concepts_text}",
        },
    ]

    last_err: Exception | None = None
    for attempt in range(3):
        try:
            response = completion(
                model=model, messages=messages, temperature=1.0,
                response_format=StructuredNotes,
            )
            return json.loads(response.choices[0].message.content)
        except (ServiceUnavailableError, json.JSONDecodeError) as e:
            last_err = e
            wait = 5 * (attempt + 1)
            logger.warning("_generate_structured_notes attempt %d thất bại (%s), retry sau %ds", attempt + 1, type(e).__name__, wait)
            time.sleep(wait)
        except Exception as e:
            raise e
    raise RuntimeError(f"_generate_structured_notes thất bại sau 3 lần: {last_err}")


def _build_concept_map(key_concepts: list[dict]) -> dict:
    nodes = [
        {
            "id": "root",
            "label": "Key\nConcepts",
            "x": 380,
            "y": 220,
            "r": 46,
            "color": "#4F46E5",
            "textColor": "#fff",
            "fontSize": 13,
        }
    ]
    edges: list[dict] = []
    definitions: dict[str, str] = {"root": "Khái niệm chính từ bài giảng"}

    count = len(key_concepts)
    for index, item in enumerate(key_concepts):
        node_id = f"c{index}"
        angle = (2 * math.pi * index / max(count, 1)) - math.pi / 2
        label = item["concept"]
        if len(label) > 24:
            label = label[:21] + "..."

        nodes.append(
            {
                "id": node_id,
                "label": label.replace(" ", "\n") if " " in label and len(label) > 12 else label,
                "x": 380 + int(180 * math.cos(angle)),
                "y": 220 + int(120 * math.sin(angle)),
                "r": 38,
                "color": "#6366F1",
                "textColor": "#fff",
                "fontSize": 11,
            }
        )
        edges.append({"from": "root", "to": node_id})
        definitions[node_id] = item["description"]

    return {"nodes": nodes, "edges": edges, "definitions": definitions}


def _build_mindmap_structure(structured_notes: dict, model: str) -> dict:
    """LLM #3 pass A: build hierarchical mindmap structure from structured_notes."""
    from src.models.schemas import MindmapStructure

    messages = [
        {
            "role": "system",
            "content": (
                "Bạn là chuyên gia sư phạm. Dựa trên ghi chú học tập có cấu trúc của bài giảng, "
                "hãy xây dựng một mindmap phân cấp chi tiết 3 tầng:\n"
                "- level 0: 1 root node — tên ngắn gọn của chủ đề bài giảng (tối đa 5 từ)\n"
                "- level 1: 4-7 topic chính, mỗi topic tương ứng 1 section trong ghi chú "
                "(label tối đa 4 từ, rõ ràng và phân biệt nhau)\n"
                "- level 2: 3-5 sub-topic cho MỖI topic level 1, lấy từ bullets và key_terms của section đó "
                "(label tối đa 5 từ, cụ thể — ví dụ: 'Gradient Descent', 'O(n log n)', 'Backpropagation')\n\n"
                "Yêu cầu thêm:\n"
                "- Tổng số nodes: 25-50\n"
                "- Với mỗi cặp node level 1 hoặc level 2 có quan hệ ngữ nghĩa rõ ràng "
                "(KHÔNG phải parent-child), thêm edge mô tả quan hệ "
                "(VD: 'phụ thuộc vào', 'là nền tảng của', 'dẫn đến', 'tối ưu hóa').\n"
                "- id phải là chuỗi ASCII không dấu, ngắn gọn (vd: 'root', 'l1_0', 'l2_0_1')\n"
                "Trả về JSON với fields: nodes (id, label, level, parent_id) "
                "và edges (source, target, relation, label)."
            ),
        },
        {
            "role": "user",
            "content": f"Structured Notes:\n{json.dumps(structured_notes, ensure_ascii=False)}",
        },
    ]
    response = completion(
        model=model, messages=messages, temperature=0.3, response_format=MindmapStructure
    )
    return json.loads(response.choices[0].message.content)


def _enrich_mindmap_nodes(mindmap_structure: dict, model: str) -> dict:
    """Pass 3: LLM enriches each node with description, example, importance, type."""
    from src.models.schemas import MindmapEnriched

    messages = [
        {
            "role": "system",
            "content": (
                "Bạn nhận một mindmap dạng JSON có cấu trúc phân cấp.\n"
                "Với mỗi node, hãy bổ sung:\n"
                "- description: giải thích ngắn gọn (1-2 câu)\n"
                "- example: ví dụ cụ thể nếu có (công thức, con số), null nếu không\n"
                "- importance: 'high' | 'medium' | 'low'\n"
                "- type: 'concept' | 'process' | 'formula' | 'term'\n\n"
                "Giữ nguyên tất cả id, label, level, parent_id và edges.\n"
                "Trả về JSON theo schema MindmapEnriched."
            ),
        },
        {
            "role": "user",
            "content": f"Mindmap structure:\n{json.dumps(mindmap_structure, ensure_ascii=False)}",
        },
    ]
    response = completion(
        model=model, messages=messages, temperature=0.3, response_format=MindmapEnriched
    )
    return json.loads(response.choices[0].message.content)


def generate_lecture_outputs(lecture_id: str, user_id: str):
    """Tiến trình chạy ngầm sinh Summary, Notes và Mindmap cho bài giảng từ Transcript.

    Pipeline: LLM #1 (summary+key_concepts) → LLM #2 (structured_notes) → LLM #3 (mindmap).
    Mỗi bước có try/catch riêng — fail bước sau không xóa kết quả bước trước.
    """
    logger.info("Bắt đầu sinh outputs cho lecture %s của user %s", lecture_id, user_id)

    settings = get_settings()
    model = settings.summary_model or settings.model_name or "gemini/gemini-3.1-flash-lite"

    # ── LLM #1: Summary + key_concepts (skip nếu đã có trong DB) ────────────
    summary_text: str = ""
    key_concepts: list[dict] = []

    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT summary, key_concepts
            FROM public.lecture_summaries
            WHERE lecture_id = %s
            ORDER BY created_at DESC LIMIT 1;
            """,
            (lecture_id,),
        )
        existing = cur.fetchone()

    if existing:
        summary_text = (existing[0] or "").strip()
        raw_kc = existing[1]
        if isinstance(raw_kc, str):
            raw_kc = json.loads(raw_kc)
        key_concepts = _normalize_key_concepts(raw_kc)
        logger.info("LLM #1 skip — dùng summary có sẵn (len=%d, concepts=%d)", len(summary_text), len(key_concepts))
    else:
        transcript = _fetch_lecture_transcript(lecture_id, user_id)
        result = summarize_transcript(transcript=transcript, model=model)

        summary_text = (result.get("summary") or "").strip()
        if not summary_text:
            raise ValueError("Server Học không trả về summary.")

        usage = result.get("usage") or {}
        key_concepts = _normalize_key_concepts(result.get("key_concepts"))

        logger.info(
            "LLM #1 xong: model=%s concepts=%d summary_len=%d",
            result.get("model_used"), len(key_concepts), len(summary_text),
        )

        with get_db_cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.lecture_summaries (lecture_id, summary, key_concepts, tokens_input, tokens_output)
                VALUES (%s, %s, %s, %s, %s);
                """,
                (lecture_id, summary_text, json.dumps(key_concepts),
                 int(usage.get("prompt_tokens") or 0), int(usage.get("completion_tokens") or 0)),
            )

    # ── LLM #2: Structured notes (skip nếu đã có trong DB) ─────────────────
    structured_notes: dict | None = None

    with get_db_cursor() as cur:
        cur.execute(
            """
            SELECT structured_notes FROM public.lecture_notes
            WHERE lecture_id = %s ORDER BY created_at DESC LIMIT 1;
            """,
            (lecture_id,),
        )
        existing_notes = cur.fetchone()

    if existing_notes:
        raw = existing_notes[0]
        structured_notes = json.loads(raw) if isinstance(raw, str) else raw
        logger.info("LLM #2 skip — dùng notes có sẵn (%d sections)", len((structured_notes or {}).get("sections", [])))
    else:
        try:
            structured_notes = _generate_structured_notes(
                summary=summary_text,
                key_concepts=key_concepts,
                model=model,
            )
            logger.info("LLM #2 xong: %d sections", len((structured_notes or {}).get("sections", [])))
            with get_db_cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO public.lecture_notes (lecture_id, structured_notes, tokens_input, tokens_output)
                    VALUES (%s, %s, %s, %s);
                    """,
                    (lecture_id, json.dumps(structured_notes), 0, 0),
                )
        except Exception as e:
            logger.error("LLM #2 (notes) thất bại cho lecture %s: %s", lecture_id, e)

    # ── LLM #3: Mindmap từ structured_notes ─────────────────────────────────
    if structured_notes is None:
        logger.warning("Bỏ qua LLM #3 (mindmap) vì notes thất bại — lecture %s", lecture_id)
        logger.info("Sinh outputs cho lecture %s hoàn tất (không có mindmap).", lecture_id)
        return

    try:
        mindmap_structure = _build_mindmap_structure(
            structured_notes=structured_notes,
            model=model,
        )
        enriched_concept_map = _enrich_mindmap_nodes(
            mindmap_structure=mindmap_structure,
            model=model,
        )
        mindmap_version = 2
        logger.info("LLM #3 xong: %d nodes (enriched)", len(enriched_concept_map.get("nodes", [])))
    except Exception as e:
        logger.warning("LLM #3 (mindmap) thất bại, fallback sang flat map: %s", e)
        enriched_concept_map = _build_concept_map(key_concepts)
        mindmap_version = 1

    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_concept_maps (lecture_id, concept_map, map_version, tokens_input, tokens_output)
            VALUES (%s, %s, %s, %s, %s);
            """,
            (lecture_id, json.dumps(enriched_concept_map), mindmap_version, 0, 0),
        )

    logger.info("Sinh outputs cho lecture %s thành công.", lecture_id)


def generate_notes_pipeline(lecture_id: str, user_id: str):
    """Tiến trình riêng: LLM #1 (nếu chưa có summary) + LLM #2 (notes)."""
    logger.info("Bắt đầu generate notes cho lecture %s", lecture_id)
    try:
        _generate_notes_pipeline_inner(lecture_id, user_id)
    except Exception as e:
        logger.error("generate_notes_pipeline thất bại cho lecture %s: %s", lecture_id, e, exc_info=True)


def _generate_notes_pipeline_inner(lecture_id: str, user_id: str):
    settings = get_settings()
    model = settings.summary_model or settings.model_name or "gemini/gemini-3.1-flash-lite"

    # LLM #1 — skip nếu đã có summary
    summary_text: str = ""
    key_concepts: list[dict] = []

    with get_db_cursor() as cur:
        cur.execute(
            "SELECT summary, key_concepts FROM public.lecture_summaries WHERE lecture_id = %s ORDER BY created_at DESC LIMIT 1;",
            (lecture_id,),
        )
        existing = cur.fetchone()

    if existing:
        summary_text = (existing[0] or "").strip()
        raw_kc = existing[1]
        if isinstance(raw_kc, str):
            raw_kc = json.loads(raw_kc)
        key_concepts = _normalize_key_concepts(raw_kc)
        logger.info("Notes pipeline — skip LLM #1, dùng summary có sẵn")
    else:
        transcript = _fetch_lecture_transcript(lecture_id, user_id)
        result = summarize_transcript(transcript=transcript, model=model)
        summary_text = (result.get("summary") or "").strip()
        if not summary_text:
            raise ValueError("Server Học không trả về summary.")
        usage = result.get("usage") or {}
        key_concepts = _normalize_key_concepts(result.get("key_concepts"))
        with get_db_cursor() as cur:
            cur.execute(
                "INSERT INTO public.lecture_summaries (lecture_id, summary, key_concepts, tokens_input, tokens_output) VALUES (%s, %s, %s, %s, %s);",
                (lecture_id, summary_text, json.dumps(key_concepts),
                 int(usage.get("prompt_tokens") or 0), int(usage.get("completion_tokens") or 0)),
            )
        logger.info("Notes pipeline — LLM #1 xong")

    # LLM #2 — skip nếu đã có notes
    with get_db_cursor() as cur:
        cur.execute(
            "SELECT structured_notes FROM public.lecture_notes WHERE lecture_id = %s ORDER BY created_at DESC LIMIT 1;",
            (lecture_id,),
        )
        existing_notes = cur.fetchone()

    if existing_notes:
        logger.info("Notes pipeline — skip LLM #2, notes đã tồn tại")
        return

    structured_notes = _generate_structured_notes(summary=summary_text, key_concepts=key_concepts, model=model)
    with get_db_cursor() as cur:
        cur.execute(
            "INSERT INTO public.lecture_notes (lecture_id, structured_notes, tokens_input, tokens_output) VALUES (%s, %s, %s, %s);",
            (lecture_id, json.dumps(structured_notes), 0, 0),
        )
    logger.info("Notes pipeline — LLM #2 xong: %d sections", len(structured_notes.get("sections", [])))


def generate_mindmap_pipeline(lecture_id: str):
    """Tiến trình riêng: LLM #3 (mindmap) từ notes đã có trong DB."""
    logger.info("Bắt đầu generate mindmap cho lecture %s", lecture_id)
    try:
        _generate_mindmap_pipeline_inner(lecture_id)
    except Exception as e:
        logger.error("generate_mindmap_pipeline thất bại cho lecture %s: %s", lecture_id, e, exc_info=True)


def _generate_mindmap_pipeline_inner(lecture_id: str):
    settings = get_settings()
    model = settings.summary_model or settings.model_name or "gemini/gemini-3.1-flash-lite"

    # Đọc notes từ DB
    with get_db_cursor() as cur:
        cur.execute(
            "SELECT structured_notes FROM public.lecture_notes WHERE lecture_id = %s ORDER BY created_at DESC LIMIT 1;",
            (lecture_id,),
        )
        row = cur.fetchone()

    if not row:
        raise ValueError(f"Lecture {lecture_id} chưa có notes — không thể tạo mindmap.")

    raw = row[0]
    structured_notes = json.loads(raw) if isinstance(raw, str) else raw

    # Skip nếu mindmap đã có
    with get_db_cursor() as cur:
        cur.execute(
            "SELECT 1 FROM public.lecture_concept_maps WHERE lecture_id = %s LIMIT 1;",
            (lecture_id,),
        )
        if cur.fetchone():
            logger.info("Mindmap pipeline — skip LLM #3, mindmap đã tồn tại")
            return

    # LLM #3
    key_concepts: list[dict] = []
    with get_db_cursor() as cur:
        cur.execute(
            "SELECT key_concepts FROM public.lecture_summaries WHERE lecture_id = %s ORDER BY created_at DESC LIMIT 1;",
            (lecture_id,),
        )
        kc_row = cur.fetchone()
    if kc_row:
        raw_kc = kc_row[0]
        if isinstance(raw_kc, str):
            raw_kc = json.loads(raw_kc)
        key_concepts = _normalize_key_concepts(raw_kc)

    try:
        mindmap_structure = _build_mindmap_structure(structured_notes=structured_notes, model=model)
        enriched_concept_map = _enrich_mindmap_nodes(mindmap_structure=mindmap_structure, model=model)
        mindmap_version = 2
        logger.info("Mindmap pipeline — LLM #3 xong: %d nodes", len(enriched_concept_map.get("nodes", [])))
    except Exception as e:
        logger.warning("Mindmap pipeline — LLM #3 thất bại, fallback: %s", e)
        enriched_concept_map = _build_concept_map(key_concepts)
        mindmap_version = 1

    with get_db_cursor() as cur:
        cur.execute(
            "INSERT INTO public.lecture_concept_maps (lecture_id, concept_map, map_version, tokens_input, tokens_output) VALUES (%s, %s, %s, %s, %s);",
            (lecture_id, json.dumps(enriched_concept_map), mindmap_version, 0, 0),
        )
    logger.info("Mindmap pipeline — hoàn tất cho lecture %s", lecture_id)


def generate_lecture_quiz(lecture_id: str, user_id: str):
    """Tiến trình chạy ngầm sinh Quiz trắc nghiệm cho bài giảng (LLM #4 + hybrid RAG)."""
    from src.services.hybrid_retrieval_service import (
        build_quiz_retrieval_query,
        format_hybrid_context,
        retrieve_hybrid_chunks,
    )
    from src.services.quiz_service import generate_quiz, load_previous_quizzes_for_dedup

    logger.info("Bắt đầu sinh quiz cho lecture %s của user %s", lecture_id, user_id)
    try:
        previous_quizzes = load_previous_quizzes_for_dedup(lecture_id)
        settings = get_settings()
        query = build_quiz_retrieval_query(lecture_id)
        ctx = retrieve_hybrid_chunks(
            lecture_id,
            query,
            top_k=settings.retrieval_top_k,
            mode="hybrid",
        )
        context = format_hybrid_context(ctx)
        logger.info(
            "Quiz retrieval lecture %s: transcript=%d chunks, material=%d chunks",
            lecture_id,
            len(ctx.transcript_chunks),
            len(ctx.material_chunks),
        )

        if not context.strip():
            logger.error(
                "Quiz lecture %s: cả transcript lẫn material retrieval đều rỗng — không sinh quiz.",
                lecture_id,
            )
            return

        quiz, tokens_in, tokens_out = generate_quiz(
            context,
            previous_quizzes=previous_quizzes,
            model=settings.model_name,
        )
        quiz_title = quiz.get("title", "Kiểm tra kiến thức")
        questions = quiz.get("questions", [])

        if not questions:
            logger.error("LLM trả quiz rỗng cho lecture %s", lecture_id)
            return

        with get_db_cursor() as cur:
            cur.execute(
                """
                INSERT INTO public.lecture_quizzes (lecture_id, title, questions, tokens_input, tokens_output)
                VALUES (%s, %s, %s, %s, %s);
                """,
                (lecture_id, quiz_title, json.dumps(questions), tokens_in, tokens_out),
            )
        logger.info("Sinh quiz cho lecture %s thành công (%d câu).", lecture_id, len(questions))
    except Exception as e:
        logger.error("Lỗi khi sinh quiz cho lecture %s: %s", lecture_id, e)
