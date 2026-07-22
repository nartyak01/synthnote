"""Summary service: local LLM (SummaryService) + forward tới server Học (summarize_transcript)."""

import json

import httpx
from litellm import completion
from litellm.exceptions import ContextWindowExceededError, RateLimitError

from src.config import get_settings
from src.models.schemas import LectureContent
from src.utils.logging import get_logger

logger = get_logger(__name__)

_RESPONSE_LOG_LIMIT = 5000

class SummaryService:
    """Service Tóm tắt văn bản hỗ trợ đa mô hình (Multi-provider LLM)."""
    
    _instance = None

    def __new__(cls, *args, **kwargs):
        if cls._instance is None:
            cls._instance = super(SummaryService, cls).__new__(cls)
        return cls._instance

    def _get_default_system_prompt(self) -> str:
        """Prompt mặc định được tối ưu để sinh ra Structured JSON gộp cả Notes."""
        return """Bạn là một Trợ lý Học tập Học thuật xuất sắc. 
Nhiệm vụ của bạn là phân tích bản bóc băng (transcript) bài giảng và trả về dữ liệu có cấu trúc JSON bao gồm 3 phần chính:
1. 'summary': Bản tóm tắt tổng quan về bài giảng.
2. 'key_concepts': Danh sách các khái niệm chuyên ngành cốt lõi, kèm giải thích dễ hiểu.
3. 'structured_notes': Ghi chú học tập phân cấp chi tiết. Chia bài giảng thành các phần (sections), mỗi phần có tiêu đề (heading), tóm tắt ngắn 1-2 câu, danh sách các điểm chính (bullets), và thuật ngữ (key_terms).

Chỉ trả về dữ liệu dựa trên nội dung được cung cấp, không bịa đặt thêm."""

    def summarize(self, transcript: str, model: str = "gemini/gemini-3.1-flash-lite", system_prompt: str = None) -> dict:
        logger.info(f"Bắt đầu xử lý Semantic (Tóm tắt + Notes) với mô hình: {model}")
        
        sys_prompt = system_prompt if system_prompt else self._get_default_system_prompt()
        
        messages = [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": f"Dưới đây là nội dung bài giảng:\n\n{transcript}"}
        ]

        try:
            # Truyền response_format để ép buộc LLM trả về JSON theo chuẩn Pydantic mới (LectureContent)
            response = completion(
                model=model,
                messages=messages,
                temperature=0.3, 
                response_format=LectureContent 
            )
            
            # Phân tích chuỗi JSON an toàn được trả về từ LLM
            json_response_str = response.choices[0].message.content
            structured_data = json.loads(json_response_str)
            
            prompt_tokens = response.usage.prompt_tokens
            completion_tokens = response.usage.completion_tokens
            
            logger.info(f"Xử lý thành công. Đã dùng {prompt_tokens + completion_tokens} tokens.")
            
            # Trả về Dictionary có đầy đủ dữ liệu để truyền thẳng sang MindmapService
            return {
                "status": "success",
                "model_used": model,
                "usage": {
                    "prompt_tokens": prompt_tokens,
                    "completion_tokens": completion_tokens
                },
                "summary": structured_data["summary"],
                "key_concepts": structured_data["key_concepts"],
                "structured_notes": structured_data["structured_notes"]
            }
            
        except ContextWindowExceededError:
            logger.error("Văn bản quá dài so với giới hạn token của mô hình.")
            raise ValueError("Transcript vượt quá độ dài cho phép của mô hình hiện tại.")
        except RateLimitError:
            logger.error("Hết hạn mức API hoặc gọi quá nhanh.")
            raise RuntimeError("Hệ thống AI đang quá tải, vui lòng thử lại sau.")
        except Exception as e:
            logger.error(f"Lỗi không xác định khi gọi LLM: {str(e)}")
            raise


def _resolve_base_url() -> str:
    settings = get_settings()
    return (settings.summary_service_url or settings.stt_service_url or "").strip().rstrip("/")


def summarize_transcript(
    transcript: str,
    model: str | None = None,
    system_prompt: str | None = None,
) -> dict:
    """Forward transcript tới Summary service của Học."""
    base_url = _resolve_base_url()
    if not base_url:
        raise RuntimeError(
            "STT_SERVICE_URL/SUMMARY_SERVICE_URL chưa cấu hình. "
            "Backend chỉ forward Summary tới server Học."
        )

    settings = get_settings()
    model_name = model or settings.summary_model or settings.model_name or "gemini/gemini-3.1-flash-lite"
    return _forward_summarize(
        transcript,
        model_name,
        system_prompt,
        base_url,
        settings.summary_request_timeout,
    )


def _forward_summarize(
    transcript: str,
    model: str,
    system_prompt: str | None,
    base_url: str,
    timeout_sec: int,
) -> dict:
    url = f"{base_url}/api/v1/summarize"
    payload: dict = {
        "transcript": transcript,
        "model": model,
    }
    if system_prompt is not None:
        payload["system_prompt"] = system_prompt

    logger.info("Forward Summary tới server Học: %s (model=%s)", url, model)

    with httpx.Client(timeout=float(timeout_sec)) as client:
        response = client.post(url, json=payload)

    if response.status_code != 200:
        detail = response.text[:500] if response.text else response.reason_phrase
        logger.error(
            "Server Học (Summary) HTTP %s: %s",
            response.status_code,
            (response.text or response.reason_phrase)[:2000],
        )
        raise RuntimeError(
            f"Server Học (Summary) trả về {response.status_code}: {detail}"
        )

    result = response.json()
    if result.get("status") != "success":
        logger.error(
            "Server Học (Summary) thất bại: %s",
            json.dumps(result, ensure_ascii=False)[:2000],
        )
        raise RuntimeError(f"Server Học (Summary) thất bại: {result}")

    summary_text = result.get("summary") or ""
    logger.info(
        "Server Học (Summary) response: status=%s model=%s usage=%s summary_len=%d",
        result.get("status"),
        result.get("model_used"),
        result.get("usage"),
        len(summary_text),
    )
    logger.info(
        "Server Học (Summary) response body: %s",
        json.dumps(result, ensure_ascii=False)[:_RESPONSE_LOG_LIMIT],
    )
    return result
