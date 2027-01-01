# Suggestions du superviseur pour le Jardinier

Pistes analysées sur les journaux réels (V60-V62). Choisis-en UNE par PR si elle est petite,
sûre et absente des notes de patch. Ne re-proposes jamais une suggestion déjà réalisée
(vérifie les notes de patch et le code sur main).

## S1 — Exploiter les descriptions Wikidata des œuvres — RÉALISÉE en V64, ne pas re-proposer

## S2 — Sujets des notices BnF individuelles (priorité 1)
Quand `bnfWorkVerdict` renvoie 'texte' (imprimé sans genre), l'ark de la notice est déjà connu
grâce au catalogue-auteur : interroge le RDF data.bnf.fr de cet ark pour lire son sujet/domaine —
« poésie » → poetic, sujet non littéraire → prose. Une requête par œuvre au plus, mise en cache
dans verdictsCache (mécanisme déjà en place), plafonnée par webCap.

## S3 — Requête SOLR agrégée « auteur + sujet poésie » (priorités 1 et 2)
Une seule requête catalogue-auteur avec un filtre sur le sujet « poésie » renvoie directement la
liste des œuvres poétiques connues de l'auteur : certification en masse, sans LLM ni requête par
œuvre. Économise des recherches qui n'aboutissent pas et lève le tas « imprimé, genre non précisé ».

## S4 — Réintégration des pièces de théâtre retirées avant V62 (priorité 3)
Les retraits « imprimé + LLM : titre non poétique » antérieurs à V62 ont touché des pièces de
théâtre (le garde THEATRE_RE ne les protège que depuis V62). Au chargement du journal des
écartés (removals.json), propose la réintégration des titres matchant THEATRE_RE ; œuvres
possédées, manuelles et ajouts utilisateurs toujours protégés.

## S5 — Taux de certification dans le résumé de passage (pilotage de la priorité 1)
Ajoute au résumé de fin de passage le taux global d'œuvres certifiées (certifiées / total) et
son évolution depuis le passage précédent. Ce n'est pas un log cosmétique : c'est l'indicateur
de la priorité 1, il mesure l'effet réel de chaque patch.

## S6 — Cache borné des requêtes de découverte (priorité 2)
Ajoute un cache TTL en mémoire pour les réponses SPARQL de découverte identiques, en conservant
l'invalidation au redémarrage et les budgets réseau. Mesure les requêtes évitées dans les compteurs
de passage avant de proposer une publication.

## S7 — Circuit de repli adaptatif pour Wikidata (priorité 2)
Après plusieurs erreurs 429/5xx consécutives, augmente la pause du domaine et réduis la taille des
lots au lieu de relancer tous les QID individuellement. Conserve une reprise après un succès et
publie les compteurs d'échecs avec le rapport pour mesurer l'effet.
