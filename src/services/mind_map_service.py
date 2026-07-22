"""
src/services/mindmap_service.py
"""

import json
from src.utils.logging import get_logger
from litellm import completion
from litellm.exceptions import RateLimitError
from src.models.schemas import MindmapEnriched

logger = get_logger(__name__)

class MindmapService:
    """Service tạo Sơ đồ tư duy trực tiếp từ Ghi chú (Single-pass Graph Generation)."""
    
    _instance = None

    def __new__(cls, *args, **kwargs):
        if cls._instance is None:
            cls._instance = super(MindmapService, cls).__new__(cls)
        return cls._instance

    def _get_system_prompt(self) -> str:
        return """Bạn là chuyên gia sư phạm và kỹ sư dữ liệu. 
Nhiệm vụ của bạn là nhận các ghi chú học tập (structured_notes) và chuyển đổi chúng thành một Mindmap phân cấp 3 tầng (root, topic, subtopic).
Yêu cầu bắt buộc:
1. Trả về đúng định dạng JSON tuân thủ schema được yêu cầu.
2. Với mỗi node, phải cung cấp đầy đủ: id (chuỗi ASCII), label (ngắn gọn), parent_id, description (giải thích 1-2 câu), importance và type.
3. Tạo các edges (đường nối) nếu có mối quan hệ ngữ nghĩa chéo giữa các nodes (không phải quan hệ cha-con)."""

    def generate_mindmap(self, structured_notes: list, model: str = "gemini/gemini-3.1-flash-lite") -> dict:
        logger.info(f"Bắt đầu vẽ Mindmap với mô hình: {model}")
        
        # Chuyển list các object ghi chú thành chuỗi JSON để đưa vào prompt
        notes_json_str = json.dumps(structured_notes, ensure_ascii=False)
        
        messages = [
            {"role": "system", "content": self._get_system_prompt()},
            {"role": "user", "content": f"Ghi chú cấu trúc:\n{notes_json_str}"}
        ]

        try:
            # Ép kiểu dữ liệu trả về theo chuẩn MindmapEnriched (gộp Pass A và Pass B)
            response = completion(
                model=model,
                messages=messages,
                temperature=0.3,
                response_format=MindmapEnriched
            )
            
            # LLM trả về chuỗi JSON chuẩn hóa, ta parse nó thành Dictionary Python
            mindmap_data = json.loads(response.choices[0].message.content)
            
            prompt_tokens = response.usage.prompt_tokens
            completion_tokens = response.usage.completion_tokens
            
            logger.info(f"Vẽ Mindmap thành công. Đã dùng {prompt_tokens + completion_tokens} tokens.")

            return {
                **mindmap_data,
                "usage": {
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": completion_tokens,
                },
            }
            
        except RateLimitError:
            logger.error("Hết hạn mức API hoặc gọi quá nhanh khi tạo mindmap.")
            raise RuntimeError("Hệ thống AI đang quá tải, vui lòng thử lại sau.")
        except Exception as e:
            logger.error(f"Lỗi khi sinh Mindmap: {str(e)}")
            raise