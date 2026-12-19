"""Planificateur de taches pour l'agent IA."""
import json
import re
from typing import Dict, Any, List, Optional
from dataclasses import dataclass, field
from enum import Enum

from llm.clients import LLMClient, MistralClient
from security.audit import audit_logger


class TaskStatus(Enum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    FAILED = "failed"
    BLOCKED = "blocked"


class TaskPriority(Enum):
    LOW = 1
    MEDIUM = 2
    HIGH = 3
    CRITICAL = 4


@dataclass
class Task:
    """Representation d'une tache."""
    id: str
    description: str
    status: TaskStatus = TaskStatus.PENDING
    priority: TaskPriority = TaskPriority.MEDIUM
    tool: str = ""
    parameters: Dict[str, Any] = field(default_factory=dict)
    result: Any = None
    error: str = ""
    requires_confirmation: bool = False
    subtasks: List['Task'] = field(default_factory=list)
    parent_id: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id,
            "description": self.description,
            "status": self.status.value,
            "priority": self.priority.value,
            "tool": self.tool,
            "parameters": self.parameters,
            "result": str(self.result) if self.result else None,
            "error": self.error,
            "requires_confirmation": self.requires_confirmation,
            "subtasks": [s.to_dict() for s in self.subtasks],
        }


class TaskPlanner:
    """Planificateur qui decompose les taches en actions executables."""
    
    AVAILABLE_TOOLS = {
        "file_read": {
            "description": "Lire le contenu d'un fichier",
            "parameters": {"path": "chemin du fichier"}
        },
        "file_write": {
            "description": "Ecrire dans un fichier",
            "parameters": {"path": "chemin", "content": "contenu"}
        },
        "file_delete": {
            "description": "Supprimer un fichier",
            "parameters": {"path": "chemin du fichier", "confirm": "confirmation"}
        },
        "list_directory": {
            "description": "Lister le contenu d'un repertoire",
            "parameters": {"path": "chemin (optionnel)"}
        },
        "shell_exec": {
            "description": "Executer une commande shell",
            "parameters": {"command": "commande a executer", "confirm": "confirmation"}
        },
        "code_exec": {
            "description": "Executer du code programme",
            "parameters": {"code": "code source", "language": "python/javascript/powershell"}
        },
        "web_fetch": {
            "description": "Recuperer une page web",
            "parameters": {"url": "URL a fetcher"}
        },
        "web_search": {
            "description": "Effectuer une recherche web",
            "parameters": {"query": "requete de recherche"}
        },
    }
    
    def __init__(self, llm_client: LLMClient = None):
        self.llm = llm_client or MistralClient()
        self.task_counter = 0
    
    def _generate_id(self) -> str:
        self.task_counter += 1
        return f"task_{self.task_counter}"
    
    def plan(self, user_request: str) -> List[Task]:
        """
        Decompose une demande utilisateur en taches executables.
        Utilise le LLM pour analyser et planifier.
        """
        audit_logger.log_action_simple(
            "planning", f"Planning task: {user_request}", "running"
        )
        
        # Construire le prompt pour le LLM
        tools_desc = json.dumps(self.AVAILABLE_TOOLS, indent=2, ensure_ascii=False)
        
        system_prompt = f"""Tu es un planificateur de taches pour un agent IA securise.
Ton role est de decomposer une demande utilisateur en une serie de taches executables.

OUTILS DISPONIBLES:
{tools_desc}

REGLES:
1. Decompose la demande en taches atomiques et ordonnees
2. Choisis l'outil approprie pour chaque tache
3. Identifie les taches qui necessitent une confirmation utilisateur
4. Retourne UNIQUEMENT un JSON valide avec la structure:
   {{"tasks": [{{"description": "...", "tool": "...", "parameters": {{...}}, "requires_confirmation": false}}]}}

EXEMPLE:
Demande: "Cree un fichier test.txt avec le contenu 'Hello World'"
Reponse: {{"tasks": [{{"description": "Creer le fichier test.txt", "tool": "file_write", "parameters": {{"path": "./workspace/test.txt", "content": "Hello World"}}, "requires_confirmation": false}}]}}
"""
        
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_request}
        ]
        
        try:
            response = self.llm.chat(messages, temperature=0.3, max_tokens=2000)
            
            # Parser la reponse JSON
            tasks = self._parse_llm_response(response.content)
            
            audit_logger.log_action_simple(
                "planning", f"Planned {len(tasks)} tasks", "success",
                {"task_count": len(tasks)}
            )
            
            return tasks
            
        except Exception as e:
            audit_logger.log_action_simple(
                "planning", f"Planning failed: {user_request}", "failed",
                {"error": str(e)}
            )
            # Fallback: creer une tache generique
            return [self._create_fallback_task(user_request)]
    
    def _parse_llm_response(self, content: str) -> List[Task]:
        """Parse la reponse du LLM pour extraire les taches."""
        try:
            # Extraire le JSON de la reponse
            json_match = re.search(r'\{.*\}', content, re.DOTALL)
            if json_match:
                data = json.loads(json_match.group())
                tasks = []
                for item in data.get("tasks", []):
                    task = Task(
                        id=self._generate_id(),
                        description=item.get("description", ""),
                        tool=item.get("tool", ""),
                        parameters=item.get("parameters", {}),
                        requires_confirmation=item.get("requires_confirmation", False)
                    )
                    tasks.append(task)
                return tasks
        except json.JSONDecodeError as e:
            audit_logger.log_action_simple(
                "planning", "Failed to parse LLM JSON", "failed",
                {"content": content[:200], "error": str(e)}
            )
        
        return []
    
    def _create_fallback_task(self, request: str) -> Task:
        """Cree une tache de fallback en cas d'echec du parsing."""
        return Task(
            id=self._generate_id(),
            description=f"Traiter la demande: {request}",
            tool="llm_reasoning",
            parameters={"original_request": request},
            requires_confirmation=True
        )
    
    def refine_plan(self, tasks: List[Task], feedback: str) -> List[Task]:
        """Raffine un plan existant base sur le feedback."""
        # TODO: Implementer le raffinement
        return tasks
