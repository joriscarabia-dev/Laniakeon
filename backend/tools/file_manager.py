"""Tool de gestion des fichiers avec securite integree."""
import os
import shutil
from pathlib import Path
from typing import Dict, Any, List, Optional
from dataclasses import dataclass

from security.permissions import PermissionManager, ActionType
from security.audit import audit_logger
from security.sandbox import Sandbox, CodeValidator


@dataclass
class FileResult:
    """Resultat d'une operation sur fichier."""
    success: bool
    message: str
    data: Any = None


class FileManager:
    """Gestionnaire de fichiers securise."""
    
    def __init__(self, workspace_dir: str = "./workspace"):
        self.workspace = Path(workspace_dir).resolve()
        self.workspace.mkdir(exist_ok=True)
        self.permissions = PermissionManager()
        self.sandbox = Sandbox(str(self.workspace))
    
    def _validate_path(self, path: str) -> tuple[bool, str]:
        """Valide qu'un chemin est dans le workspace."""
        try:
            abs_path = Path(path).resolve()
            if not str(abs_path).startswith(str(self.workspace)):
                return False, f"Path {path} is outside workspace"
            return True, "Path valid"
        except Exception as e:
            return False, str(e)
    
    def read_file(self, path: str) -> FileResult:
        """Lit un fichier."""
        valid, msg = self._validate_path(path)
        if not valid:
            audit_logger.log_action_simple(
                "file_read", f"Read {path}", "blocked", {"reason": msg}
            )
            return FileResult(False, msg)
        
        allowed, reason, level = self.permissions.check_permission(
            ActionType.FILE_READ, {"path": path}
        )
        if not allowed:
            audit_logger.log_action_simple(
                "file_read", f"Read {path}", "blocked", {"reason": reason}
            )
            return FileResult(False, reason)
        
        try:
            abs_path = Path(path).resolve()
            with open(abs_path, 'r', encoding='utf-8') as f:
                content = f.read()
            
            audit_logger.log_action_simple(
                "file_read", f"Read {path}", "success", {"size": len(content)}
            )
            return FileResult(True, "File read successfully", content)
        except Exception as e:
            audit_logger.log_action_simple(
                "file_read", f"Read {path}", "failed", {"error": str(e)}
            )
            return FileResult(False, str(e))
    
    def write_file(self, path: str, content: str) -> FileResult:
        """Ecrit dans un fichier."""
        valid, msg = self._validate_path(path)
        if not valid:
            audit_logger.log_action_simple(
                "file_write", f"Write {path}", "blocked", {"reason": msg}
            )
            return FileResult(False, msg)
        
        allowed, reason, level = self.permissions.check_permission(
            ActionType.FILE_WRITE, {"path": path}
        )
        if not allowed:
            audit_logger.log_action_simple(
                "file_write", f"Write {path}", "blocked", {"reason": reason}
            )
            return FileResult(False, reason)
        
        try:
            abs_path = Path(path).resolve()
            abs_path.parent.mkdir(parents=True, exist_ok=True)
            with open(abs_path, 'w', encoding='utf-8') as f:
                f.write(content)
            
            audit_logger.log_action_simple(
                "file_write", f"Write {path}", "success", {"size": len(content)}
            )
            return FileResult(True, "File written successfully")
        except Exception as e:
            audit_logger.log_action_simple(
                "file_write", f"Write {path}", "failed", {"error": str(e)}
            )
            return FileResult(False, str(e))
    
    def delete_file(self, path: str, confirm: bool = False) -> FileResult:
        """Supprime un fichier (necessite confirmation)."""
        valid, msg = self._validate_path(path)
        if not valid:
            return FileResult(False, msg)
        
        if not confirm and self.permissions.requires_confirmation(ActionType.FILE_DELETE):
            audit_logger.log_action_simple(
                "file_delete", f"Delete {path}", "pending_confirmation"
            )
            return FileResult(
                False, 
                "Delete operation requires user confirmation", 
                {"requires_confirmation": True, "path": path}
            )
        
        try:
            abs_path = Path(path).resolve()
            if abs_path.is_file():
                abs_path.unlink()
            elif abs_path.is_dir():
                shutil.rmtree(abs_path)
            
            audit_logger.log_action_simple(
                "file_delete", f"Delete {path}", "success"
            )
            return FileResult(True, "File deleted successfully")
        except Exception as e:
            audit_logger.log_action_simple(
                "file_delete", f"Delete {path}", "failed", {"error": str(e)}
            )
            return FileResult(False, str(e))
    
    def list_directory(self, path: str = None) -> FileResult:
        """Liste le contenu d'un repertoire."""
        target = path or str(self.workspace)
        valid, msg = self._validate_path(target)
        if not valid:
            return FileResult(False, msg)
        
        try:
            abs_path = Path(target).resolve()
            items = []
            for item in abs_path.iterdir():
                items.append({
                    "name": item.name,
                    "type": "directory" if item.is_dir() else "file",
                    "size": item.stat().st_size if item.is_file() else 0
                })
            
            audit_logger.log_action_simple(
                "file_read", f"List {target}", "success", {"count": len(items)}
            )
            return FileResult(True, "Directory listed", items)
        except Exception as e:
            return FileResult(False, str(e))
    
    def create_directory(self, path: str) -> FileResult:
        """Cree un repertoire."""
        valid, msg = self._validate_path(path)
        if not valid:
            return FileResult(False, msg)
        
        try:
            abs_path = Path(path).resolve()
            abs_path.mkdir(parents=True, exist_ok=True)
            audit_logger.log_action_simple(
                "file_write", f"Create dir {path}", "success"
            )
            return FileResult(True, "Directory created")
        except Exception as e:
            return FileResult(False, str(e))
