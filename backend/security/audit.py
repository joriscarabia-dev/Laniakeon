"""Systeme d'audit et de logging pour toutes les actions de l'agent."""
from datetime import datetime
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field, asdict
from pathlib import Path
import json
from loguru import logger
import threading


@dataclass
class AuditEntry:
    """Entree d'audit pour une action."""
    timestamp: str
    action_type: str
    description: str
    status: str  # success, failed, pending_confirmation, blocked
    details: Dict[str, Any] = field(default_factory=dict)
    user_confirmed: bool = False
    execution_time_ms: Optional[int] = None
    error_message: Optional[str] = None


class AuditLogger:
    """Logger d'audit thread-safe."""
    
    def __init__(self, log_dir: str = "logs"):
        self.log_dir = Path(log_dir)
        self.log_dir.mkdir(exist_ok=True)
        self.audit_file = self.log_dir / f"audit_{datetime.now().strftime('%Y%m%d')}.jsonl"
        self._lock = threading.Lock()
        
        # Configurer loguru
        logger.remove()
        logger.add(
            self.log_dir / "agent.log",
            rotation="10 MB",
            level="INFO",
            format="{time} | {level} | {message}"
        )
        logger.add(
            self.log_dir / "audit.log",
            rotation="10 MB",
            level="DEBUG",
            format="{time} | AUDIT | {message}"
        )
    
    def log_action(self, entry: AuditEntry):
        """Log une action dans le systeme d'audit."""
        with self._lock:
            # Log dans le fichier JSONL
            with open(self.audit_file, 'a', encoding='utf-8') as f:
                f.write(json.dumps(asdict(entry), ensure_ascii=False) + '\n')
            
            # Log dans loguru
            log_level = "INFO"
            if entry.status == "failed" or entry.status == "blocked":
                log_level = "WARNING"
            elif entry.status == "success":
                log_level = "INFO"
            
            logger.log(
                log_level,
                f"[{entry.action_type}] {entry.description} - Status: {entry.status}"
            )
    
    def log_action_simple(
        self,
        action_type: str,
        description: str,
        status: str,
        details: Dict[str, Any] = None,
        error: str = None
    ):
        """Methode simplifiée pour logger une action."""
        entry = AuditEntry(
            timestamp=datetime.now().isoformat(),
            action_type=action_type,
            description=description,
            status=status,
            details=details or {},
            error_message=error
        )
        self.log_action(entry)
    
    def get_recent_actions(self, limit: int = 100) -> List[Dict[str, Any]]:
        """Recupere les actions recentes."""
        actions = []
        try:
            with open(self.audit_file, 'r', encoding='utf-8') as f:
                lines = f.readlines()
                for line in lines[-limit:]:
                    actions.append(json.loads(line))
        except FileNotFoundError:
            pass
        return actions
    
    def get_actions_by_type(self, action_type: str, limit: int = 50) -> List[Dict[str, Any]]:
        """Recupere les actions d'un type specifique."""
        actions = []
        try:
            with open(self.audit_file, 'r', encoding='utf-8') as f:
                for line in f:
                    entry = json.loads(line)
                    if entry.get('action_type') == action_type:
                        actions.append(entry)
                        if len(actions) >= limit:
                            break
        except FileNotFoundError:
            pass
        return actions
    
    def get_statistics(self) -> Dict[str, Any]:
        """Calcule des statistiques sur les actions."""
        stats = {
            "total_actions": 0,
            "success": 0,
            "failed": 0,
            "blocked": 0,
            "pending_confirmation": 0,
            "by_type": {}
        }
        
        try:
            with open(self.audit_file, 'r', encoding='utf-8') as f:
                for line in f:
                    entry = json.loads(line)
                    stats["total_actions"] += 1
                    status = entry.get("status", "unknown")
                    if status in stats:
                        stats[status] += 1
                    
                    action_type = entry.get("action_type", "unknown")
                    stats["by_type"][action_type] = stats["by_type"].get(action_type, 0) + 1
        except FileNotFoundError:
            pass
        
        return stats


# Instance globale du logger d'audit
audit_logger = AuditLogger()
