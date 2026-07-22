import pytest
from pydantic import ValidationError
from src.models.schemas import (
    MindmapNode, MindmapEdge, MindmapStructure,
    MindmapNodeEnriched, MindmapEnriched,
)


def test_mindmap_node_accepts_null_parent():
    node = MindmapNode(id="root", label="ML", level=0, parent_id=None)
    assert node.parent_id is None


def test_mindmap_edge_source_target():
    edge = MindmapEdge(source="t1", target="root", relation="part_of", label="thuộc về")
    assert edge.source == "t1"
    assert edge.target == "root"


def test_mindmap_structure_valid():
    data = {
        "nodes": [{"id": "root", "label": "ML", "level": 0, "parent_id": None}],
        "edges": [{"source": "t1", "target": "root", "relation": "part_of", "label": "thuộc về"}],
    }
    m = MindmapStructure(**data)
    assert len(m.nodes) == 1
    assert len(m.edges) == 1


def test_mindmap_node_enriched_rejects_invalid_importance():
    with pytest.raises(ValidationError):
        MindmapNodeEnriched(
            id="t1", label="Test", level=1, parent_id="root",
            description="desc", example=None,
            importance="critical",   # invalid
            type="concept",
        )


def test_mindmap_node_enriched_rejects_invalid_type():
    with pytest.raises(ValidationError):
        MindmapNodeEnriched(
            id="t1", label="Test", level=1, parent_id="root",
            description="desc", example=None,
            importance="high",
            type="diagram",          # invalid
        )


def test_mindmap_enriched_valid():
    data = {
        "nodes": [{
            "id": "root", "label": "ML", "level": 0, "parent_id": None,
            "description": "Machine Learning", "example": None,
            "importance": "high", "type": "concept",
        }],
        "edges": [],
    }
    m = MindmapEnriched(**data)
    assert m.nodes[0].importance == "high"
    assert m.nodes[0].type == "concept"
    assert m.nodes[0].example is None
