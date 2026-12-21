# Notes de patch — Certificateur

## V52 — 2026-12-21
- Certification BnF repensée : le catalogue complet de l'auteur est récupéré en une requête (au lieu d'une requête par œuvre) puis chaque œuvre y est comparée — beaucoup moins de requêtes BnF et un meilleur taux de certification (sujets 606/608 lus sur toutes les notices).
- Filtrage des homonymes : une notice ne juge une œuvre que si l'un de ses auteurs (champs 100/700) partage un nom avec l'auteur visé — fin des verdicts portés par un autre « Vega » ou « Miller ».
- Les œuvres introuvables dans le catalogue BnF de l'auteur sont signalées « absente du catalogue BnF de l'auteur » (toujours conservées, jamais supprimées).

## V51 — 2026-12-21
- Étape 1 (bios et drapeaux) limitée aux fiches réellement traitées dans le passage : avec « Nouveaux auteurs = 5 », on ne lit plus 300 notices BnF / IdRef / 300 biographies pour rien — la base complète reste enrichissable via la case « Compléter les fiches ».

## V49 — 2026-12-21 (PR #152)
- Nouveau bouton « 📋 Copier tout le journal » dans l'en-tête de la carte Journal : copie l'intégralité du journal dans le presse-papiers, avec retour visuel « ✅ Copié » et repli automatique pour les navigateurs anciens.

## V48 — 2026-12-21 (Jardinier, PR #151)
- Re-qualification : un auteur marqué « certifié » sans aucune œuvre certifiée devient « poète confirmé par sa biographie » au lieu de rester incohérent.

## V47 — 2026-12-21 (PR #150)
- Nouvel onglet « ⚙️ Paramètres » avec deux sous-onglets : « 📝 Notes de patch » (ce fichier) et « ℹ️ Crédits ».

## V46 — 2026-12-21 (Jardinier, PR #149)
- Enrichissement : message clair quand aucune fiche n'est enrichie (toutes déjà complètes), pour éviter les « +0 » trompeurs en mode continu.

## V45 — 2026-12-21
- Réparation automatique de la base avant chaque publication : noms corrigés (guillemets, espaces, apostrophes), dates impossibles effacées, doublons d'auteurs fusionnés, doublons d'œuvres retirés.

## V44 — 2026-12-21
- Mode continu : relance immédiate des passages (suppression de la pause de 60 s entre deux passages).

## V43 — 2026-12-21
- Envoi automatique du rapport de passage à l'agent (issue #110) à la fin de chaque passage, pour analyse et amélioration continue.
