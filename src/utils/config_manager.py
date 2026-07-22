# utils/config_manager.py
"""
Configuration Manager
Handles loading and managing configuration from YAML files
"""

import yaml
import os
from pathlib import Path
from typing import Dict, Any, Optional
import logging

from utils.path_handler import resolve_config_paths

logger = logging.getLogger(__name__)


class ConfigManager:
    """
    Simple configuration manager for loading YAML configuration files
    """

    def __init__(self, config_path: str = None):
        """
        Initialize configuration manager

        Args:
            config_path: Path to configuration file
        """
        self.config_path = config_path or "app/utils/config/config.yaml"
        self._config = {}
        self._load_config()

    def _load_config(self):
        """Load configuration from YAML file"""
        try:
            if os.path.exists(self.config_path):
                with open(self.config_path, 'r', encoding='utf-8') as file:
                    self._config = yaml.safe_load(file) or {}

                # Resolve relative paths in configuration
                self._config = resolve_config_paths(self._config)

                logger.info(f"Configuration loaded from {self.config_path}")
            else:
                logger.warning(f"Configuration file not found: {self.config_path}")
                self._config = {}
        except Exception as e:
            logger.error(f"Failed to load configuration: {e}")
            self._config = {}

    def get(self, key: str, default: Any = None) -> Any:
        """
        Get configuration value using dot notation

        Args:
            key: Dot notation key (e.g., 'tts.device.preferred')
            default: Default value if key not found

        Returns:
            Configuration value
        """
        keys = key.split('.')
        value = self._config

        try:
            for k in keys:
                value = value[k]
            return value
        except (KeyError, TypeError):
            return default

    def set(self, key: str, value: Any) -> None:
        """
        Set configuration value using dot notation

        Args:
            key: Dot notation key (e.g., 'tts.device.preferred')
            value: Value to set
        """
        keys = key.split('.')
        config = self._config

        # Navigate to the parent of the target key
        for k in keys[:-1]:
            if k not in config:
                config[k] = {}
            config = config[k]

        # Set the value
        config[keys[-1]] = value

    def get_section(self, section: str) -> Dict[str, Any]:
        """
        Get entire configuration section

        Args:
            section: Section name (e.g., 'tts', 'app')

        Returns:
            Dictionary containing section configuration
        """
        return self.get(section, {})

    def reload_if_needed(self) -> bool:
        """
        Reload configuration if file has changed

        Returns:
            True if configuration was reloaded, False otherwise
        """
        try:
            self._load_config()
            return True
        except Exception as e:
            logger.error(f"Failed to reload configuration: {e}")
            return False

    def validate_config(self) -> Dict[str, Any]:
        """
        Validate configuration

        Returns:
            Validation results
        """
        validation_results = {
            "valid": True,
            "errors": [],
            "warnings": []
        }

        # Basic validation
        required_sections = ['app', 'tts', 'logging']
        for section in required_sections:
            if section not in self._config:
                validation_results["errors"].append(f"Missing required section: {section}")
                validation_results["valid"] = False

        return validation_results

    def get_environment(self) -> str:
        """Get current environment"""
        return os.getenv('ENVIRONMENT', 'development')

    def set_environment(self, environment: str) -> None:
        """Set current environment"""
        os.environ['ENVIRONMENT'] = environment

    def is_feature_enabled(self, feature_name: str) -> bool:
        """Check if a feature is enabled"""
        return self.get(f'features.{feature_name}', False)

    def get_logging_config(self) -> Dict[str, Any]:
        """Get logging configuration"""
        return self.get_section('logging')


# Global config manager instance
_config_manager = None


def get_config() -> ConfigManager:
    """Get the global configuration manager instance"""
    global _config_manager
    if _config_manager is None:
        _config_manager = ConfigManager()
    return _config_manager