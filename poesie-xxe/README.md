# Poètes du XXe siècle

Petite application web installable (PWA) pour constituer votre base personnelle d'auteurs
de poésie du XXe siècle, sur votre téléphone. Aucun serveur, aucune base distante : vos
données restent sur votre appareil (stockage local du navigateur).

## Fonctionnalités

- **Bibliothèque** : saisie des prénoms et noms d'auteurs, liste, filtre, fiche détaillée.
  Chaque carte affiche le **nombre de recueils** (✒︎) et d'œuvres possédées (✓). Un bouton
  « ☕ Enrichir toute la base » lance la recherche de bios & œuvres pour tous les auteurs,
  avec progression et arrêt au toucher.
- **Œuvres possédées** : sur la fiche d'un auteur, touchez une œuvre pour la marquer
  « possédée » ✓ (re-touchez pour dé-marquer). Le marquage est conservé dans la base et
  l'export JSON.
- **Recherche de bios et d'œuvres** (bouton « Rechercher bio & œuvres » sur chaque fiche) :
  interroge Wikipédia (biographie, dates, description) et Wikidata (œuvres notables,
  professions, photo, dates de naissance et de décès). Quand Wikidata ne liste pas assez
  d'œuvres, l'app lit la section « Œuvres » (ou « Œuvre poétique », « Bibliographie »…) de
  l'article Wikipédia, sous-sections comprises, et en extrait les titres et années.
  Par défaut, seuls les **recueils poétiques** sont listés : les sous-sections romanesques
  (romans, contes, théâtre, essais, correspondance…), les sections « Œuvre critique » et les
  œuvres Wikidata dont le genre est le théâtre, le roman ou l'essai sont écartées. Un
  interrupteur sur la fiche (« Recueils poétiques uniquement / Toutes les œuvres ») change ce
  réglage auteur par auteur et relance la recherche.
  La recherche distingue bien cet enrichissement de fiche de la découverte d'auteurs.
- **Recherche d'auteurs** (onglet « Découvrir ») :
  - *catégories Wikipédia en arrière-plan* : parcourt les pages d'une catégorie (ex. « Poète
    français du XXe siècle ») puis ses **sous-catégories sur deux niveaux** (80 maximum par
    lancement), avec barre de progression et bouton d'arrêt ;
  - *élargissement continu (Wikidata)* : « Poètes avec article Wikipédia FR + langue
    française » — base Wikidata interrogée année de naissance après année (1830 → 2005, en
    boucle), avec **deux passes** par année : les poètes ayant un article Wikipédia
    francophone, puis les poètes de **langue française** (propriété P1412) sans article FR ;
  - *langue arabe* : « Poètes de langue arabe » — même balayage annuel, restreint aux poètes
    de langue arabe (P1412 = arabe), y compris ceux sans article en français ;
  - **BnF en continu** : « BnF — notices de poètes » — les 16 000+ notices de poètes de
    data.bnf.fr (le catalogue d'autorité de la Bibliothèque nationale de France), balayées en
    trois passes tournantes : par année de décès (1900 → 2010), par année de naissance
    (1840 → 2005, pour les poètes vivants), puis les notices sans dates. C'est la source la
    plus riche pour les **poètes rares et introuvables ailleurs** ; chaque suggestion porte
    son lien « Notice BnF » et ses dates quand la notice les donne ;
  - *enrichissement sans article Wikipédia* : les suggestions internationales sans page
    Wikipédia sont complétées directement depuis Wikidata (dates, professions, œuvres, photo,
    description) ;
  - *par nom* : cherche un auteur précis sur Wikipédia.
  Toutes les recherches continues tournent jusqu'à l'arrêt manuel et **reprend où elles
  s'étaient arrêtées** au lancement suivant. Les résultats arrivent dans une file de
  **suggestions à valider** (valider, modifier le nom, ignorer, filtrer). Rien n'entre dans
  votre base sans votre validation.
- **Export / import JSON** de toute la base. Sur téléphone, l'export ouvre la feuille de
  partage native (Fichiers, Mail, AirDrop, messageries…) ; sur ordinateur, le fichier est
  téléchargé.

## Installation sur le téléphone

L'application doit être servie en HTTPS pour être installable (service worker). Le plus
simple : activer **GitHub Pages** sur ce dépôt (Settings → Pages, branche `main`,
dossier racine), puis ouvrir sur le téléphone :

```
https://<votre-compte>.github.io/Laniakeon/poesie-xxe/
```

Puis « Ajouter à l'écran d'accueil » :
- **iOS / Safari** : bouton Partager → « Sur l'écran d'accueil ».
- **Android / Chrome** : menu ⋮ → « Installer l'application » ou « Ajouter à l'écran d'accueil ».

Pour tester en local : `python3 -m http.server 8000` dans ce dossier puis
<http://localhost:8000/> (les API Wikipédia autorisent les appels directs du navigateur).

## Fichiers

- `index.html` — l'application complète (interface, logique, styles).
- `manifest.webmanifest` — déclaration PWA.
- `sw.js` — service worker (cache l'interface, les appels Wikipédia passent par le réseau).
- `icons/` + `make_icons.py` — icônes générées (relancer `python3 make_icons.py` pour les régénérer).
