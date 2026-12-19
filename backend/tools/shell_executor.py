"""Tool d'execution de commandes shell securisees."""
import subprocess
import sys
from typing import Dict, Any, List, Optional
from dataclasses import dataclass

from security.permissions import PermissionManager, ActionType
from security.audit import audit_logger
from security.sandbox import Sandbox, CodeValidator


@dataclass
class ShellResult:
    """Resultat d'une commande shell."""
    success: bool
    output: str
    error: str
    return_code: int
    requires_confirmation: bool = False


class ShellExecutor:
    """Executeur de commandes shell avec sandbox."""
    
    # Commandes autorisees par defaut
    SAFE_COMMANDS = {
        "dir", "ls", "echo", "type", "cat", "more", "find", "findstr",
        "python", "python3", "py", "node", "npm", "npx",
        "pip", "pip3", "git", "curl", "wget",
        "cd", "pwd", "mkdir", "copy", "xcopy",
        "tree", "where", "whoami", "hostname", "date", "time",
        "cls", "clear", "ver", "echo",
    }
    
    # Commandes bloquees
    BLOCKED_COMMANDS = {
        "format", "del", "rm", "rmdir", "deltree",
        "shutdown", "restart", "logoff", "taskkill",
        "regedit", "reg", "msconfig", "sysedit",
        "icacls", "takeown", "cacls",
        "net", "netstat", "ipconfig", "ping",  # Commandes reseau sensibles
        "attrib", "cipher", "compact",
        "sfc", "chkdsk", "diskpart", "format",
    }
    
    def __init__(self, workspace_dir: str = "./workspace"):
        self.workspace = workspace_dir
        self.permissions = PermissionManager()
        self.sandbox = Sandbox(workspace_dir)
    
    def _get_base_command(self, command: str) -> str:
        """Extrait la commande de base."""
        parts = command.strip().split()
        return parts[0].lower() if parts else ""
    
    def execute(self, command: str, timeout: int = 30, confirm: bool = False) -> ShellResult:
        """Execute une commande shell."""
        base_cmd = self._get_base_command(command)
        
        # Verifier si la commande est bloquee
        if base_cmd in self.BLOCKED_COMMANDS:
            audit_logger.log_action_simple(
                "shell_exec", f"Blocked: {command}", "blocked",
                {"reason": f"Command {base_cmd} is blocked"}
            )
            return ShellResult(
                False, "", f"Command '{base_cmd}' is blocked for security reasons", -1
            )
        
        # Verifier avec le validateur
        valid, msg = CodeValidator.validate_shell_command(command)
        if not valid:
            audit_logger.log_action_simple(
                "shell_exec", f"Blocked: {command}", "blocked", {"reason": msg}
            )
            return ShellResult(False, "", msg, -1)
        
        # Verifier les permissions
        allowed, reason, level = self.permissions.check_permission(
            ActionType.SHELL_EXEC, {"command": command}
        )
        if not allowed:
            audit_logger.log_action_simple(
                "shell_exec", f"Blocked: {command}", "blocked", {"reason": reason}
            )
            return ShellResult(False, "", reason, -1)
        
        # Verifier si confirmation necessaire
        needs_confirmation = self.permissions.requires_confirmation(ActionType.SHELL_EXEC)
        if needs_confirmation and not confirm:
            audit_logger.log_action_simple(
                "shell_exec", f"Pending: {command}", "pending_confirmation"
            )
            return ShellResult(
                False, "", "Command requires user confirmation", -1,
                requires_confirmation=True
            )
        
        # Executer la commande
        audit_logger.log_action_simple(
            "shell_exec", f"Executing: {command}", "running"
        )
        
        result = self.sandbox.execute_command(
            command,
            timeout=timeout,
            cwd=self.workspace
        )
        
        status = "success" if result.success else "failed"
        audit_logger.log_action_simple(
            "shell_exec", f"Executed: {command}", status,
            {"return_code": result.return_code, "time_ms": result.execution_time_ms},
            result.error if result.error else None
        )
        
        return ShellResult(
            result.success,
            result.output,
            result.error,
            result.return_code
        )
    
    def execute_python(self, code: str, timeout: int = 30, confirm: bool = False) -> ShellResult:
        """Execute du code Python securise."""
        # Valider le code
        valid, msg = CodeValidator.validate_python_code(code)
        if not valid:
            audit_logger.log_action_simple(
                "code_exec", "Python code blocked", "blocked", {"reason": msg}
            )
            return ShellResult(False, "", msg, -1)
        
        # Verifier permissions
        allowed, reason, level = self.permissions.check_permission(
            ActionType.CODE_EXEC, {"language": "python"}
        )
        if not allowed:
            return ShellResult(False, "", reason, -1)
        
        # Confirmation necessaire pour execution de code
        if not confirm:
            audit_logger.log_action_simple(
                "code_exec", "Python code pending confirmation", "pending_confirmation"
            )
            return ShellResult(
                False, "", "Code execution requires user confirmation", -1,
                requires_confirmation=True
            )
        
        audit_logger.log_action_simple(
            "code_exec", "Executing Python code", "running"
        )
        
        result = self.sandbox.execute_python_code(code, timeout=timeout)
        
        status = "success" if result.success else "failed"
        audit_logger.log_action_simple(
            "code_exec", "Python code executed", status,
            {"time_ms": result.execution_time_ms},
            result.error if result.error else None
        )
        
        return ShellResult(
            result.success,
            result.output,
            result.error,
            result.return_code
        )
    
    def get_safe_commands(self) -> List[str]:
        """Retourne la liste des commandes sures."""
        return list(self.SAFE_COMMANDS)
