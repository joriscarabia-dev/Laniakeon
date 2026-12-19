"""Script de test rapide de l'agent."""
import sys
from pathlib import Path

# Ajouter le chemin backend
backend_dir = Path(__file__).parent.parent
sys.path.insert(0, str(backend_dir))

from core.agent import Agent, AgentConfig


def test_agent():
    """Test basique de l'agent."""
    print("=" * 50)
    print("Test de l'AI Agent")
    print("=" * 50)
    
    # Configuration de test
    config = AgentConfig(
        llm_provider="mistral",
        llm_api_key="",  # A remplir avec votre cle API
        workspace_dir="./workspace"
    )
    
    # Creer l'agent
    agent = Agent(config)
    
    # Callbacks pour voir ce qui se passe
    def on_state_change(state):
        print(f"\n[STATE] {state.value}")
    
    def on_message(message):
        print(f"[MSG] {message}")
    
    agent.on_state_change = on_state_change
    agent.on_message = on_message
    
    print("\nAgent initialise. Etat:", agent.state.value)
    print("\nTest 1: Lister le repertoire workspace")
    
    # Test simple sans LLM (juste tester les tools)
    from tools.file_manager import FileManager
    fm = FileManager("./workspace")
    
    # Creer un fichier test
    result = fm.write_file("./workspace/test.txt", "Hello from AI Agent!")
    print(f"Write result: {result.success} - {result.message}")
    
    # Lire le fichier
    result = fm.read_file("./workspace/test.txt")
    print(f"Read result: {result.success}")
    print(f"Content: {result.data}")
    
    # Lister le repertoire
    result = fm.list_directory()
    print(f"\nDirectory contents: {result.data}")
    
    print("\n" + "=" * 50)
    print("Test termine")
    print("=" * 50)


if __name__ == "__main__":
    test_agent()
