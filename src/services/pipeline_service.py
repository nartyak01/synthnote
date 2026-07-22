"""
src/services/pipeline_service.py
"""

import json

from src.services.db import get_db_cursor
from src.services.summary_service import SummaryService
from src.services.mind_map_service import MindmapService
from src.utils.logging import get_logger

logger = get_logger(__name__)

class ContentPipelineService:
    """Service điều phối (Orchestrator) chạy đồng bộ và trả về kết quả ngay lập tức."""
    
    def __init__(self):
        self.summary_service = SummaryService()
        self.mindmap_service = MindmapService()

    def run_full_pipeline(self, lecture_id: str, transcript: str, model: str = "gemini/gemini-3.1-flash-lite") -> dict:
        """Hàm xử lý tuần tự và trả về trọn gói dữ liệu (Summary + Notes + Mindmap)."""
        try:
            logger.info(f"--- BẮT ĐẦU CHẠY THỬ NGHIỆM PIPELINE ĐỒNG BỘ CHO LECTURE {lecture_id} ---")
            
            # --- BƯỚC 1: Xử lý Ngữ nghĩa (Gọi LLM Lần 1 để lấy Summary & Notes) ---
            logger.info("Bước 1: Đang gọi LLM #1 (Summary & Structured Notes)...")
            semantic_data = self.summary_service.summarize(transcript=transcript, model=model)
            
            # Trích xuất structured_notes để mớm cho bước tạo mindmap
            structured_notes = semantic_data.get("structured_notes", [])
            
            if not structured_notes:
                raise ValueError("LLM không trả về structured_notes, không thể tiếp tục tạo Mindmap.")

            # --- BƯỚC 2: Xử lý Đồ thị (Gọi LLM Lần 2 để lấy thẳng Mindmap hoàn chỉnh) ---
            logger.info("Bước 2: Đang gọi LLM #2 (Vẽ Sơ đồ tư duy)...")
            mindmap_data = self.mindmap_service.generate_mindmap(structured_notes=structured_notes, model=model)
            mindmap_usage = mindmap_data.get("usage") or {}
            
            # --- BƯỚC 3: Gộp dữ liệu và Trả về trực tiếp ---
            logger.info("Bước 3: Tổng hợp dữ liệu thành công, trả về cho API...")
            
            final_output = {
                "status": "success",
                "lecture_id": lecture_id,
                "model_used": model,
                "usage": {
                    "summary_step": semantic_data.get("usage", {}),
                    "mindmap_step": {
                        "prompt_tokens": int(mindmap_usage.get("prompt_tokens") or 0),
                        "completion_tokens": int(mindmap_usage.get("completion_tokens") or 0),
                    }
                },
                # Toàn bộ dữ liệu Frontend cần nằm ở đây:
                "data": {
                    "summary": semantic_data["summary"],
                    "key_concepts": semantic_data["key_concepts"],
                    "structured_notes": structured_notes,
                    "mindmap": {
                        "nodes": mindmap_data.get("nodes", []),
                        "edges": mindmap_data.get("edges", [])
                    }
                }
            }
            
            logger.info(f"--- HOÀN TẤT PIPELINE CHO LECTURE {lecture_id} ---")
            return final_output
            
        except Exception as e:
            logger.error(f"PIPELINE THẤT BẠI cho lecture {lecture_id}: {str(e)}")
            # Trả về dictionary chứa thông tin lỗi để API phản hồi cho Frontend biết cụ thể
            return {
                "status": "error",
                "lecture_id": lecture_id,
                "message": f"Quá trình xử lý thất bại: {str(e)}"
            }


def persist_pipeline_result(lecture_id: str, result: dict) -> None:
    """Lưu kết quả pipeline (summary, notes, mindmap) vào DB."""
    if result.get("status") != "success":
        return

    data = result.get("data") or {}
    usage = result.get("usage") or {}
    summary_usage = usage.get("summary_step") or {}
    mindmap_usage = usage.get("mindmap_step") or {}

    summary_text = (data.get("summary") or "").strip()
    key_concepts = data.get("key_concepts") or []
    structured_notes = data.get("structured_notes") or []
    mindmap = data.get("mindmap") or {}

    notes_payload = {"sections": structured_notes}

    with get_db_cursor() as cur:
        cur.execute(
            """
            INSERT INTO public.lecture_summaries (lecture_id, summary, key_concepts, tokens_input, tokens_output)
            VALUES (%s, %s, %s, %s, %s);
            """,
            (
                lecture_id,
                summary_text,
                json.dumps(key_concepts),
                int(summary_usage.get("prompt_tokens") or 0),
                int(summary_usage.get("completion_tokens") or 0),
            ),
        )
        cur.execute(
            """
            INSERT INTO public.lecture_notes (lecture_id, structured_notes, tokens_input, tokens_output)
            VALUES (%s, %s, %s, %s);
            """,
            (
                lecture_id,
                json.dumps(notes_payload),
                int(summary_usage.get("prompt_tokens") or 0),
                int(summary_usage.get("completion_tokens") or 0),
            ),
        )
        cur.execute(
            """
            INSERT INTO public.lecture_concept_maps (lecture_id, concept_map, map_version, tokens_input, tokens_output)
            VALUES (%s, %s, %s, %s, %s);
            """,
            (
                lecture_id,
                json.dumps(mindmap),
                2,
                int(mindmap_usage.get("prompt_tokens") or 0),
                int(mindmap_usage.get("completion_tokens") or 0),
            ),
        )