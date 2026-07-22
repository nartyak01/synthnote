"""LangGraph nodes for lecture Q&A RAG (Gói 4)."""

from __future__ import annotations

import logging

from litellm import completion as litellm_completion

from src.agents.state import AgentState
from src.config import get_settings
from src.services.hybrid_retrieval_service import format_hybrid_context, retrieve_hybrid_chunks
from src.services.qa_citation_service import build_qa_citations, filter_qa_citations_for_response
from src.services.qa_overview_service import try_answer_overview_question
from src.utils.prompts import QA_SYSTEM_PROMPT

logger = logging.getLogger(__name__)

completion = litellm_completion

NO_CONTEXT_MESSAGE = (
    "Chưa có nội dung được index cho bài giảng này (transcript hoặc tài liệu PDF). "
    "Vui lòng transcribe/upload tài liệu và chạy index trước khi hỏi đáp."
)


def _truncate_context(context: str, max_chars: int) -> str:
    if len(context) <= max_chars:
        return context
    return context[:max_chars] + "\n\n[... context truncated ...]"


def _format_chat_history(history: list[dict] | None) -> list[dict]:
    if not history:
        return []
    messages = []
    for item in history[-6:]:
        role = item.get("role")
        content = (item.get("content") or "").strip()
        if role in ("user", "assistant") and content:
            messages.append({"role": role, "content": content})
    return messages


def _format_citation_refs(citations: list[dict] | None) -> str:
    if not citations:
        return ""
    lines = [f"[{i}] {c.get('label', 'Nguồn')}" for i, c in enumerate(citations, 1)]
    return "NGUỒN THAM CHIẾU (trích dẫn bằng [số] tương ứng):\n" + "\n".join(lines)


async def retrieve_node(state: AgentState) -> dict:
    """Retrieve hybrid context from transcript + material chunks."""
    lecture_id = state.get("lecture_id", "")
    query = state.get("query", "")
    mode = state.get("mode") or "hybrid"

    if not lecture_id or not query.strip():
        return {
            "error": "Thiếu lecture_id hoặc câu hỏi.",
            "retrieved_context": "",
            "response": "Thiếu lecture_id hoặc câu hỏi. Dùng POST /lectures/{id}/chat.",
        }

    overview_answer = try_answer_overview_question(lecture_id, query)
    if overview_answer:
        return {
            "retrieved_context": "",
            "citations": [],
            "response": overview_answer,
            "tokens_input": 0,
            "tokens_output": 0,
        }

    try:
        settings = get_settings()
        ctx = retrieve_hybrid_chunks(
            lecture_id,
            query,
            top_k=settings.retrieval_top_k,
            mode=mode,
        )
        context = format_hybrid_context(ctx)
        citations = build_qa_citations(ctx, lecture_id)
        if not context.strip():
            return {
                "retrieved_context": "",
                "citations": [],
                "response": NO_CONTEXT_MESSAGE,
                "tokens_input": 0,
                "tokens_output": 0,
            }
        return {"retrieved_context": context, "citations": citations, "error": ""}
    except Exception as e:
        logger.exception("retrieve_node failed for lecture %s", lecture_id)
        return {
            "error": str(e),
            "retrieved_context": "",
            "citations": [],
            "response": f"Không thể trả lời: {e}",
        }


async def generate_node(state: AgentState) -> dict:
    """Generate grounded answer from retrieved context."""
    if state.get("response"):
        return {}

    error = state.get("error")
    if error:
        return {"response": f"Không thể trả lời: {error}"}

    query = state.get("query", "")
    context = state.get("retrieved_context", "")
    if not context.strip():
        return {"response": NO_CONTEXT_MESSAGE, "tokens_input": 0, "tokens_output": 0}

    settings = get_settings()
    context_trimmed = _truncate_context(context, settings.max_rag_context_chars)
    citation_refs = _format_citation_refs(state.get("citations"))

    user_parts = [f"CONTEXT:\n{context_trimmed}"]
    if citation_refs:
        user_parts.append(citation_refs)
    user_parts.append(f"CÂU HỎI:\n{query}")

    messages: list[dict] = [{"role": "system", "content": QA_SYSTEM_PROMPT}]
    messages.extend(_format_chat_history(state.get("chat_history")))
    messages.append(
        {
            "role": "user",
            "content": "\n\n".join(user_parts),
        }
    )

    try:
        response = completion(
            model=settings.model_name,
            messages=messages,
            temperature=0.3,
        )
        answer = response.choices[0].message.content or ""
        answer = answer.strip()
        usage = getattr(response, "usage", None)
        tokens_in = getattr(usage, "prompt_tokens", 0) if usage else 0
        tokens_out = getattr(usage, "completion_tokens", 0) if usage else 0
        citations = filter_qa_citations_for_response(answer, state.get("citations") or [])
        return {
            "response": answer,
            "citations": citations,
            "tokens_input": tokens_in,
            "tokens_output": tokens_out,
        }
    except Exception as e:
        logger.exception("generate_node LLM failed")
        return {"response": f"Lỗi khi sinh câu trả lời: {e}", "error": str(e)}
