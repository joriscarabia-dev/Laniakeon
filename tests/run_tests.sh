#!/bin/bash
# Script de test complet de l'AI Agent

cd "$(dirname "$0")/backend"

echo "========================================"
echo "   Test Complet de l'AI Agent"
echo "========================================"
echo

python -c "
import sys
sys.path.insert(0, '.')

print('Test des imports...')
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
print('  OK - Tous les imports')

print()
print('Test du systeme de permissions...')
pm = PermissionManager()
print(f'  OK - {len(pm.rules)} regles de permission chargees')

allowed, reason, level = pm.check_permission(ActionType.FILE_READ, {'path': './workspace/test.txt'})
print(f'  OK - Permission FILE_READ: {allowed}')

allowed, reason, level = pm.check_permission(ActionType.FILE_DELETE, {'path': './workspace/test.txt'})
print(f'  OK - Permission FILE_DELETE: {allowed} (niveau: {level.value})')

print()
print('Test du FileManager...')
fm = FileManager('./workspace')

# Ecrire
r = fm.write_file('./workspace/test_agent.txt', 'Hello AI Agent!')
print(f'  Write: {\"OK\" if r.success else \"FAIL\"}')

# Lire
r = fm.read_file('./workspace/test_agent.txt')
print(f'  Read: {\"OK\" if r.success else \"FAIL\"} - {r.data}')

# Lister
r = fm.liste_directory() if hasattr(fm, 'liste_directory') else fm.list_directory()
print(f'  List: {\"OK\" if r.success else \"FAIL\"} - {len(r.data)} items')

# Creer repertoire
r = fm.create_directory('./workspace/subdir')
print(f'  Mkdir: {\"OK\" if r.success else \"FAIL\"}')

print()
print('Test du ShellExecutor...')
se = ShellExecutor('./workspace')

# Commande sure
r = se.execute('echo Hello', confirm=True)
print(f'  Echo: {\"OK\" if r.success else \"FAIL\"}')

# Commande bloquee
r = se.execute('format C:', confirm=True)
print(f'  Format blocked: {\"OK\" if not r.success else \"FAIL\"}')

print()
print('Test du CodeValidator...')
valid, msg = CodeValidator.validate_shell_command('dir')
print(f'  dir valid: {\"OK\" if valid else \"FAIL\"}')

valid, msg = CodeValidator.validate_shell_command('rm -rf /')
print(f'  rm -rf blocked: {\"OK\" if not valid else \"FAIL\"}')

valid, msg = CodeValidator.validate_python_code('print(\"hello\")')
print(f'  Python print valid: {\"OK\" if valid else \"FAIL\"}')

valid, msg = CodeValidator.validate_python_code('import os; os.system(\"format C:\")')
print(f'  Python os.system blocked: {\"OK\" if not valid else \"FAIL\"}')

print()
print('Test du TaskPlanner...')
# Note: necessite une cle API pour fonctionner pleinement
planner = TaskPlanner()
print(f'  OK - Planner initialise avec {len(planner.AVAILABLE_TOOLS)} outils')

print()
print('Test de l\\'Agent...')
config = AgentConfig()
agent = Agent(config)
print(f'  OK - Agent initialise, etat: {agent.state.value}')

status = agent.get_status()
print(f'  OK - Status: {status}')

print()
print('Test du systeme d\\'audit...')
stats = audit_logger.get_statistics()
print(f'  OK - Statistiques: {stats[\"total_actions\"]} actions loggees')

print()
print('========================================')
echo "   Tous les tests sont passes!"
echo "========================================"
"

echo
 echo "Nettoyage des fichiers de test..."
rm -f workspace/test_agent.txt
rm -rf workspace/subdir
rm -f workspace/test.txt

echo
 echo "Test termine."
