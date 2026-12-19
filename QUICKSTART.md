# Guide de Demarrage Rapide - AI Agent (PySide6)

## Prerequisites

- Python 3.11+ installe
- Cle API Mistral AI (ou OpenAI, ou modele local Ollama)

## Installation

### Option 1 : Script automatique (Recommande)

**Windows :**
```batch
double-cliquez sur start.bat
```

**Linux / macOS / Git Bash :**
```bash
chmod +x start.sh
./start.sh
```

### Option 2 : Installation manuelle

```bash
# 1. Backend
cd backend
pip install -r requirements.txt

# 2. GUI
cd ../gui
pip install -r requirements.txt
```

## Configuration

1. Copiez `.env.example` vers `.env` :
   ```bash
   cp .env.example .env
   ```

2. Editez `.env` et ajoutez votre cle API :
  ```
   MISTRAL_API_KEY=votre_cle_api_ici
   ```

3. Ou configurez un modele local avec Ollama :
   ```bash
   # Installer Ollama : https://ollama.ai
   ollama pull qwen2.5:72b
   ```
   Et dans `.env` :
   ```
   LLM_PROVIDER=local
   LOCAL_LLM_URL=http://localhost:11434
   ```

## Demarrage

### Backend seul (API)
```bash
cd backend
python main.py
```
L'API sera disponible sur http://localhost:8000
Documentation : http://localhost:8000/docs

### Interface Graphique (PySide6)
```bash
# Dans un nouveau terminal, avec le backend qui tourne
cd gui
python run_gui.py
```

### Application complete
Utilisez `start.bat` (Windows) ou `start.sh` (Linux/macOS)

## Interface Graphique

L'interface PySide6 fournit :
- **Chat** : Conversation avec l'agent
- **Panneau Taches** : Visualisation et confirmation des taches
- **Journal d'audit** : Trace de toutes les actions
- **Barre de statut** : Etat de l'agent en temps reel
- **Menu** : Options (reset, documentation, a propos)

## Tests

```bash
# Test complet du backend
python tests/test_complete.py

# Demo
python tests/demo.py
```

## Securite

L'agent dispose de :
- **Whitelist** de commandes autorisees
- **Blacklist** de commandes bloquees (format, del, etc.)
- **Sandbox** pour execution isolee
- **Confirmation** pour actions dangerous
- **Audit log** de toutes les actions

## Depannage

### "Backend non accessible"
Verifiez que le backend tourne sur le port 8000 :
```bash
cd backend
python main.py
```

### Erreur PySide6
Reinstallez les dependances GUI :
```bash
cd gui
pip install -r requirements.txt --force-reinstall
```

### Erreur LLM API
Verifiez votre cle API dans `.env`

## Structures de dossiers

```
ai-agent/
├── backend/           # API Python (FastAPI)
│   ├── core/          # Agent, planner
│   ├── tools/         # Outils (files, shell, web, code)
│   ├── llm/           # Clients LLM
│   ├── security/      # Securite
│   └── main.py        # Serveur FastAPI
├── gui/               # Interface PySide6
│   ├── main_window.py # Fenetre principale
│   └── run_gui.py     # Point d'entree
├── config/            # Configuration
├── workspace/         # Fichiers de travail
├── logs/              # Journaux d'audit
└── tests/             # Tests
```
