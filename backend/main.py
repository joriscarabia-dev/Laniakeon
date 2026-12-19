"""Serveur API FastAPI pour l'agent IA."""
import os
import sys
from pathlib import Path
from typing import Dict, Any, List, Optional
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

# Ajouter le chemin backend au PYTHONPATH
backend_dir = Path(__file__).parent
sys.path.insert(0, str(backend_dir))

from core.agent import Agent, AgentConfig, AgentState
from core.planner import Task, TaskStatus
from security.audit import audit_logger


# Models Pydantic pour l'API
class AgentConfigRequest(BaseModel):
    llm_provider: str = "mistral"
    llm_model: str = "mistral-large-latest"
    llm_api_key: str = ""
    local_llm_url: str = "http://localhost:11434"
    workspace_dir: str = "./workspace"


class TaskRequest(BaseModel):
    request: str = Field(..., description="Demande utilisateur")


class ConfirmationRequest(BaseModel):
    task_id: str
    confirmed: bool = True


class AgentResponse(BaseModel):
    success: bool
    message: str
    state: str
    tasks: List[Dict[str, Any]] = []
    results: List[Dict[str, Any]] = []


# Instance globale de l'agent
agent: Optional[Agent] = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Gestion du cycle de vie de l'application."""
    global agent
    
    # Demarrer
    print("Demarrage de l'agent IA...")
    config = AgentConfig()
    agent = Agent(config)
    
    # Configurer les callbacks
    def on_state_change(state: AgentState):
        print(f"[Agent] Etat: {state.value}")
    
    def on_message(message: str):
        print(f"[Agent] {message}")
    
    agent.on_state_change = on_state_change
    agent.on_message = on_message
    
    yield
    
    # Arreter
    print("Arret de l'agent IA...")
    if agent and agent.web:
        agent.web.close()


app = FastAPI(
    title="AI Agent API",
    description="API pour l'agent IA securise",
    version="1.0.0",
    lifespan=lifespan
)

# Configuration CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En production, specifier les origines
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
async def root():
    """Endpoint racine."""
    return {
        "name": "AI Agent API",
        "version": "1.0.0",
        "status": "running"
    }


@app.get("/status")
async def get_status():
    """Recupere le statut de l'agent."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    return agent.get_status()


@app.post("/execute", response_model=AgentResponse)
async def execute_request(request: TaskRequest):
    """Execute une demande utilisateur."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    result = agent.process_request(request.request)
    
    status = agent.get_status()
    
    return AgentResponse(
        success=result.get("success", False),
        message=result.get("message", ""),
        state=status["state"],
        tasks=result.get("tasks", []),
        results=result.get("results", [])
    )


@app.post("/confirm")
async def confirm_task(request: ConfirmationRequest):
    """Confirme ou refuse une tache en attente."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    result = agent.confirm_task(request.task_id, request.confirmed)
    return result


@app.get("/tasks")
async def get_tasks():
    """Recupere la liste des taches en cours."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    tasks = []
    if agent.current_task:
        tasks.append(agent.current_task.to_dict())
    tasks.extend([t.to_dict() for t in agent.task_queue])
    
    return {"tasks": tasks}


@app.get("/audit")
async def get_audit_log(limit: int = 50):
    """Recupere le journal d'audit."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    return {"entries": agent.get_audit_log(limit)}


@app.get("/statistics")
async def get_statistics():
    """Recupere les statistiques."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    return agent.get_statistics()


@app.post("/reset")
async def reset_agent():
    """Reinitialise l'agent."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    agent.reset()
    return {"success": True, "message": "Agent reset"}


@app.get("/tools")
async def list_tools():
    """Liste les outils disponibles."""
    from core.planner import TaskPlanner
    return {
        "tools": TaskPlanner.AVAILABLE_TOOLS,
        "languages": CodeRunner.get_supported_languages() if 'CodeRunner' in dir() else []
    }


@app.get("/permissions")
async def get_permissions():
    """Recupere les regles de permission."""
    if not agent:
        raise HTTPException(status_code=503, detail="Agent not initialized")
    
    rules = {}
    for action_type, rule in agent.permissions.rules.items():
        rules[action_type.value] = {
            "level": rule.level.value,
            "requires_confirmation": rule.requires_confirmation,
            "description": rule.description,
        }
    
    return {"permissions": rules}


if __name__ == "__main__":
    import uvicorn
    
    # Creer le repertoire workspace s'il n'existe pas
    Path("workspace").mkdir(exist_ok=True)
    Path("logs").mkdir(exist_ok=True)
    
    print("Starting AI Agent API server...")
    print("API Documentation: http://localhost:8000/docs")
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
