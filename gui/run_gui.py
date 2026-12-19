"""Point d'entree de l'application GUI PySide6."""
import sys
from pathlib import Path

# Ajouter le repertoire gui au path
sys.path.insert(0, str(Path(__file__).parent))

from main_window import main

if __name__ == "__main__":
    main()
