# Gardien Laniakeon — worker Mistral Workflows

Agent déployé sur Mistral Studio qui surveille le dépôt et publie le journal du certificateur :

1. **Valide et fusionne les pull requests** de `joriscarabia-dev/Laniakeon` (vérifications mécaniques : secrets/jetons dans le diff, fichiers parasites, cohérence des versions `APP_VERSION`/`CACHE`, conflits avec main), publie un commentaire sur la PR, puis **fusionne automatiquement** les PR sans problème détecté. Les PR en brouillon et les PR avec problèmes sont laissées en attente.
2. **Publie le journal du certificateur** (taille de la base, statuts des auteurs, œuvres certifiées, journal des écartés, date de dernière publication) sur l'issue GitHub **« 📒 Journal Laniakeon »** — le fil de liaison entre Vibe Code et le Gardien.

Quand une PR est refusée, le Gardien publie aussi une alerte sur cette issue #86 avec le numéro de PR,
la branche, le commit et les motifs du blocage. Le marqueur `[gardien:pr:<PR>:<SHA>]` évite de dupliquer
l'alerte pour un même commit. Le trigger **Jardinier — correction PR (#86)** lit cette alerte et lance
`jardinier-correction-pr`, qui corrige la branche existante après tests puis la pousse sans force-push.
Les secrets et les fichiers de données restent bloqués pour revue humaine.

## Déclencheurs

| Événement | Action |
|---|---|
| Webhook GitHub `pull_request` (opened / synchronize / reopened) | Validation de la PR |
| Webhook GitHub `push` sur `main` touchant `poesie-xxe/data/` | Publication du journal |
| Webhook GitHub `issue_comment` créé sur #86 avec `[gardien:pr:…]` | Correction automatique par `jardinier-correction-pr` |
| Appel direct `{"mode": "valider_pr", "pr": N}` | Validation de la PR N |
| Appel direct `{"mode": "publier_journal"}` | Publication du journal |

## Secret requis

Créer dans Studio (Espace de travail → Secrets) :

- **`laniakeon_gh_token`** — un *fine-grained* PAT GitHub limité au dépôt `joriscarabia-dev/Laniakeon`, permissions **Pull requests : Read and write**, **Issues : Read and write** et **Contents : Read and write** (reviews, commentaires d'issues, et fusion automatique des PR).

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
