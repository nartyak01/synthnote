from __future__ import annotations

from typing import TypedDict


class AgentState(TypedDict, total=False):
    """State schema cho LangGraph lecture Q&A agent."""

    lecture_id: str
    query: str
    mode: str
    retrieved_context: str
    citations: list[dict]
    chat_history: list[dict]
    response: str
    tokens_input: int
    tokens_output: int
    error: str
