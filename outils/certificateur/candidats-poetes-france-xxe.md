# Candidats — poètes français du XXe siècle

Document de travail du 31 décembre 2026. **Ce fichier ne certifie aucun auteur et n’alimente pas la file réelle.**

## Source et filtrage

- Source principale : [Catégorie:Wikipédia — Poète français du XXe siècle](https://fr.wikipedia.org/wiki/Cat%C3%A9gorie:Po%C3%A8te_fran%C3%A7ais_du_XXe_si%C3%A8cle).
- 1 684 membres de la catégorie ont été examinés.
- 1 648 nouveaux QID ont été retenus après exclusion des auteurs déjà présents dans `base.json` ou des noms/QID dans `removals.json`.
- 54 profils manifestement non poétiques ont ensuite été exclus sur la description ; les cas ambigus restent à examiner par le second agent.
- **1 594 candidats sont livrés**, donc plus que les 1 000 demandés. Aucun doublon de QID ou de nom avec le `main` actualisé.

## Contenu

Chaque candidat contient son QID, son nom, ses liens Wikipédia/Wikidata, ses dates et nationalités lorsqu’elles sont disponibles, ainsi que ses œuvres brutes Wikidata : QID des œuvres, titres, années et indices de genre.

- 1 585 candidats ont une année de naissance ;
- 1 251 ont une année de décès ;
- 1 578 ont au moins une nationalité ;
- 372 ont au moins une œuvre récupérée ;
- 3 828 œuvres brutes sont recensées ;
- 114 candidats ont au moins un indice `poetic`, qui **ne constitue pas une certification** ;
- aucune erreur de requête sur les œuvres.

Les champs `status: candidat` et `certification: a-verifier` sont volontaires. Les indices `poetic`, `prose`, `theatre` ou `neutral` sont des pistes brutes, pas des verdicts finaux.

## Prochaine étape

Le second agent doit vérifier l’identité, la poésie des œuvres, les dates et les invalidations avant toute intégration. `poesie-xxe/data/base.json`, `poesie-xxe/data/removals.json` et la vraie file `~/.laniakeon/attente.json` n’ont pas été modifiés.
