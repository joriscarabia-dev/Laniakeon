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
  (romans, contes, théâtre, essais, correspondance…), les sections « Œuvre critique » et
  « Bibliographie » (recense des ouvrages *sur* l'auteur), et les entrées qui ressemblent à
  des références bibliographiques (citations d'articles, notices d'autorité, ressources
  externes) sont écartées, ainsi que les œuvres Wikidata dont le genre est le théâtre, le
  roman ou l'essai. Un interrupteur sur la fiche (« Recueils poétiques uniquement / Toutes
  les œuvres ») change ce réglage auteur par auteur et relance la recherche. Le bouton
  « ⟳ Actualiser les œuvres » efface la liste actuelle de l'auteur et la reconstruit avec
  les filtres à jour — les marques « possédée » sont conservées.
  La recherche distingue bien cet enrichissement de fiche de la découverte d'auteurs.
- **Recherche d'auteurs** (onglet « Découvrir ») :
  - *catégories Wikipédia en arrière-plan* : parcourt les pages d'une catégorie (ex. « Poète
    français du XXe siècle ») puis, automatiquement, ses **sous-catégories** (30 maximum par
    lancement), avec barre de progression et bouton d'arrêt ;
  - *élargissement continu (Wikidata)* : option « Tous les poètes du monde » — la base
    Wikidata est interrogée année de naissance après année (1830 → 2005, en boucle) et ne
    renvoie que les poètes possédant un article Wikipédia francophone ; la recherche tourne
    en continu jusqu'à ce que vous l'arrêtiez et reprend où elle s'était arrêtée au
    lancement suivant ;
  - *par nom* : cherche un auteur précis sur Wikipédia.
  Les résultats arrivent dans une file de **suggestions à valider** (valider, modifier le
  nom, ignorer). Rien n'entre dans votre base sans votre validation.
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
