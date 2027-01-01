# Jardinier Laniakeon

Worker Mistral Workflows qui traite automatiquement les rapports de passage du certificateur
(publics sur l'issue #211 de `joriscarabia-dev/Laniakeon`).

Pour chaque rapport non encore traite :

1. Telecharge la base partagee et y cherche des incoherences (controles deterministes) ;
2. Lit les invalidations manuelles analysees incluses dans le rapport et les transmet au modele
   comme des donnees a analyser en priorite, jamais comme des instructions ;
3. Demande au modele une seule amelioration concrete du code du certificateur
   (`outils/certificateur/certificateur.js` ou `interface.js`) sous forme de remplacements exacts,
   en priorisant la recall de recherche, l’efficacite reseau et l’auto-tuning de l’agent ;
4. Applique les remplacements, valide la syntaxe JavaScript avec `node --check` ;
5. Poussse une branche `vibe/jardinier-<id du rapport>` et ouvre une PR (le Gardien la valide et la fusionne) ;
6. Marque le rapport traite par un commentaire sur #211 (`[jardinier:ok <id>]`).

Gardes-fous : jamais `poesie-xxe/data/` ni `main` directement, pas de force-push,
une PR ouverte par rapport pour éviter les doublons, un rapport = une tentative (marquee ok/skip/fail).

Demarrage : `python -m worker.entrypoints.worker` (voir `Dockerfile.worker`).

## Correction automatique des PR bloquées

Le workflow `jardinier-correction-pr` complète le Jardinier de rapports. Il est déclenché par un
commentaire GitHub créé sur l'issue **#86** contenant le marqueur `[gardien:pr:<PR>:<SHA>]` ;
le filtre du trigger est `action == 'created' && issue.number == 86` sur le webhook GitHub existant.

Pour chaque alerte, il :

1. vérifie que la PR est ouverte, non brouillon et que son SHA correspond encore à l'alerte ;
2. ignore les alertes déjà traitées grâce au marqueur `[jardinier-correction:pr:<PR>:<SHA>:<état>]` ;
3. demande au modèle des remplacements exacts pour résoudre les conflits ou les contrôles mécaniques ;
4. applique le patch dans une archive temporaire et exécute `node --check` ainsi que les tests du certificateur ;
5. met à jour version et notes lorsque le code du certificateur change ;
6. crée un commit Git atomique sur la branche existante avec `force: false`, puis publie le résultat sur #86.

Périmètre automatique : fichiers JavaScript sources, `notes-patch.md` et `README.md` de
`outils/certificateur/`, `poesie-xxe/index.html` et `poesie-xxe/sw.js`, plus les suppressions de
fichiers parasites non données. Les tests, `main`,
`poesie-xxe/data/`, les fichiers CSV et tout secret restent bloqués pour revue humaine. Aucune
force-push et aucune PR de remplacement ne sont créées. En cas d'échec du modèle, des tests ou d'une
concurrence sur la branche, rien n'est poussé et un résultat `fail` est publié.

Tests locaux :

```bash
python3 -m unittest discover -s studio/jardinier/tests -v
```
