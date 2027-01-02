# Poètes du XXe siècle

Petite application web installable (PWA) pour constituer votre base personnelle d'auteurs
de poésie du XXe siècle, sur votre téléphone. Aucun serveur, aucune base distante : vos
données restent sur votre appareil (stockage local du navigateur).

## Fonctionnalités

- **Bibliothèque** : saisie des prénoms et noms d'auteurs, liste, filtre, fiche détaillée.
  Chaque carte affiche la période allant de l'œuvre poétique certifiée la plus ancienne à la plus
  récente, les drapeaux de nationalité et les marqueurs de certification et de possession. Les
  langues sont écrites en toutes lettres plutôt qu'avec des codes de pays. Un filtre de langue
  (« Toutes langues / Français / Arabe / Autres ») permet de ne voir qu'un groupe. Les cases de
  nationalité utilisent les drapeaux et les identifiants Wikidata : cocher 🇫🇷, par exemple,
  ne conserve que les auteurs français. Un bouton « ☕ Enrichir toute la base » lance la recherche
  de bios & œuvres pour tous les auteurs, avec progression et arrêt au toucher. Les dates de
  naissance restent sur la fiche détaillée et ne sont pas répétées dans les cartes compactes ; les
  nationalités sont affichées en drapeaux emoji, avec le nom du pays en infobulle et en libellé
  accessible. Les menus de tri, de nationalité, de langue, de siècle et le menu utilisateur
  sont repliés par défaut ; ils s’ouvrent au clic, se ferment avec `Échap` et exposent leur
  état avec `aria-expanded`.
- **Ajouts administrateur** : après avoir déverrouillé le mode administrateur, un auteur ajouté
  manuellement ou depuis une notice, ainsi qu’une œuvre ajoutée depuis sa fiche, est certifié
  d’office avec une preuve `admin`. Les ajouts des invités et des comptes utilisateurs ne sont pas
  certifiés automatiquement. La vérification du code PIN calcule un véritable empreinte et refuse
  les codes incorrects ; les jetons restent chiffrés sur l’appareil.
- **Accessibilité et sécurité de l’affichage** : les cartes d’auteurs sont ouvrables au clavier
  (Entrée ou Espace), les images et liens sont limités aux URL HTTP(S), et le bouton d’ajout d’œuvre
  possède un libellé accessible. Au démarrage et à l’import, les collections mal formées
  (`works`, `owned`, `natQids`…) sont normalisées en mémoire pour empêcher une fiche de bloquer
  tout le rendu, sans modifier les fichiers de données du dépôt.
- **Périodes et nationalités** : chaque fiche d’auteur affiche tous les pays de nationalité avec
  un drapeau emoji uniquement ; le nom du pays reste disponible dans l’infobulle et le texte
  d’accessibilité. Sur la fiche d’une œuvre, l’année et la période sont indiquées
  (**XXe siècle** jusqu’en 2000, **XXIe siècle** à partir de 2001, ou **date inconnue**) ; une
  œuvre contemporaine ne fait pas exclure son auteur et l’année de naissance ne déduit pas celle
  de l’œuvre. Le filtre de siècle utilise ces dates d’œuvres, avec la naissance seulement en repli
  si aucune œuvre n’est datée ; un auteur peut ainsi apparaître dans plusieurs siècles.
- **Œuvres et numéros possédés** : sur la fiche d'un auteur, touchez une œuvre pour la marquer
  « possédée » 📖 (re-touchez pour dé-marquer). La fiche de chaque revue permet de consulter sa
  biographie, son nombre de numéros et de cocher les numéros possédés ; un numéro absent du
  catalogue peut aussi être ajouté manuellement. L'onglet **Possédés** réunit toutes les œuvres
  d'auteurs et tous les numéros cochés. Les marquages sont conservés dans la base locale et
  l'export JSON, sans modifier le catalogue publié des revues.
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
  - *Wikidata en continu* : la source par défaut et l’Auto-pilote ciblent les « poètes de
    nationalité française » (`P27 = Q142`) avec des dates d’activité au XXe siècle. Les pistes
    « poètes de langue française », « poètes de langue arabe » et toutes les pistes restent
    disponibles explicitement — la source française balaie les naissances de 1830 à 2000
    avec un filtre d’activité au XXe siècle, les autres pistes de 1830 à 2005, en boucle,
    y compris les poètes sans article Wikipédia francophone ;
  - **BnF en continu** : « BnF — notices de poètes » — les 16 000+ notices de poètes de
    data.bnf.fr (le catalogue d'autorité de la Bibliothèque nationale de France), balayées en
    trois passes tournantes : par année de décès (1900 → 2010), par année de naissance
    (1840 → 2005, pour les poètes vivants), puis les notices sans dates. C'est la source la
    plus riche pour les **poètes rares et introuvables ailleurs** ; chaque suggestion porte
    son lien « Notice BnF » et ses dates quand la notice les donne ;
  - *enrichissement sans article Wikipédia* : les auteurs trouvés via la BnF ou Wikidata sans
    page Wikipédia sont **retrouvés dans Wikidata par leur notice d'autorité BnF (P268)** puis
    complétés depuis les notices (dates, professions, photo, description, œuvres) ;
  - *par nom* : cherche un auteur précis sur Wikipédia.
  Toutes les recherches continues tournent jusqu'à l'arrêt manuel et **reprend où elles
  s'étaient arrêtées** au lancement suivant. Les résultats arrivent dans une file de
  **suggestions à valider** (valider, modifier le nom, ignorer, filtrer). Rien n'entre dans
  votre base sans votre validation.
- **Revues poétiques** (onglet « Revues ») : consultation des revues et magazines poétiques dont la période chevauche le XXe siècle, avec recherche par titre, description ou QID. Le titre de chaque notice ouvre une fiche interne avec une biographie courte (complétée depuis Wikipédia si nécessaire), les dates, le lien source Wikipédia, le nombre de numéros et les cases de possession ; les cartes n'affichent pas de liens externes. Le catalogue local `data/revues.json` est un secours partiel sourcé par Wikipédia et Wikidata ; le bouton « Actualiser Wikidata » effectue une requête bornée et le catalogue local reste disponible hors ligne. Ces revues ne sont pas ajoutées à la bibliothèque des auteurs.
- **Reprise après interruption** : si le système suspend l'app (écran éteint, autre
  application), la position de la recherche est mémorisée en permanence (année Wikidata en
  cours, notice BnF en cours, pages de catégorie déjà traitées). Rien ne redémarre tout seul :
  relancez la recherche ou l'Auto-pilote — ou touchez le bouton « ▶ Reprendre » — ils
  reprennent exactement où ils s'étaient arrêtés. Pendant une recherche, l'app tente de
  maintenir l'écran allumé (Wake Lock, Android), et le bouton « ■ Arrêter » interrompt
  immédiatement le travail en cours.
- **Notices d'autorité** : chaque fiche affiche les identifiants VIAF, ISNI, BnF, LoC et GND
  extraits de Wikidata, avec liens cliquables. Lors de l'enrichissement, la chaîne d'autorité
  est suivie automatiquement : notice BnF → ISNI → VIAF permettent de retrouver l'entité
  Wikidata (et donc bios, dates, photo, œuvres) même sans article Wikipédia. La bibliothèque
  du Congrès (LoC, appelable directement) fournit aussi les professions (« Poet »…). VIAF et
  GND bloquent les appels directs du navigateur (CORS) : leurs fiches restent accessibles en
  liens, et leurs données parviennent à l'app via Wikidata qui les agrège.
- **Bio en d'autres langues** : si ni la Wikipédia francophone ni l'anglophone n'ont d'article,
  l'app suit les liens interwiki de Wikidata (arabe, espagnol, allemand, italien, portugais,
  russe) pour extraire une biographie — priorité à la Wikipédia arabe pour les poètes découverts
  comme de langue arabe — et lit la section œuvres de cet article.
- **Ré-analyse des œuvres** : sur chaque fiche (« ⟳ Ré-analyser les œuvres ») ou pour toute
  la base (« ⟳ Ré-analyser toutes les œuvres » dans l'onglet Bibliothèque), les listes
  d'œuvres sont reconstruites à zéro avec les filtres actuels — corrige notamment les fiches
  contaminées par les anciennes versions. Les œuvres saisies manuellement et celles écartées
  (✕) sont conservées.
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
