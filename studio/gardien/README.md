# Gardien Laniakeon — worker Mistral Workflows

Agent déployé sur Mistral Studio qui :

1. **Valide les pull requests** de `joriscarabia-dev/Laniakeon` (vérifications mécaniques : secrets/jetons dans le diff, fichiers parasites, cohérence des versions `APP_VERSION`/`CACHE`, conflits avec main) et publie un commentaire sur la PR. **Il ne fusionne jamais** : la fusion reste humaine.
2. **Publie le journal du certificateur** (taille de la base, statuts des auteurs, œuvres certifiées, journal des écartés, date de dernière publication) sur l'issue GitHub **« 📒 Journal Laniakeon »** — le fil de liaison entre Vibe Code et le Gardien.

## Déclencheurs

| Événement | Action |
|---|---|
| Webhook GitHub `pull_request` (opened / synchronize / reopened) | Validation de la PR |
| Webhook GitHub `push` sur `main` touchant `poesie-xxe/data/` | Publication du journal |
| Appel direct `{"mode": "valider_pr", "pr": N}` | Validation de la PR N |
| Appel direct `{"mode": "publier_journal"}` | Publication du journal |

## Secret requis

Créer dans Studio (Espace de travail → Secrets) :

- **`laniakeon_gh_token`** — un *fine-grained* PAT GitHub limité au dépôt `joriscarabia-dev/Laniakeon`, permissions **Pull requests : Read and write** et **Contents : Read-only** (l'écriture se limite aux reviews et commentaires d'issues).

Le worker lit aussi `LANIAKEON_GH_TOKEN` / `GARDIEN_GH_TOKEN` en secours.

## Déploiement

Depuis Studio (Workflows → Déploiements) ou via l'API :

- `github_url` : `https://github.com/joriscarabia-dev/Laniakeon`
- `revision` : `main`
- `build_directory` : `studio/gardien`
- `dockerfile_path` : `deploy/docker/Dockerfile.worker` (relatif au répertoire de build → `studio/gardien/deploy/docker/Dockerfile.worker`)
- secret lié : `laniakeon_gh_token`

## Checklist de mise en service

1. Fusionner la PR qui ajoute ce dossier dans `main`.
2. Créer le secret `laniakeon_gh_token` dans Studio.
3. Déployer le workflow `gardien-laniakeon` depuis `main`.
4. Créer le webhook GitHub → Studio (events `pull_request` + `push`), puis le trigger Studio associé.
5. Tester : commenter sur une PR et vérifier la review du Gardien ; exécuter `{"mode": "publier_journal"}` et vérifier l'issue #86.
