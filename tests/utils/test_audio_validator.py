"""
Unit tests for the audio validation utility.

This module tests various scenarios for the validate_audio_file function,
including valid files, empty files, size limits, invalid extensions, 
and MIME type spoofing.
"""

import pytest
from unittest.mock import patch
from src.utils.audio_validator import validate_audio_file, MAX_FILE_SIZE_BYTES

# Parameterized test for standard scenarios
@pytest.mark.parametrize(
    "filename, file_size, expected_status, expected_msg_keyword",
    [
        # 1. Happy Path: Valid files with correct extensions and acceptable sizes
        ("lecture.mp3", 1024 * 1024 * 5, True, "hợp lệ"),      # 5MB mp3 file
        ("interview.m4a", 1024 * 1024 * 500, True, "hợp lệ"),  # 500MB m4a file

        # 2. Empty File: Size is 0 or negative
        ("empty.wav", 0, False, "rỗng"),
        ("negative.flac", -500, False, "rỗng"),

        # 3. File Size Exceeded: Size strictly greater than MAX_FILE_SIZE_BYTES
        ("huge_file.mp3", MAX_FILE_SIZE_BYTES + 1, False, "vượt quá"),

        # 4. Invalid Extension: Files not in the ALLOWED_AUDIO_EXTENSIONS set
        ("document.pdf", 1024 * 5, False, "không được hỗ trợ"),
        ("virus.exe", 1024 * 5, False, "không được hỗ trợ"),
    ]
)
def test_validate_audio_file_standard_cases(filename, file_size, expected_status, expected_msg_keyword):
    """
    Tests the standard validation flows including valid cases, size checks, and extension checks.
    Uses parametrization to run multiple scenarios through the same logic block.
    """
    status, msg = validate_audio_file(filename, file_size)
    
    # Verify the boolean result matches expectations
    assert status == expected_status
    
    # Verify the error/success message contains the expected keyword
    assert expected_msg_keyword in msg.lower()


# 5. MIME Type Spoofing Scenario
@patch("mimetypes.guess_type")
def test_validate_audio_file_invalid_mime_type(mock_guess_type):
    """
    Tests the defense mechanism against basic file spoofing.
    
    Even if the file extension is valid (e.g., .mp3), the system should reject it 
    if the underlying MIME type determined by the OS is not an audio format.
    """
    # Mock the system to simulate reading a binary/executable file instead of audio
    mock_guess_type.return_value = ("application/octet-stream", None)
    
    # Pass a file with a valid extension to bypass the extension check (Step 3)
    # The mocked guess_type will trigger the rejection at the MIME type check (Step 4)
    status, msg = validate_audio_file("fake_audio.mp3", 1024 * 5)
    
    # The validation should fail
    assert status is False
    assert "nhận diện" in msg.lower()