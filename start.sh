#!/bin/bash
# Script de demarrage de l'AI Agent avec interface PySide6 (Linux/macOS/Git Bash)

echo "========================================"
echo "   AI Agent - Demarrage"
echo "========================================"
echo

# Couleurs
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Verifier Python
if ! command -v python &> /dev/null; then
    echo -e "${YELLOW}Python non trouve. Installation requise.${NC}"
    echo "Telechargez Python depuis https://www.python.org/downloads/"
    exit 1
fi

# Repertoire du script
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo -e "${GREEN}[1/3] Installation des dependances backend...${NC}"
cd backend
python -m pip install -r requirements.txt --quiet
if [ $? -ne 0 ]; then
    echo "Erreur lors de l'installation des dependances backend"
    exit 1
fi
cd ..

echo -e "${GREEN}[2/3] Installation des dependances GUI...${NC}"
cd gui
python -m pip install -r requirements.txt --quiet
if [ $? -ne 0 ]; then
    echo "Erreur lors de l'installation des dependances GUI"
    exit 1
fi
cd ..

echo -e "${GREEN}[3/3] Creation des repertoires necessaires...${NC}"
mkdir -p workspace logs config

echo
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN}   Demarrage des services...${NC}"
echo -e "${GREEN}========================================${NC}"
echo

# Function pour nettoyer a la sortie
cleanup() {
    echo
    echo "Arret des services..."
    kill $BACKEND_PID 2>/dev/null
    exit 0
}
trap cleanup SIGINT SIGTERM

# Demarrer le backend
cd backend
python main.py &
BACKEND_PID=$!
cd ..

# Attendre que le backend demarre
sleep 3

# Demarrer l'interface GUI
echo "Lancement de l'interface graphique..."
cd gui
python run_gui.py
cd ..

echo
 echo "Application fermee."
