# AI Agent - Assistant IA Securise

Un agent IA autonome qui execute des taches sur votre ordinateur de maniere **securisee**, avec interface graphique.

## Fonctionnalites

- **Execution de taches** : Fichiers, commandes shell, code, web, media
- **Securite integree** : Sandbox, permissions, confirmation pour actions dangereuses
- **Planification intelligente** : Decomposition automatique des demandes en taches
- **Journal d'audit** : Trace de toutes les actions
- **Interface graphique** : Application Electron/React
- **LLM flexible** : API cloud (Mistral, OpenAI) ou modele local (Ollama)

## Architecture

```
ai-agent/
├── backend/          # API Python (FastAPI)
│   ├── core/         # Agent, planificateur
│   ├── tools/        # Outils (files, shell, web, code)
│   ├── llm/          # Clients LLM
│   ├── security/     # Sandbox, permissions, audit
│   └── main.py       # Serveur API
├── frontend/         # Interface Electron/React
├── config/           # Configuration
├── workspace/        # Repertoire de travail
└── logs/             # Journaux
```

## Installation rapide

### Windows

```batch
download_start.bat
```

### Linux / macOS / Git Bash

```bash
chmod +x start.sh
./start.sh
```

Ou manuellement :

```bash
# Backend
cd backend
pip install -r requirements.txt
python main.py

# Frontend (nouveau terminal)
cd frontend
npm install
npm run dev
```

## Configuration

1. Copiez `.env.example` vers `.env`
2. Ajoutez votre cle API Mistral (ou OpenAI)
3. Ou configurez un modele local avec Ollama

## Utilisation

1. Lancez l'application
2. Decrivez votre demande dans le chat
3. L'agent planifie et execute les taches
4. Confirmez les actions qui le necessitent

### Exemples de demandes

- "Cree un fichier test.txt avec du texte"
- "Liste les fichiers du repertoire workspace"
- "Execute la commande dir"
- "Recherche sur internet 'comment installer Python'"
- "Cree un script Python qui affiche Hello World"

## Securite

L'agent dispose de plusieurs couches de securite :

| Mechanism | Description |
|-----------|-------------|
| **Whitelist** | Commandes et chemins autorises |
| **Blacklist** | Commandes bloquees (format, del, etc.) |
| **Sandbox** | Execution isolee |
| **Confirmation** | Validation utilisateur pour actions dangereuses |
| **Audit** | Log de toutes les actions |

## API

L'API REST est disponible sur `http://localhost:8000`

- Documentation interactive : `http://localhost:8000/docs`
- Endpoints principaux :
  - `POST /execute` - Executer une demande
  - `GET /status` - Statut de l'agent
  - `GET /tasks` - Taches en cours
  - `POST /confirm` - Confirmer une tache
  - `GET /audit` - Journal d'audit

## Developpement

### Backend

```bash
cd backend
python -m pytest tests/
```

### Frontend

```bash
cd frontend
npm run build
```

## Roadmap

- [ ] Support modele local (Ollama/vLLM)
- [ ] Memoire persistante
- [ ] Apprentissage des prefere
- [ ] Plus d'outils (media, applications)
- [ ] Mode autonom complet

## License

MIT

## Avertissement

Cet agent a un **acces complet** a votre systeme. Utilisez-le avec prudence.
Les actions destructrices necessitent une confirmation, mais gardez toujours
une sauvegarde de vos donnees importantes.
