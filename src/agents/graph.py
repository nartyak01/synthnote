from langgraph.graph import END, StateGraph

from src.agents.nodes.qa_nodes import generate_node, retrieve_node
from src.agents.state import AgentState


def should_generate(state: AgentState) -> str:
    """Skip generate if retrieve already set a final response or error blocks flow."""
    if state.get("response"):
        return END
    if state.get("error") and not state.get("retrieved_context"):
        return END
    return "generate"


def build_graph():
    graph = StateGraph(AgentState)

    graph.add_node("retrieve", retrieve_node)
    graph.add_node("generate", generate_node)

    graph.set_entry_point("retrieve")
    graph.add_conditional_edges("retrieve", should_generate)
    graph.add_edge("generate", END)

    return graph.compile()


agent = build_graph()
