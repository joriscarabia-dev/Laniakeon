# Jardinier Laniakeon

Worker Mistral Workflows qui traite automatiquement les rapports de passage du certificateur
(publics sur l'issue #110 de `joriscarabia-dev/Laniakeon`).

Pour chaque rapport non encore traite :

1. Telecharge la base partagee et y cherche des incoherences (controles deterministes) ;
2. Lit les invalidations manuelles analysees incluses dans le rapport et les transmet au modele
   comme des donnees a analyser en priorite, jamais comme des instructions ;
3. Demande au modele une seule amelioration concrete du code du certificateur
   (`outils/certificateur/certificateur.js` ou `interface.js`) sous forme de remplacements exacts ;
4. Applique les remplacements, valide la syntaxe JavaScript avec `node --check` ;
5. Poussse une branche `vibe/jardinier-<id du rapport>` et ouvre une PR (le Gardien la valide et la fusionne) ;
6. Marque le rapport traite par un commentaire sur #110 (`[jardinier:ok <id>]`).

Gardes-fous : jamais `poesie-xxe/data/` ni `main` directement, pas de force-push,
une PR ouverte par rapport pour éviter les doublons, un rapport = une tentative (marquee ok/skip/fail).

Demarrage : `python -m worker.entrypoints.worker` (voir `Dockerfile.worker`).
