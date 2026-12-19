#!/usr/bin/env python3
"""Test complet de l'AI Agent."""
import sys
from pathlib import Path

# Ajouter le chemin backend
backend_dir = Path(__file__).parent.parent / "backend"
sys.path.insert(0, str(backend_dir))


def run_tests():
    print("=" * 50)
    print("   Test Complet de l'AI Agent")
    print("=" * 50)
    print()
    
    tests_passed = 0
    tests_failed = 0
    
    # Test 1: Imports
    print("[1/8] Test des imports...")
    try:
        from security.permissions import PermissionManager, ActionType, PermissionLevel
        from security.audit import audit_logger, AuditEntry
        from security.sandbox import Sandbox, CodeValidator
        from tools.file_manager import FileManager, FileResult
        from tools.shell_executor import ShellExecutor, ShellResult
        from tools.web_tools import WebBrowser, WebResult
        from tools.code_runner import CodeRunner, CodeResult
        from core.planner import TaskPlanner, Task, TaskStatus, TaskPriority
        from core.agent import Agent, AgentConfig, AgentState
        from llm.clients import LLMClient, MistralClient, OpenAIClient, LocalLLMClient, LLMResponse
        print("     OK - Tous les imports")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 2: Permissions
    print("\n[2/8] Test du systeme de permissions...")
    try:
        pm = PermissionManager()
        assert len(pm.rules) > 0, "Aucune regle chargee"
        
        allowed, reason, level = pm.check_permission(
            ActionType.FILE_READ, {"path": "./workspace/test.txt"}
        )
        assert allowed, f"FILE_READ devrait etre autorise: {reason}"
        
        allowed, reason, level = pm.check_permission(
            ActionType.FILE_DELETE, {"path": "./workspace/test.txt"}
        )
        assert pm.requires_confirmation(ActionType.FILE_DELETE), \
            "FILE_DELETE devrait requiring confirmation"
        
        print(f"     OK - {len(pm.rules)} regles, permissions fonctionnelles")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 3: FileManager
    print("\n[3/8] Test du FileManager...")
    try:
        fm = FileManager("./workspace")
        
        # Write
        r = fm.write_file("./workspace/test_agent.txt", "Hello AI Agent!")
        assert r.success, f"Write failed: {r.message}"
        
        # Read
        r = fm.read_file("./workspace/test_agent.txt")
        assert r.success, f"Read failed: {r.message}"
        assert r.data == "Hello AI Agent!", f"Content mismatch: {r.data}"
        
        # List
        r = fm.list_directory()
        assert r.success, f"List failed: {r.message}"
        
        # Mkdir
        r = fm.create_directory("./workspace/subdir")
        assert r.success, f"Mkdir failed: {r.message}"
        
        print("     OK - Write, Read, List, Mkdir fonctionnels")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 4: ShellExecutor
    print("\n[4/8] Test du ShellExecutor...")
    try:
        se = ShellExecutor("./workspace")
        
        # Commande sure
        r = se.execute("echo Hello", confirm=True)
        assert r.success, f"Echo failed: {r.error}"
        
        # Commande bloquee
        r = se.execute("format C:", confirm=True)
        assert not r.success, "Format C: devrait etre bloque"
        
        print("     OK - Commandes sures executees, dangereuses bloquees")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 5: CodeValidator
    print("\n[5/8] Test du CodeValidator...")
    try:
        valid, _ = CodeValidator.validate_shell_command("dir")
        assert valid, "dir devrait etre valide"
        
        valid, _ = CodeValidator.validate_shell_command("rm -rf /")
        assert not valid, "rm -rf devrait etre bloque"
        
        valid, _ = CodeValidator.validate_python_code('print("hello")')
        assert valid, "print devrait etre valide"
        
        valid, _ = CodeValidator.validate_python_code('import os; os.system("format")')
        assert not valid, "os.system devrait etre bloque"
        
        print("     OK - Validation shell et Python fonctionnelles")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 6: TaskPlanner
    print("\n[6/8] Test du TaskPlanner...")
    try:
        planner = TaskPlanner()
        assert len(planner.AVAILABLE_TOOLS) > 0, "Aucun outil disponible"
        print(f"     OK - {len(planner.AVAILABLE_TOOLS)} outils disponibles")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 7: Agent
    print("\n[7/8] Test de l'Agent...")
    try:
        config = AgentConfig()
        agent = Agent(config)
        assert agent.state == AgentState.IDLE, f"Etat initial incorrect: {agent.state}"
        
        status = agent.get_status()
        assert "state" in status, "Status incomplete"
        
        print(f"     OK - Agent initialise, etat: {agent.state.value}")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Test 8: Audit Logger
    print("\n[8/8] Test du systeme d'audit...")
    try:
        stats = audit_logger.get_statistics()
        assert "total_actions" in stats, "Statistiques incomplete"
        print(f"     OK - {stats['total_actions']} actions loggees")
        tests_passed += 1
    except Exception as e:
        print(f"     FAIL - {e}")
        tests_failed += 1
    
    # Resultat
    print()
    print("=" * 50)
    print(f"Resultat: {tests_passed} passes, {tests_failed} echoue(s)")
    print("=" * 50)
    
    # Nettoyage
    print("\nNettoyage...")
    import os
    for f in ["workspace/test_agent.txt", "workspace/test.txt"]:
        if os.path.exists(f):
            os.remove(f)
    import shutil
    if os.path.exists("workspace/subdir"):
        shutil.rmtree("workspace/subdir")
    
    return tests_failed == 0


if __name__ == "__main__":
    success = run_tests()
    sys.exit(0 if success else 1)
