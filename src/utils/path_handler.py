# utils/path_handler.py
"""
Path Resolver Utility
Handles conversion between relative and absolute paths for model configurations
"""

import os
from pathlib import Path
from typing import Union, Dict, Any
import logging

logger = logging.getLogger(__name__)


class PathResolver:
    """
    Utility class for resolving relative paths to absolute paths
    based on the project root directory
    """

    def __init__(self, project_root: str = None):
        """
        Initialize path resolver

        Args:
            project_root: Root directory of the project. If None, auto-detect.
        """
        if project_root is None:
            # Auto-detect project root by looking for pyproject.toml or main.py
            current_dir = Path(__file__).parent
            while current_dir != current_dir.parent:
                if (current_dir / "pyproject.toml").exists() or (current_dir / "app" / "main.py").exists():
                    project_root = str(current_dir)
                    break
                current_dir = current_dir.parent

            if project_root is None:
                # Fallback to current working directory
                project_root = os.getcwd()

        self.project_root = Path(project_root).resolve()
        logger.info(f"PathResolver initialized with project root: {self.project_root}")

    def resolve_path(self, path: Union[str, Path]) -> str:
        """
        Resolve a path to absolute path

        Args:
            path: Path to resolve (can be relative or absolute)

        Returns:
            Absolute path as string
        """
        if not path:
            return ""

        path = Path(path)

        # If already absolute, return as-is
        if path.is_absolute():
            return str(path)

        # If relative, resolve against project root
        resolved = (self.project_root / path).resolve()
        return str(resolved)

    def resolve_path_with_base(self, path: Union[str, Path], base_path: Union[str, Path]) -> str:
        """
        Resolve a path to absolute path using a custom base path

        Args:
            path: Path to resolve (can be relative or absolute)
            base_path: Base path to resolve relative paths against

        Returns:
            Absolute path as string
        """
        if not path:
            return ""

        path = Path(path)
        base_path = Path(base_path).resolve()

        # If already absolute, return as-is
        if path.is_absolute():
            return str(path)

        # If relative, resolve against base path
        resolved = (base_path / path).resolve()
        return str(resolved)

    def resolve_config_paths(self, config: Dict[str, Any], path_keys: list = None, base_path: str = None) -> Dict[
        str, Any]:
        """
        Resolve all path values in a configuration dictionary

        Args:
            config: Configuration dictionary
            path_keys: List of keys that contain paths. If None, auto-detect.
            base_path: Base path for resolving relative paths. If None, use project root.

        Returns:
            Configuration with resolved paths
        """
        if path_keys is None:
            # Common path keys in StyleTTS2 configs
            path_keys = [
                'ASR_config', 'ASR_path', 'F0_path', 'PLBERT_dir',
                'pretrained_model', 'log_dir', 'first_stage_path',
                'OOD_data', 'train_data', 'val_data', 'root_path'
            ]

        resolved_config = config.copy()

        for key, value in config.items():
            if key in path_keys and isinstance(value, str) and value:
                if base_path:
                    # Use custom base path for resolution
                    resolved_config[key] = self.resolve_path_with_base(value, base_path)
                else:
                    resolved_config[key] = self.resolve_path(value)
            elif isinstance(value, dict):
                # Recursively resolve nested dictionaries
                resolved_config[key] = self.resolve_config_paths(value, path_keys, base_path)
            elif isinstance(value, list):
                # Handle lists that might contain paths
                resolved_list = []
                for item in value:
                    if isinstance(item, str) and any(path_key in key for path_key in path_keys):
                        if base_path:
                            resolved_list.append(self.resolve_path_with_base(item, base_path))
                        else:
                            resolved_list.append(self.resolve_path(item))
                    else:
                        resolved_list.append(item)
                resolved_config[key] = resolved_list

        return resolved_config

    def get_relative_path(self, absolute_path: Union[str, Path], base_path: Union[str, Path] = None) -> str:
        """
        Convert absolute path to relative path

        Args:
            absolute_path: Absolute path to convert
            base_path: Base path for relative conversion. If None, use project root.

        Returns:
            Relative path as string
        """
        if not absolute_path:
            return ""

        absolute_path = Path(absolute_path).resolve()

        if base_path is None:
            base_path = self.project_root
        else:
            base_path = Path(base_path).resolve()

        try:
            relative = absolute_path.relative_to(base_path)
            return str(relative)
        except ValueError:
            # If path is not relative to base_path, return absolute path
            return str(absolute_path)

    def ensure_path_exists(self, path: Union[str, Path]) -> bool:
        """
        Ensure that a path exists, create directories if needed

        Args:
            path: Path to check/create

        Returns:
            True if path exists or was created, False otherwise
        """
        try:
            path = Path(path)
            if path.is_file():
                path.parent.mkdir(parents=True, exist_ok=True)
            else:
                path.mkdir(parents=True, exist_ok=True)
            return True
        except Exception as e:
            logger.error(f"Failed to create path {path}: {e}")
            return False


# Global instance
_path_resolver = None


def get_path_resolver() -> PathResolver:
    """Get global path resolver instance"""
    global _path_resolver
    if _path_resolver is None:
        _path_resolver = PathResolver()
    return _path_resolver


def resolve_path(path: Union[str, Path]) -> str:
    """Convenience function to resolve a single path"""
    return get_path_resolver().resolve_path(path)


def resolve_config_paths(config: Dict[str, Any], path_keys: list = None, base_path: str = None) -> Dict[str, Any]:
    """Convenience function to resolve paths in a config dictionary"""
    return get_path_resolver().resolve_config_paths(config, path_keys, base_path)
