"""Gestion des permissions et whitelist pour la securite."""
from enum import Enum
from typing import Set, List, Dict, Any
from dataclasses import dataclass, field
from pathlib import Path
import json


class PermissionLevel(Enum):
    """Niveaux de permission pour les actions."""
    READ_ONLY = "read_only"      # Lecture seule
    SAFE = "safe"                # Actions sans risque (creation fichier, etc.)
    MODERATE = "moderate"        # Actions moderees (execution commande simple)
    DANGEROUS = "dangerous"      # Actions dangereuses (suppression, modification systeme)
    CRITICAL = "critical"        # Actions critiques (require validation utilisateur)


class ActionType(Enum):
    """Types d'actions que l'agent peut effectuer."""
    FILE_READ = "file_read"
    FILE_WRITE = "file_write"
    FILE_DELETE = "file_delete"
    SHELL_EXEC = "shell_exec"
    WEB_FETCH = "web_fetch"
    WEB_SEARCH = "web_search"
    CODE_EXEC = "code_exec"
    MEDIA_PLAY = "media_play"
    APP_LAUNCH = "app_launch"
    SYSTEM_MODIFY = "system_modify"


@dataclass
class PermissionRule:
    """Regle de permission pour un type d'action."""
    action_type: ActionType
    level: PermissionLevel
    requires_confirmation: bool = False
    allowed_paths: Set[str] = field(default_factory=set)
    blocked_paths: Set[str] = field(default_factory=set)
    allowed_commands: Set[str] = field(default_factory=set)
    blocked_commands: Set[str] = field(default_factory=set)
    description: str = ""


class PermissionManager:
    """Gestionnaire central des permissions."""

    def __init__(self, config_path: str = None):
        self.rules: Dict[ActionType, PermissionRule] = {}
        self.config_path = config_path or "config/permissions.json"
        self._load_default_rules()
        self._load_custom_rules()

    def _load_default_rules(self):
        """Charge les regles par defaut."""
        default_rules = [
            PermissionRule(
                action_type=ActionType.FILE_READ,
                level=PermissionLevel.READ_ONLY,
                allowed_paths={"*"},  # Autorise partout en lecture
                description="Lecture de fichiers"
            ),
            PermissionRule(
                action_type=ActionType.FILE_WRITE,
                level=PermissionLevel.SAFE,
                allowed_paths={"./workspace/*", "./temp/*", "./output/*"},
                description="Ecriture de fichiers (zones autorisees)"
            ),
            PermissionRule(
                action_type=ActionType.FILE_DELETE,
                level=PermissionLevel.CRITICAL,
                requires_confirmation=True,
                description="Suppression de fichiers"
            ),
            PermissionRule(
                action_type=ActionType.SHELL_EXEC,
                level=PermissionLevel.MODERATE,
                allowed_commands={
                    "dir", "ls", "echo", "type", "cat",
                    "python", "python3", "node", "npm",
                    "pip", "git", "curl"
                },
                blocked_commands={
                    "format", "del", "rm", "rmdir", "regedit",
                    "shutdown", "restart", "taskkill"
                },
                description="Execution de commandes shell"
            ),
            PermissionRule(
                action_type=ActionType.WEB_FETCH,
                level=PermissionLevel.SAFE,
                description="Recuperation de pages web"
            ),
            PermissionRule(
                action_type=ActionType.WEB_SEARCH,
                level=PermissionLevel.SAFE,
                description="Recherche web"
            ),
            PermissionRule(
                action_type=ActionType.CODE_EXEC,
                level=PermissionLevel.MODERATE,
                requires_confirmation=True,
                description="Execution de code programme"
            ),
            PermissionRule(
                action_type=ActionType.MEDIA_PLAY,
                level=PermissionLevel.SAFE,
                description="Lecture de media"
            ),
            PermissionRule(
                action_type=ActionType.APP_LAUNCH,
                level=PermissionLevel.MODERATE,
                allowed_commands={
                    "notepad", "calc", "mspaint", "chrome", "firefox",
                    "code", "explorer"
                },
                description="Lancement d'applications"
            ),
            PermissionRule(
                action_type=ActionType.SYSTEM_MODIFY,
                level=PermissionLevel.CRITICAL,
                requires_confirmation=True,
                description="Modification systeme"
            ),
        ]
        
        for rule in default_rules:
            self.rules[rule.action_type] = rule

    def _load_custom_rules(self):
        """Charge les regles personnalisees depuis le fichier de config."""
        try:
            config_file = Path(self.config_path)
            if config_file.exists():
                with open(config_file, 'r') as f:
                    custom_config = json.load(f)
                # TODO: Parser les regles personnalisees
        except Exception as e:
            print(f"Warning: Could not load custom permissions: {e}")

    def check_permission(
        self,
        action_type: ActionType,
        context: Dict[str, Any] = None
    ) -> tuple[bool, str, PermissionLevel]:
        """
        Verifie si une action est autorisee.
        Returns: (allowed, reason, permission_level)
        """
        if action_type not in self.rules:
            return False, f"Action type {action_type} not recognized", PermissionLevel.CRITICAL
        
        rule = self.rules[action_type]
        context = context or {}
        
        # Verifier les chemins bloques
        if "path" in context:
            path = context["path"]
            for blocked in rule.blocked_paths:
                if blocked in path or path.startswith(blocked):
                    return False, f"Path {path} is blocked", rule.level
            
            # Verifier les chemins autorises
            if rule.allowed_paths and rule.allowed_paths != {"*"}:
                allowed = any(
                    allowed_path.replace("*", "") in path 
                    for allowed_path in rule.allowed_paths
                )
                if not allowed:
                    return False, f"Path {path} not in allowed list", rule.level
        
        # Verifier les commandes
        if "command" in context:
            cmd = context["command"]
            cmd_base = cmd.split()[0] if cmd else ""
            
            if cmd_base in rule.blocked_commands:
                return False, f"Command {cmd_base} is blocked", rule.level
            
            if rule.allowed_commands and cmd_base not in rule.allowed_commands:
                return False, f"Command {cmd_base} not in allowed list", rule.level
        
        return True, "Permission granted", rule.level
    
    def requires_confirmation(self, action_type: ActionType) -> bool:
        """Verifie si une action necessite confirmation utilisateur."""
        if action_type in self.rules:
            return self.rules[action_type].requires_confirmation
        return True  # Par defaut, demander confirmation
    
    def get_permission_level(self, action_type: ActionType) -> PermissionLevel:
        """Retourne le niveau de permission pour une action."""
        if action_type in self.rules:
            return self.rules[action_type].level
        return PermissionLevel.CRITICAL

    def add_rule(self, rule: PermissionRule):
        """Ajoute ou met a jour une regle."""
        self.rules[rule.action_type] = rule
