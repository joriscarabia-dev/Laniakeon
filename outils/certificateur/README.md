# Certificateur de bureau — « Poètes du XXe siècle »

Outil compagnon de l'APK : il fait sur votre ordinateur, **en quelques heures**, le travail
de certification et de tri des œuvres que l'Auto-pilote du téléphone fait en plusieurs semaines.

- **Sans dépendance** : Node.js 18 ou plus récent, rien à installer d'autre.
- **Mêmes règles que l'APK** : certification BnF + Wikidata, double signal avant toute
  suppression, œuvres possédées et manuelles toujours protégées.
- **LLM local en option** (Ollama, votre GPU) : classifie les titres ambigus. Le LLM
  **certifie** mais ne supprime jamais seul (voir règles plus bas).

## Installation

1. Installer Node.js 18+ : https://nodejs.org (version « LTS »)
2. Créer un jeton GitHub avec la case `repo` cochée :
   github.com → photo de profil → Settings → Developer settings →
   Personal access tokens → Tokens (classic) → Generate new token (classic)
3. Dans un terminal, à la racine du dépôt :

```
set GH_TOKEN=ghp_votre_jeton        (Windows, invite de commandes)
export GH_TOKEN=ghp_votre_jeton     (Mac / Linux / PowerShell : $env:GH_TOKEN="…")
```

## Utilisation

### Avec la fenêtre du logiciel (recommandé)

Après le clone, ouvrez le dossier `Laniakeon` et **double-cliquez sur
`Lancer-Certificateur.bat`** : c'est tout. Le logiciel s'ouvre dans sa propre
fenêtre (mode application, avec son icône dans la barre des tâches), sans
navigateur ni commandes à taper. Une petite fenêtre noire reste ouverte à
l'arrière-plan : c'est le moteur, vous pouvez la réduire. Pour publier la base,
tapez d'abord votre jeton dans un CMD (`set GH_TOKEN=ghp_...`) — ou laissez-le
de côté pour un simple essai.

En variante, la même fenêtre s'ouvre aussi avec :

```cmd
node outils/certificateur\interface.js
```

Fenêtre autonome, sans barre d'adresse ni onglets, sur http://localhost:8477
(serveur local uniquement, rien n'est exposé sur le réseau) : bouton de
lancement, barre de progression, compteurs en direct (œuvres certifiées,
retirées, à vérifier ; auteurs validés, suspects, sans source) et le journal
complet, décision par décision avec sa source. Le journal se termine toujours
par une ligne explicite **« ✅ PASSAGE TERMINÉ »** : quand elle apparaît, tout
est fini et vous pouvez relancer ou fermer.

Le journal détaille chaque étape en temps réel : enrichissement
(biographies et drapeaux), audit des auteurs, certification œuvre par œuvre
(chaque œuvre traitée apparaît avec sa décision et sa source).

### En ligne de commande

**Essai sans rien écrire (recommandé pour commencer) :**

```
node outils/certificateur/certificateur.js --download --limit 200
```

**Certification complète + publication de la base sur le dépôt :**

```
node outils/certificateur/certificateur.js --download --push
```

L'APK téléchargera la base à jour au prochain démarrage (bouton « Mettre à jour la base »).

**Avec le LLM local (si Ollama est installé et un modèle téléchargé) :**

```
ollama pull mistral-small
node outils/certificateur/certificateur.js --download --push --ollama http://localhost:11434 --model mistral-small
```


Le LLM **certifie uniquement** : quand il reconnaît un recueil, l'œuvre reçoit le tampon
`llm`. S'il ne connaît pas l'œuvre, il répond « inconnu » et **rien ne change** : l'œuvre
reste dans la base. Le LLM n'a techniquement aucun moyen de supprimer quoi que ce soit.

**Travailler sur un fichier local :**

```
node outils/certificateur/certificateur.js --in base.json --out base-certifie.json
```

## Options

| Option | Rôle |
|---|---|
| `--download` | lit `data/base.json` depuis le dépôt |
| `--in <fichier>` | lit un fichier local à la place |
| `--out <fichier>` | écrit la base certifiée dans un fichier |
| `--push` | publie la base certifiée sur `main` (nécessite `GH_TOKEN`) |
| `--continu` | mode autonome : enchaîne les passages tout seul (avec `--push`) jusqu'à traiter toute la base, puis annonce « BASE ENTIÈREMENT TRAITÉE » |
| `--workers N` | requêtes Wikidata en parallèle (défaut 3 — rester poli avec l'API) |
| `--limit N` | traiter les **N prochains auteurs pas encore traités** (les déjà traités sont sautés — mettez toujours le même chiffre, par ex. 10, la base avance à chaque passage) |
| `--ollama URL` | active le LLM local (défaut http://localhost:11434) |
| `--model M` | modèle Ollama à utiliser |
| `--bio-cap N` | biographies complétées par passage (défaut 300) |
| `--prune-authors` | retire les fiches d'auteurs non poétiques (hors musique) de la base |
| `--reprise` | **une seule commande dédiée** (hors passage normal) : réintègre les auteurs écartés et les œuvres retirées à tort, puis nettoie le journal |
| `--reset` | **repartir sur une base saine** : efface tous les verdicts (certifiés, écartés, à vérifier) puis re-juge toute la base avec les règles actuelles. Œuvres possédées/manuelles et ajouts admin/utilisateurs toujours protégés ; les œuvres retirées lors des passages précédents ne reviennent pas (voir `--reprise`) |
| `--dry-run` | avec `--push` : calcule tout mais ne publie pas |

## Reprise : réparer les écartements à tort (optionnel, jamais automatique)

Le passage normal et le mode continu **n'appellent jamais** la reprise : elle ne tourne que si
vous la lancez explicitement :

```bash
node outils/certificateur/certificateur.js --reprise --push
```

Ce qu'elle fait, en une commande :

1. télécharge la base partagée et le journal des écartés (`removals.json`) ;
2. récupère **la base d'avant le dernier passage** dans l'historique git — les fiches
   restaurées repartent donc complètes (œuvres, bio, identifiants BnF/Wikidata/ISNI) ;
3. réintègre les auteurs écartés (statut effacé pour être rejugé) et les œuvres retirées
   dont la source de retrait est « BnF : partition/musique » — la classe où les faux positifs
   sont prouvés. Les retraits « filtre de titre » restent définitifs ;
4. nettoie le journal et **note chaque nom réintégré dans une liste d'immunité** : une reprise
   ultérieure ne les réintégrera **plus jamais** (une seule chance par nom — pas de
   rescan infini, pas de gaspillage). Si un auteur réintégré est re-écarté ensuite par les
   règles normales, il le reste ;
5. publie ; les passages normaux suivants rejugent les réintégrés comme n'importe quel
   auteur, avec les règles à jour.

Sans `--push`, la reprise fait un aperçu (`--out` pour écrire dans un fichier local).

## Enrichissement des biographies et des drapeaux (étape 1/4)

Avant la certification, chaque passage **complète les fiches d'auteurs** :

- **Biographies** : une description (2-3 phrases) est récupérée sur Wikipédia
  (français, puis anglais si absent) pour les auteurs qui n'en ont pas.
  Les biographies existantes ne sont **jamais** remplacées. Réglable avec
  `--bio-cap N` (défaut 300 auteurs par passage).
- **Drapeaux / origines** : nationalités manquantes récupérées en cascade —
  d'abord **Wikidata** (propriété P27, pays de citoyenneté, par lots de 50),
  puis la **BnF** (data.bnf.fr, « pays associé à la personne » de la notice
  d'autorité — le même RDF fournit gratuitement le PPN IdRef), puis le
  **GND allemand** (d-nb.info, champ 043 du MarcXML — gère les binationaux,
  ex. France + Inde), puis **IdRef / SUDOC** (idref.fr, champ UNIMARC 102
  « nationalité », codes ISO). Les autres notices d'autorité listées sur
  Wikipédia n'exposent pas de nationalité exploitable (VIAF, ISNI, LoC — dont
  la fiche JSON ne contient aucun pays), et BNE refuse l'accès automatisé. Dès qu'une
  nationalité est trouvée, c'est le drapeau associé. Un code pays inconnu est
  ignoré (jamais deviné). L'APK affiche ensuite le drapeau sur la fiche. Les
  drapeaux existants ne sont pas touchés.

Cela prépare aussi la recherche : pays et siècles sont ainsi connus pour
presque tous les auteurs.

## Explorer la base depuis le PC (recherche)

La fenêtre contient un module **« Explorer la base (recherche sur PC) »**, plus
confortable que le téléphone : recherche par nom ou mots-clés, filtre par
**pays** (drapeaux) et par **siècle**, pagination, et pour chaque auteur ses
dates, son siècle, son nombre d'œuvres (dont certifiées), la présence d'une
bio et ses sources officielles. Les résultats viennent de la base **publiée
sur `main`** : lancez d'abord un passage avec `--push` (ou « Mettre à jour la
base ») pour chercher dans la dernière version.

## Les règles de décision (identiques à l'APK)

| BnF / Wikidata | Titre | Décision |
|---|---|---|
| type = poésie | peu importe | **certifiée** (tampon `bnf`/`wd`) |
| type = prose | hors poésie | **retirée** (double signal) |
| type = prose | titre neutre | conservée (le doute profite à la poésie) |
| LLM dit « poesie » | peu importe | **certifiée** (tampon `llm`) |
| LLM dit « prose » | — | **aucun effet** : l'œuvre reste |
| aucun verdict | — | **conservée**, comptée « à vérifier » |
| lien Gallica, sonate, revue, manuel… | — | retirée (filtres de titres) |

Les œuvres **possédées** (cases cochées) et **ajoutées manuellement** ne sont jamais touchées.

## Liste fiable : vos auteurs et œuvres de référence (fiables.csv)

Créez un fichier `fiables.csv` dans le même dossier que `Lancer-Certificateur.bat`
(donc à côté de `interface.js`), une ligne par œuvre au format :

```
Auteur;Titre de l'œuvre
```

- Séparateur `;` ou tabulation, encodage UTF-8, lignes commençant par `#` ignorées.
- Une ligne « Auteur » seule est acceptée (les œuvres pourront venir plus tard).
- Au chargement de la base, chaque œuvre est ajoutée si absente puis certifiée d'office
  (source « fiable ») et **jamais retirée** par les passages suivants — comme les œuvres
  possédées et manuelles, la décision de l'utilisateur prime sur les sources automatiques.
- La reconnaissance des titres tolère les variantes (« Le Cornet à dés » ≡
  « Le Cornet à dés (édition originale) ») : aucun doublon n'est créé.
- Les auteurs absents de la base sont signalés dans le journal du passage
  (vérifiez l'orthographe utilisée par la base).

Exemple :

```
Max Jacob;Le Cornet à dés
Claude Delarue;Le Mal du pays
```

## Garanties

- **Une œuvre absente d'Internet n'est jamais supprimée.** Sans verdict BnF ni Wikidata,
  elle est conservée et simplement comptée « à vérifier ». Le LLM ne peut pas la retirer,
  même s'il ne la connaît pas : il ne répond « inconnu » et passe à la suivante.
- **Le LLM ne supprime rien.** Il ajoute uniquement le tampon `llm` quand il *connaît*
  l'œuvre comme un recueil. La suppression ne peut venir que du double signal
  Wikidata (« type = prose ») + titre hors poésie — deux sources, jamais une seule.
- **Vos données sont intouchables** : œuvres possédées et ajoutées manuellement, jamais modifiées.

## Consultation d'Internet : BnF, OpenLibrary et Google Books, œuvre par œuvre

Pour chaque œuvre **encore indécise** après Wikidata et le LLM, l'outil interroge
trois catalogues en ligne (requêtes espacées, pas de saturation des services) :

- **Catalogue BnF (API SRU)** — si une notice correspond à l'auteur et au titre :
  - document **musical** (partition, musique enregistrée), image, carte, vidéo… →
    l'œuvre est **retirée** (preuve matérielle d'un type hors poésie) ;
  - **texte imprimé** sans genre précisé → l'œuvre est **conservée** (le journal
    l'indique : « BnF connaît … imprimé, genre non précisé ») ;
- **OpenLibrary** — les sujets d'une édition au titre correspondant tranchent :
  sujets *poetry / poésie* → **certifiée** (tampon `ol`) ; sujets *novel / roman /
  théâtre…* → signal prose (retrait seulement si le titre confirme).
- **Google Books** — interrogé seulement si BnF et OpenLibrary n'ont rien tranché ;
  les catégories éditoriales du volume au titre correspondant tranchent :
  *Poetry* → **certifiée** (tampon `gb`) ; *Fiction, Literary Criticism, Science,
  Biography…* → signal prose (retrait seulement si le titre confirme). Sans clé
  API, quota ~1 000 requêtes/jour par IP, plafonné à 150 requêtes par passage ;
  au-delà (ou en cas d'indisponibilité), l'œuvre reste simplement conservée.

Une œuvre qu'aucun de ces catalogues ne connaît reste **conservée**, à
vérifier. Pour limiter la charge, au plus 30 œuvres indécises par auteur sont
consultées par passage (`--web-cap N` pour ajuster) ; les passages suivants
continuent — les décisions déjà prises ne sont jamais refaites.

## Garde d'identité Wikidata

Les œuvres Wikidata ne sont utilisées que si le label de l'élément Wikidata
correspond à l'auteur de la fiche (au moins un token commun du nom). Si
l'élément pointé porte un autre nom (ex. une fiche « Lilach Lachman » qui
récupérait les œuvres de *John Keats* par erreur d'identifiant), les œuvres
sont **ignorées** et le journal affiche un avertissement — les autres sources
(BnF, OpenLibrary, Google Books, LLM) continuent normalement. Aucune donnée
n'est perdue : la fiche est simplement jugée sur des sources fiables.

## Statuts des auteurs (ce qui fait avancer les passages)

À la fin du traitement d'un auteur, un **statut** est enregistré dans sa fiche :

| Statut | Quand | Effet |
|---|---|---|
| **certifié** | au moins une œuvre de poésie certifiée, ou biographie « poète » | validé, ne sera plus retraité |
| **à vérifier** | auteur ajouté par un utilisateur, sans preuve en ligne | réservé à la relecture admin, jamais écarté automatiquement |
| **écarté** | identité non poétique claire (journaliste, musicien, homme politique…) ET aucune œuvre de poésie certifiée | retiré seulement avec `--prune-authors` |
| **inconnu** | aucune information exploitable en ligne | conservé en l'état, ne sera plus retraité |

Règles qui découlent de vos cas : un auteur avec une œuvre certifiée mais sans
bio est **certifié par conséquence** ; un auteur « poète » dans sa bio sans
œuvre encore trouvée est **certifié** ; un auteur introuvable sur Internet est
**gardé pour l'instant** (inconnu) ; un auteur ajouté par un utilisateur avec
une œuvre non référencée part en **à vérifier** — seul l'admin tranche.

Le champ « Nouveaux auteurs à traiter » de la fenêtre (ou `--limit`) compte
parmi les auteurs **sans statut** : les déjà traités (certifiés, inconnus…) sont
sautés. Laissez 10 : chaque passage traite les 10 auteurs suivants jamais
traités, et la base avance toute seule.

## Validation des auteurs par sources officielles

À chaque passage, l'outil classe chaque fiche d'auteur selon ses **ancres officielles**
déjà enregistrées dans la base :

- notice **BnF** (ark `data.bnf.fr`) — source gouvernementale ;
- **ISNI / VIAF / GND / LoC** — autorités internationales et bibliothèques nationales ;
- **Wikidata** — fiche structurée.

Résultat affiché en fin de passage, trois catégories :

| Catégorie | Signification |
|---|---|
| **validés** | au moins une ancre officielle, profil cohérent avec la poésie |
| **suspects** | musiciens, hommes politiques, clercs… détectés par profil (jamais poète d'après les sources) |
| **sans source officielle** | aucune ancre en ligne — **listés, jamais supprimés** |

Chaque décision (certifiée / retirée / conservée à vérifier / possédée protégée)
est affichée dans le journal de l'interface, avec sa source (BnF, Wikidata, LLM
local, filtre de titre…). Avec `--prune-authors`, seules les fiches
**suspects** sont retirées de la base — et encore : celles dont vous possédez des œuvres
ou que vous avez complétées à la main sont toujours protégées.

## En cas de problème réseau

Si Wikidata ou Wikipédia sont momentanément injoignables (message « service
indisponible »), le passage **continue quand même** : drapeaux et biographies
seront complétés au prochain passage, rien n'est perdu. Chaque requête est
limitée à 20 secondes, et si le réseau est vraiment coupé l'enrichissement
s'interrompt de lui-même en quelques secondes avec un message clair au lieu de
bloquer. Relancez plus tard : les auteurs déjà traités sont sautés, le passage
reprend là où il s'était arrêté.

## Tests

```
node outils/certificateur/test.js
```

## Durées indicatives

À 3 workers, ~17 000 auteurs : environ 2 à 4 heures. Avec `--workers 5`, comptez moins,
mais restez sous 6 pour ne pas être bridé par l'API Wikidata. L'outil peut être relancé :
les œuvres déjà certifiées sont simplement confirmées.

## Découverte de nouveaux auteurs (ordinateur)

La case « **Découvrir de nouveaux auteurs** » (ou `--decouvrir`) lance avant le
passage la même recherche que l'onglet Découvrir de l'application : les 6 pistes
Wikidata (nés avec article FR, langue française, nationalité française, langue
arabe, francophonie élargie, poétesses, Afrique & Caraïbes), année par année de
1830 à 2005.

- Chaque nouveau poète est ajouté **avec ses œuvres Wikidata** (dédupliquées),
  puis bio, drapeaux et certification suivent dans le même passage.
- Sont ignorés : auteurs déjà connus (Wikidata ou nom normalisé) et noms
  présents au journal des écartés.
- La recherche avance de **1 à 3 ans par passage** (par défaut 3) et reprend où
  elle s'est arrêtée : le pointeur est conservé dans
  `decouverte-pointeur.json`, à côté du certificateur.
- Options : `--decouvrir-annees N` (années balayées par passage),
  `--decouvrir-annee A` (reprendre à une année précise).

```
node certificateur.js --download --decouvrir --push
```
