"""Demo rapide de l'AI Agent sans LLM."""
import sys
from pathlib import Path

backend_dir = Path(__file__).parent.parent / "backend"
sys.path.insert(0, str(backend_dir))

from tools.file_manager import FileManager
from tools.shell_executor import ShellExecutor
from security.audit import audit_logger


def demo():
    print("=" * 60)
    print("   Demo AI Agent - Operations de fichiers")
    print("=" * 60)
    print()
    
    fm = FileManager("./workspace")
    
    # 1. Creer un fichier
    print("1. Creation d'un fichier...")
    r = fm.write_file("./workspace/demo.txt", "Bonjour dari l'AI Agent!\nCeci est une demonstration.")
    print(f"   Result: {r.message}")
    print()
    
    # 2. Lire le fichier
    print("2. Lecture du fichier...")
    r = fm.read_file("./workspace/demo.txt")
    print(f"   Contenu:\n{r.data}")
    print()
    
    # 3. Lister le repertoire
    print("3. Contenu du workspace...")
    r = fm.list_directory()
    for item in r.data:
        print(f"   - {item['name']} ({item['type']}, {item['size']} bytes)")
    print()
    
    # 4. Creer un sous-repertoire
    print("4. Creation d'un sous-repertoire...")
    r = fm.create_directory("./workspace/demo_folder")
    print(f"   Result: {r.message}")
    print()
    
    # 5. Executer une commande shell
    print("5. Execution d'une commande shell...")
    se = ShellExecutor("./workspace")
    r = se.execute("dir", confirm=True)
    if r.success:
        print("   Commande 'dir' executee avec succes")
        print(f"   Sortie (extrait):\n   {r.output[:200]}...")
    else:
        print(f"   Erreur: {r.error}")
    print()
    
    # 6. Statistiques d'audit
    print("6. Statistiques d'audit...")
    stats = audit_logger.get_statistics()
    print(f"   Total actions: {stats['total_actions']}")
    print(f"   Succes: {stats['success']}")
    print(f"   Echecs: {stats['failed']}")
    print(f"   Bloquees: {stats['blocked']}")
    print()
    
    # Nettoyage
    print("Nettoyage...")
    import os
    import shutil
    if os.path.exists("./workspace/demo.txt"):
        os.remove("./workspace/demo.txt")
    if os.path.exists("./workspace/demo_folder"):
        shutil.rmtree("./workspace/demo_folder")
    print("   Fichiers de demo supprimes")
    print()
    
    print("=" * 60)
    print("   Demo terminee!")
    print("=" * 60)


if __name__ == "__main__":
    demo()
