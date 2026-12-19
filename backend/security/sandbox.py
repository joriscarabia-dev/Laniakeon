"""Sandbox pour l'execution securisee de code et commandes."""
import subprocess
import tempfile
import os
import sys
from pathlib import Path
from typing import Dict, Any, Optional, Tuple
from dataclasses import dataclass
import json


@dataclass
class SandboxResult:
    """Resultat d'une execution en sandbox."""
    success: bool
    output: str
    error: str
    return_code: int
    execution_time_ms: int


class Sandbox:
    """Sandbox pour execution securisee sur Windows."""
    
    def __init__(self, allowed_dir: str = None):
        self.allowed_dir = Path(allowed_dir or tempfile.gettempdir())
        self.allowed_dir.mkdir(exist_ok=True)
    
    def execute_command(
        self,
        command: str,
        args: list = None,
        timeout: int = 30,
        cwd: str = None
    ) -> SandboxResult:
        """
        Execute une commande de maniere securisee.
        """
        import time
        start_time = time.time()
        
        # Construire la commande complete
        cmd = [command] + (args or [])
        
        # Sur Windows, les commandes internes de cmd.exe doivent passer par cmd /c
        if sys.platform == "win32":
            # Commandes internes de cmd.exe
            cmd_internal = {
                "echo", "dir", "cd", "cls", "copy", "del", "ren", "move",
                "type", "more", "find", "findstr", "tree", "where",
                "ver", "date", "time", "title", "prompt", "set"
            }
            base_cmd = command.lower()
            if base_cmd in cmd_internal or not args:
                # Passer par cmd.exe /c pour les commandes internes
                full_command = " ".join(cmd)
                cmd = ["cmd.exe", "/c", full_command]
        
        # Sur Windows, utiliser creationflags pour eviter les fenetres console
        creationflags = 0
        if sys.platform == "win32":
            creationflags = subprocess.CREATE_NO_WINDOW
        
        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
                cwd=cwd or str(self.allowed_dir),
                creationflags=creationflags
            )
            
            execution_time = int((time.time() - start_time) * 1000)
            
            return SandboxResult(
                success=result.returncode == 0,
                output=result.stdout,
                error=result.stderr,
                return_code=result.returncode,
                execution_time_ms=execution_time
            )
        except subprocess.TimeoutExpired:
            execution_time = int((time.time() - start_time) * 1000)
            return SandboxResult(
                success=False,
                output="",
                error=f"Command timed out after {timeout} seconds",
                return_code=-1,
                execution_time_ms=execution_time
            )
        except Exception as e:
            execution_time = int((time.time() - start_time) * 1000)
            return SandboxResult(
                success=False,
                output="",
                error=str(e),
                return_code=-1,
                execution_time_ms=execution_time
            )
    
    def execute_python_code(self, code: str, timeout: int = 30) -> SandboxResult:
        """Execute du code Python dans un environnement isole."""
        # Creer un fichier temporaire
        with tempfile.NamedTemporaryFile(
            mode='w',
            suffix='.py',
            dir=self.allowed_dir,
            delete=False
        ) as f:
            f.write(code)
            temp_file = f.name
        
        try:
            result = self.execute_command(
                sys.executable,
                [temp_file],
                timeout=timeout
            )
            return result
        finally:
            # Nettoyer le fichier temporaire
            try:
                os.unlink(temp_file)
            except:
                pass
    
    def execute_powershell(self, script: str, timeout: int = 30) -> SandboxResult:
        """Execute un script PowerShell de maniere securisee."""
        return self.execute_command(
            "powershell",
            ["-Command", script],
            timeout=timeout
        )
    
    def validate_path(self, path: str) -> bool:
        """Verifie qu'un chemin est dans la zone autorisee."""
        try:
            abs_path = Path(path).resolve()
            allowed = self.allowed_dir.resolve()
            return str(abs_path).startswith(str(allowed))
        except:
            return False


class CodeValidator:
    """Validateur de code pour detecter du code potentiellement dangereux."""
    
    DANGEROUS_PATTERNS = [
        # Commandes systeme dangereuses
        "rm -rf", "format", "del /", "rmdir /s", 
        "shutdown", "restart", "taskkill /f",
        # Acces registre
        "reg delete", "reg add", "regedit",
        # Modification systeme
        "icacls", "takeown", 
        # Telechargement executable
        "curl -o", "wget -O", 
        # Execution de scripts distants
        "iex", "invoke-webrequest",
    ]
    
    DANGEROUS_PYTHON_PATTERNS = [
        "import os",
        "import subprocess",
        "os.system",
        "os.remove",
        "os.rmdir",
        "shutil.rmtree",
        "subprocess.call",
        "subprocess.run",
        "subprocess.Popen",
        "__import__",
        "eval(",
        "exec(",
        "compile(",
        "open(",  # Peut etre utilise pour ecrire des fichiers
    ]
    
    @classmethod
    def validate_shell_command(cls, command: str) -> Tuple[bool, str]:
        """Valide une commande shell."""
        cmd_lower = command.lower()
        for pattern in cls.DANGEROUS_PATTERNS:
            if pattern in cmd_lower:
                return False, f"Dangerous pattern detected: {pattern}"
        return True, "Command appears safe"
    
    @classmethod
    def validate_python_code(cls, code: str) -> Tuple[bool, str]:
        """Valide du code Python."""
        code_lower = code.lower()
        for pattern in cls.DANGEROUS_PYTHON_PATTERNS:
            if pattern in code_lower:
                return False, f"Potentially dangerous pattern: {pattern}"
        return True, "Code appears safe"
