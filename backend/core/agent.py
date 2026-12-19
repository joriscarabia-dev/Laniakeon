"""Orchestrateur principal de l'agent IA."""
import asyncio
import json
from typing import Dict, Any, List, Optional, Callable
from dataclasses import dataclass, field
from enum import Enum
from datetime import datetime

from .planner import TaskPlanner, Task, TaskStatus
from tools.file_manager import FileManager
from tools.shell_executor import ShellExecutor
from tools.web_tools import WebBrowser
from tools.code_runner import CodeRunner
from llm.clients import LLMClient, MistralClient, LocalLLMClient
from security.permissions import PermissionManager, ActionType
from security.audit import audit_logger


class AgentState(Enum):
    IDLE = "idle"
    THINKING = "thinking"
    PLANNING = "planning"
    EXECUTING = "executing"
    WAITING_CONFIRMATION = "waiting_confirmation"
    COMPLETED = "completed"
    FAILED = "failed"


@dataclass
class AgentConfig:
    """Configuration de l'agent."""
    llm_provider: str = "mistral"  # mistral, openai, local
    llm_model: str = "mistral-large-latest"
    llm_api_key: str = ""
    local_llm_url: str = "http://localhost:11434"
    workspace_dir: str = "./workspace"
    auto_confirm_safe: bool = True  # Auto-confirmer les actions sures
    max_execution_time: int = 300  # 5 minutes max par tache


class Agent:
    """Agent IA principal qui orchestre les taches."""
    
    def __init__(self, config: AgentConfig = None):
        self.config = config or AgentConfig()
        self.state = AgentState.IDLE
        self.current_task: Optional[Task] = None
        self.task_queue: List[Task] = []
        self.conversation_history: List[Dict[str, str]] = []
        
        # Initialiser les composants
        self._init_llm()
        self._init_tools()
        self.planner = TaskPlanner(self.llm)
        self.permissions = PermissionManager()
        
        # Callbacks
        self.on_state_change: Optional[Callable[[AgentState], None]] = None
        self.on_task_update: Optional[Callable[[Task], None]] = None
        self.on_confirmation_required: Optional[Callable[[Task], None]] = None
        self.on_message: Optional[Callable[[str], None]] = None
    
    def _init_llm(self):
        """Initialise le client LLM selon la configuration."""
        if self.config.llm_provider == "mistral":
            self.llm = MistralClient(
                api_key=self.config.llm_api_key,
                model=self.config.llm_model
            )
        elif self.config.llm_provider == "openai":
            from llm.clients import OpenAIClient
            self.llm = OpenAIClient(
                api_key=self.config.llm_api_key,
                model=self.config.llm_model
            )
        elif self.config.llm_provider == "local":
            self.llm = LocalLLMClient(
                model=self.config.llm_model,
                base_url=self.config.local_llm_url
            )
        else:
            self.llm = MistralClient()
    
    def _init_tools(self):
        """Initialise tous les tools."""
        self.file_manager = FileManager(self.config.workspace_dir)
        self.shell = ShellExecutor(self.config.workspace_dir)
        self.web = WebBrowser()
        self.code_runner = CodeRunner(self.config.workspace_dir)
    
    def _set_state(self, new_state: AgentState):
        """Change l'etat de l'agent et notifie."""
        old_state = self.state
        self.state = new_state
        audit_logger.log_action_simple(
            "agent_state", f"State: {old_state.value} -> {new_state.value}", "info"
        )
        if self.on_state_change:
            self.on_state_change(new_state)
    
    def _notify(self, message: str):
        """Envoie un message a l'interface."""
        if self.on_message:
            self.on_message(message)
    
    def process_request(self, user_request: str) -> Dict[str, Any]:
        """
        Traite une demande utilisateur.
        Returns: Resultat de l'execution.
        """
        audit_logger.log_action_simple(
            "agent_request", f"New request: {user_request}", "received"
        )
        
        # Ajouter a l'historique
        self.conversation_history.append({
            "role": "user",
            "content": user_request
        })
        
        try:
            # Etape 1: Planifier
            self._set_state(AgentState.PLANNING)
            self._notify("Analyse de votre demande...")
            tasks = self.planner.plan(user_request)
            
            if not tasks:
                return {
                    "success": False,
                    "message": "Impossible de planifier la tache",
                    "tasks": []
                }
            
            self.task_queue = tasks
            self._notify(f"Plan cree avec {len(tasks)} tache(s)")
            
            # Etape 2: Executer les taches
            results = self.execute_tasks()
            
            return {
                "success": True,
                "message": "Taches executees",
                "tasks": [t.to_dict() for t in tasks],
                "results": results
            }
            
        except Exception as e:
            self._set_state(AgentState.FAILED)
            audit_logger.log_action_simple(
                "agent_request", f"Request failed", "failed", {"error": str(e)}
            )
            return {
                "success": False,
                "message": str(e),
                "tasks": []
            }
    
    def execute_tasks(self) -> List[Dict[str, Any]]:
        """Execute les taches dans la queue."""
        self._set_state(AgentState.EXECUTING)
        results = []
        
        while self.task_queue:
            task = self.task_queue.pop(0)
            self.current_task = task
            
            self._notify(f"Execution: {task.description}")
            self._update_task_status(task, TaskStatus.IN_PROGRESS)
            
            # Executer la tache
            result = self._execute_single_task(task)
            results.append(result)
            
            if result.get("requires_confirmation"):
                self._set_state(AgentState.WAITING_CONFIRMATION)
                if self.on_confirmation_required:
                    self.on_confirmation_required(task)
                # En production, attendre la confirmation utilisateur
                # Pour l'instant, on marque comme en attente
                self._update_task_status(task, TaskStatus.BLOCKED)
                return results
            
            if result.get("success"):
                self._update_task_status(task, TaskStatus.COMPLETED)
            else:
                self._update_task_status(task, TaskStatus.FAILED)
                self._notify(f"Erreur: {result.get('error', 'Unknown error')}")
        
        self._set_state(AgentState.COMPLETED)
        self._notify("Toutes les taches sont terminees")
        return results
    
    def _execute_single_task(self, task: Task) -> Dict[str, Any]:
        """Execute une tache unique."""
        tool = task.tool
        params = task.parameters
        
        try:
            if tool == "file_read":
                result = self.file_manager.read_file(params.get("path", ""))
                return {
                    "success": result.success,
                    "data": result.data,
                    "message": result.message
                }
            
            elif tool == "file_write":
                result = self.file_manager.write_file(
                    params.get("path", ""),
                    params.get("content", "")
                )
                return {
                    "success": result.success,
                    "message": result.message
                }
            
            elif tool == "file_delete":
                result = self.file_manager.delete_file(
                    params.get("path", ""),
                    confirm=params.get("confirm", False)
                )
                if result.data and result.data.get("requires_confirmation"):
                    return {"requires_confirmation": True, "task": task.to_dict()}
                return {
                    "success": result.success,
                    "message": result.message
                }
            
            elif tool == "list_directory":
                result = self.file_manager.list_directory(params.get("path"))
                return {
                    "success": result.success,
                    "data": result.data,
                    "message": result.message
                }
            
            elif tool == "shell_exec":
                result = self.shell.execute(
                    params.get("command", ""),
                    confirm=params.get("confirm", False)
                )
                if result.requires_confirmation:
                    return {"requires_confirmation": True, "task": task.to_dict()}
                return {
                    "success": result.success,
                    "output": result.output,
                    "error": result.error
                }
            
            elif tool == "code_exec":
                result = self.code_runner.execute(
                    params.get("code", ""),
                    language=params.get("language", "python"),
                    confirm=params.get("confirm", False)
                )
                if result.requires_confirmation:
                    return {"requires_confirmation": True, "task": task.to_dict()}
                return {
                    "success": result.success,
                    "output": result.output,
                    "error": result.error
                }
            
            elif tool == "web_fetch":
                result = self.web.fetch(params.get("url", ""))
                return {
                    "success": result.success,
                    "content": result.content,
                    "title": result.title,
                    "error": result.error
                }
            
            elif tool == "web_search":
                result = self.web.search(params.get("query", ""))
                return {
                    "success": result.success,
                    "content": result.content,
                    "error": result.error
                }
            
            elif tool == "llm_reasoning":
                # Utiliser le LLM pour raisonner sur la tache
                response = self.llm.chat([
                    {"role": "system", "content": "You are a helpful assistant."},
                    {"role": "user", "content": params.get("original_request", "")}
                ])
                return {
                    "success": True,
                    "content": response.content
                }
            
            else:
                return {
                    "success": False,
                    "error": f"Unknown tool: {tool}"
                }
            
        except Exception as e:
            audit_logger.log_action_simple(
                "task_execution", f"Task {task.id} failed", "failed",
                {"error": str(e)}
            )
            return {
                "success": False,
                "error": str(e)
            }
    
    def _update_task_status(self, task: Task, status: TaskStatus):
        """Met a jour le statut d'une tache."""
        task.status = status
        if self.on_task_update:
            self.on_task_update(task)
    
    def confirm_task(self, task_id: str, confirmed: bool = True) -> Dict[str, Any]:
        """Confirme ou refuse une tache en attente."""
        # Trouver la tache
        for task in self.task_queue:
            if task.id == task_id:
                if confirmed:
                    task.parameters["confirm"] = True
                    task.requires_confirmation = False
                    self.task_queue.insert(0, task)
                    self._set_state(AgentState.EXECUTING)
                    return {"success": True, "message": "Task confirmed"}
                else:
                    self._update_task_status(task, TaskStatus.FAILED)
                    return {"success": True, "message": "Task rejected"}
        
        if self.current_task and self.current_task.id == task_id:
            if confirmed:
                self.current_task.parameters["confirm"] = True
                # Re-executer
                result = self._execute_single_task(self.current_task)
                return result
            else:
                self._update_task_status(self.current_task, TaskStatus.FAILED)
                return {"success": True, "message": "Task rejected"}
        
        return {"success": False, "message": "Task not found"}
    
    def get_status(self) -> Dict[str, Any]:
        """Retourne le statut actuel de l'agent."""
        return {
            "state": self.state.value,
            "current_task": self.current_task.to_dict() if self.current_task else None,
            "queue_length": len(self.task_queue),
            "conversation_length": len(self.conversation_history),
        }
    
    def get_audit_log(self, limit: int = 50) -> List[Dict[str, Any]]:
        """Recupere les entrees du journal d'audit."""
        return audit_logger.get_recent_actions(limit)
    
    def get_statistics(self) -> Dict[str, Any]:
        """Recupere les statistiques de l'agent."""
        return audit_logger.get_statistics()
    
    def reset(self):
        """Reinitialise l'etat de l'agent."""
        self.state = AgentState.IDLE
        self.current_task = None
        self.task_queue = []
        self._notify("Agent reinitialise")
