"""
Audio validation utilities.

Provides functions to validate uploaded audio files 
based on extension, MIME type, and file size limits.
"""

import mimetypes
from pathlib import Path
from typing import Tuple

# Constants for validation rules
ALLOWED_AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".flac", ".ogg", ".webm"}
MAX_FILE_SIZE_MB = 1024
MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024

# Patch missing MIME types for specific operating systems
mimetypes.add_type("audio/mp4", ".m4a")
mimetypes.add_type("audio/flac", ".flac")
mimetypes.add_type("audio/webm", ".webm")

def validate_audio_file(filename: str, file_size_bytes: int) -> Tuple[bool, str]:
    """
    Validates an uploaded audio file based on size, extension, and MIME type.

    Args:
        filename (str): The name of the uploaded file (e.g., 'recording.mp3').
        file_size_bytes (int): The size of the file in bytes.

    Returns:
        Tuple[bool, str]: A tuple containing the validation status (True/False) 
                          and an error message if the validation fails.
    """
    # 1. Check for empty file
    if file_size_bytes <= 0:
        return False, "File rỗng (0 bytes). Vui lòng tải lên file hợp lệ."

    # 2. Check for maximum allowed file size
    if file_size_bytes > MAX_FILE_SIZE_BYTES:
        return False, f"Dung lượng file vượt quá giới hạn cho phép ({MAX_FILE_SIZE_MB}MB)."

    filepath = Path(filename)
    extension = filepath.suffix.lower()

    # 3. Check for supported audio extensions
    if extension not in ALLOWED_AUDIO_EXTENSIONS:
        return False, f"Định dạng '{extension}' không được hỗ trợ. Vui lòng dùng: {', '.join(ALLOWED_AUDIO_EXTENSIONS)}."

    # 4. Check MIME type to prevent basic extension spoofing
    mime_type, _ = mimetypes.guess_type(filename)
    if mime_type is None or not mime_type.startswith("audio/"):
        return False, "Hệ thống không nhận diện được đây là file âm thanh thực sự."

    return True, "File hợp lệ."
