"""Tool d'execution de code dans un environnement securise."""
import json
import tempfile
import os
from pathlib import Path
from typing import Dict, Any, List, Optional
from dataclasses import dataclass

from security.permissions import PermissionManager, ActionType
from security.audit import audit_logger
from security.sandbox import Sandbox, CodeValidator
from .shell_executor import ShellExecutor, ShellResult


@dataclass
class CodeResult:
    """Resultat d'execution de code."""
    success: bool
    output: str
    error: str
    language: str
    requires_confirmation: bool = False


class CodeRunner:
    """Executeur de code multi-langages securise."""
    
    SUPPORTED_LANGUAGES = {
        "python": {
            "extension": ".py",
            "command": "python",
            "validator": CodeValidator.validate_python_code
        },
        "javascript": {
            "extension": ".js",
            "command": "node",
            "validator": lambda x: (True, "JS validation not implemented")
        },
        "powershell": {
            "extension": ".ps1",
            "command": "powershell",
            "validator": lambda x: (True, "PS validation not implemented")
        },
    }
    
    def __init__(self, workspace_dir: str = "./workspace"):
        self.workspace = Path(workspace_dir).resolve()
        self.workspace.mkdir(exist_ok=True)
        self.permissions = PermissionManager()
        self.sandbox = Sandbox(str(self.workspace))
        self.shell = ShellExecutor(workspace_dir)
    
    def execute(
        self,
        code: str,
        language: str = "python",
        timeout: int = 30,
        confirm: bool = False
    ) -> CodeResult:
        """Execute du code dans le langage-specifie."""
        language = language.lower()
        
        if language not in self.SUPPORTED_LANGUAGES:
            return CodeResult(
                False, "", f"Language {language} not supported", language
            )
        
        lang_config = self.SUPPORTED_LANGUAGES[language]
        
        # Valider le code
        valid, msg = lang_config["validator"](code)
        if not valid:
            audit_logger.log_action_simple(
                "code_exec", f"{language} code blocked", "blocked", {"reason": msg}
            )
            return CodeResult(False, "", msg, language)
        
        # Verifier permissions
        allowed, reason, level = self.permissions.check_permission(
            ActionType.CODE_EXEC, {"language": language}
        )
        if not allowed:
            return CodeResult(False, "", reason, language)
        
        # Confirmation necessaire
        if not confirm:
            audit_logger.log_action_simple(
                "code_exec", f"{language} code pending confirmation", "pending_confirmation"
            )
            return CodeResult(
                False, "", "Code execution requires user confirmation", language,
                requires_confirmation=True
            )
        
        # Executer selon le langage
        audit_logger.log_action_simple(
            "code_exec", f"Executing {language} code", "running"
        )
        
        if language == "python":
            result = self.shell.execute_python(code, timeout, confirm=True)
        elif language == "javascript":
            result = self._execute_js(code, timeout)
        elif language == "powershell":
            result = self._execute_powershell(code, timeout)
        else:
            return CodeResult(False, "", "Implementation missing", language)
        
        status = "success" if result.success else "failed"
        audit_logger.log_action_simple(
            "code_exec", f"{language} code executed", status,
            {"time_ms": getattr(result, 'execution_time_ms', 0)},
            result.error if result.error else None
        )
        
        return CodeResult(
            result.success,
            result.output,
            result.error,
            language
        )
    
    def _execute_js(self, code: str, timeout: int) -> ShellResult:
        """Execute du code JavaScript avec Node.js."""
        with tempfile.NamedTemporaryFile(
            mode='w',
            suffix='.js',
            dir=self.workspace,
            delete=False
        ) as f:
            f.write(code)
            temp_file = f.name
        
        try:
            return self.shell.execute(f"node {temp_file}", timeout, confirm=True)
        finally:
            try:
                os.unlink(temp_file)
            except:
                pass
    
    def _execute_powershell(self, code: str, timeout: int) -> ShellResult:
        """Execute du code PowerShell."""
        return self.shell.execute(
            f'powershell -Command "{code}"',
            timeout,
            confirm=True
        )
    
    def get_supported_languages(self) -> List[str]:
        """Retourne la liste des langages supportes."""
        return list(self.SUPPORTED_LANGUAGES.keys())
