import json
from unittest.mock import patch, MagicMock

from src.services.lecture_pipeline import _build_mindmap_structure, _enrich_mindmap_nodes


SAMPLE_STRUCTURE = {
    "nodes": [
        {"id": "root", "label": "Linear Regression", "level": 0, "parent_id": None},
        {"id": "t1", "label": "Loss Function", "level": 1, "parent_id": "root"},
        {"id": "t2", "label": "Gradient Descent", "level": 1, "parent_id": "root"},
        {"id": "t1s1", "label": "MSE", "level": 2, "parent_id": "t1"},
        {"id": "t2s1", "label": "Learning Rate", "level": 2, "parent_id": "t2"},
    ],
    "edges": [
        {"source": "t1", "target": "t2", "relation": "optimized_by", "label": "được tối ưu bởi"}
    ],
}


def _mock_completion(payload: dict):
    mock = MagicMock()
    mock.choices[0].message.content = json.dumps(payload)
    return mock


def test_build_mindmap_structure_returns_nodes_and_edges():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_STRUCTURE)):
        result = _build_mindmap_structure(
            summary="Bài giảng về hồi quy tuyến tính.",
            key_concepts=[{"concept": "Loss Function", "description": "MSE"}],
            model="gemini/gemini-3.1-flash-lite",
        )
    assert "nodes" in result
    assert "edges" in result


def test_build_mindmap_structure_has_root_node():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_STRUCTURE)):
        result = _build_mindmap_structure(
            summary="Bài giảng về hồi quy tuyến tính.",
            key_concepts=[{"concept": "MSE", "description": "Mean Squared Error"}],
            model="gemini/gemini-3.1-flash-lite",
        )
    assert any(n["id"] == "root" for n in result["nodes"])


def test_build_mindmap_structure_has_three_levels():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_STRUCTURE)):
        result = _build_mindmap_structure(
            summary="Bài giảng về hồi quy tuyến tính.",
            key_concepts=[{"concept": "MSE", "description": "Mean Squared Error"}],
            model="gemini/gemini-3.1-flash-lite",
        )
    levels = {n["level"] for n in result["nodes"]}
    assert {0, 1, 2}.issubset(levels)


SAMPLE_ENRICHED = {
    "nodes": [
        {
            "id": "root", "label": "Linear Regression", "level": 0, "parent_id": None,
            "description": "Mô hình dự đoán giá trị liên tục.", "example": None,
            "importance": "high", "type": "concept",
        },
        {
            "id": "t1", "label": "Loss Function", "level": 1, "parent_id": "root",
            "description": "Đo sai số dự đoán.", "example": "J(θ) = ½m·Σ(hθ(xᵢ)−yᵢ)²",
            "importance": "high", "type": "formula",
        },
        {
            "id": "t2", "label": "Gradient Descent", "level": 1, "parent_id": "root",
            "description": "Thuật toán tối ưu θ.", "example": "θⱼ := θⱼ − α·∂J/∂θⱼ",
            "importance": "high", "type": "process",
        },
        {
            "id": "t1s1", "label": "MSE", "level": 2, "parent_id": "t1",
            "description": "Mean Squared Error.", "example": None,
            "importance": "medium", "type": "term",
        },
        {
            "id": "t2s1", "label": "Learning Rate", "level": 2, "parent_id": "t2",
            "description": "Tốc độ học α.", "example": "α = 0.01",
            "importance": "high", "type": "term",
        },
    ],
    "edges": [
        {"source": "t1", "target": "t2", "relation": "optimized_by", "label": "được tối ưu bởi"}
    ],
}


def test_enrich_mindmap_nodes_adds_required_fields():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_ENRICHED)):
        result = _enrich_mindmap_nodes(
            mindmap_structure=SAMPLE_STRUCTURE,
            model="gemini/gemini-3.1-flash-lite",
        )
    assert all("description" in n for n in result["nodes"])
    assert all("importance" in n for n in result["nodes"])
    assert all("type" in n for n in result["nodes"])


def test_enrich_mindmap_nodes_importance_valid_values():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_ENRICHED)):
        result = _enrich_mindmap_nodes(
            mindmap_structure=SAMPLE_STRUCTURE,
            model="gemini/gemini-3.1-flash-lite",
        )
    valid = {"high", "medium", "low"}
    assert all(n["importance"] in valid for n in result["nodes"])


def test_enrich_mindmap_nodes_preserves_node_ids():
    with patch("src.services.lecture_pipeline.completion", return_value=_mock_completion(SAMPLE_ENRICHED)):
        result = _enrich_mindmap_nodes(
            mindmap_structure=SAMPLE_STRUCTURE,
            model="gemini/gemini-3.1-flash-lite",
        )
    input_ids = {n["id"] for n in SAMPLE_STRUCTURE["nodes"]}
    result_ids = {n["id"] for n in result["nodes"]}
    assert input_ids == result_ids
