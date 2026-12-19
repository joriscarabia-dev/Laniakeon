"""Lanceur AI Agent - Double-cliquez pour demarrer.

Ce script demarre le backend API et l'interface graphique
en une seule etape.
"""
import sys
import os
import subprocess
import time
from pathlib import Path

# Repertoire de l'application
APP_DIR = Path(__file__).parent.resolve()
BACKEND_DIR = APP_DIR / "backend"
GUI_DIR = APP_DIR / "gui"


def start_backend():
    """Demarre le serveur backend FastAPI."""
    print("Demarrage du backend...")
    
    # Verifier si le port 8000 est deja utilise
    import socket
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    result = sock.connect_ex(('localhost', 8000))
    sock.close()
    
    if result == 0:
        print("Backend deja en cours d'execution")
        return None
    
    # Demarrer le backend
    backend_script = BACKEND_DIR / "main.py"
    
    if not backend_script.exists():
        print(f"Erreur: {backend_script} introuvable")
        return None
    
    # Sur Windows, utiliser CREATE_NO_WINDOW pour cacher la console
    if sys.platform == "win32":
        creationflags = subprocess.CREATE_NO_WINDOW
        process = subprocess.Popen(
            [sys.executable, str(backend_script)],
            cwd=str(BACKEND_DIR),
            creationflags=creationflags
        )
    else:
        process = subprocess.Popen(
            [sys.executable, str(backend_script)],
            cwd=str(BACKEND_DIR)
        )
    
    print("Backend demarre")
    return process


def wait_for_backend(timeout=10):
    """Attend que le backend soit pret."""
    import socket
    
    print("Attente du backend...")
    for i in range(timeout):
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        result = sock.connect_ex(('localhost', 8000))
        sock.close()
        
        if result == 0:
            print("Backend pret!")
            return True
        
        time.sleep(1)
    
    print("Timeout: le backend ne repond pas")
    return False


def start_gui():
    """Lance l'interface graphique."""
    print("Lancement de l'interface graphique...")
    
    gui_script = GUI_DIR / "run_gui.py"
    
    if not gui_script.exists():
        print(f"Erreur: {gui_script} introuvable")
        return
    
    subprocess.run(
        [sys.executable, str(gui_script)],
        cwd=str(GUI_DIR)
    )


def check_dependencies():
    """Verifie que les dependances sont installees."""
    required = ["fastapi", "uvicorn", "PySide6", "requests", "httpx"]
    missing = []
    
    for package in required:
        try:
            __import__(package.replace("-", "_").lower())
        except ImportError:
            missing.append(package)
    
    if missing:
        print("Dependances manquantes:", ", ".join(missing))
        print("Installation en cours...")
        
        # Installer les dependances
        subprocess.run(
            [sys.executable, "-m", "pip", "install", "-r", 
             str(BACKEND_DIR / "requirements.txt"), "-q"],
            capture_output=True
        )
        subprocess.run(
            [sys.executable, "-m", "pip", "install", "-r",
             str(GUI_DIR / "requirements.txt"), "-q"],
            capture_output=True
        )
        print("Dependances installees!")
    
    return len(missing) == 0


def main():
    print("=" * 50)
    print("   AI Agent - Demarrage")
    print("=" * 50)
    print()
    
    # Verifier les dependances
    if not check_dependencies():
        print("Erreur: impossible d'installer les dependances")
        input("Appuyez sur Entree pour quitter...")
        return
    
    # Creer les repertoires necessaires
    (APP_DIR / "workspace").mkdir(exist_ok=True)
    (APP_DIR / "logs").mkdir(exist_ok=True)
    (APP_DIR / "config").mkdir(exist_ok=True)
    
    # Demarrer le backend
    backend_process = start_backend()
    
    if backend_process is None and not wait_for_backend(3):
        # Backend deja lance ou erreur
        if not wait_for_backend(10):
            print("Erreur: le backend ne demarre pas")
            input("Appuyez sur Entree pour quitter...")
            return
    else:
        wait_for_backend(10)
    
    # Lancer l'interface graphique (bloquant)
    try:
        start_gui()
    except KeyboardInterrupt:
        print("\nArret...")
    finally:
        # Nettoyer le backend
        if backend_process:
            backend_process.terminate()
            backend_process.wait()
        print("Application fermee")


if __name__ == "__main__":
    # Sur Windows, utiliser pythonw pour cacher la console
    if sys.platform == "win32" and hasattr(sys, 'frozen'):
        # Si compile avec PyInstaller
        main()
    else:
        main()
