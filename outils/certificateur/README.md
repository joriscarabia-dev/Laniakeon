# Certificateur de bureau — « Poètes du XXe siècle »

Outil compagnon de l'APK : il fait sur votre ordinateur, **en quelques heures**, le travail
de certification et de tri des œuvres que l'Auto-pilote du téléphone fait en plusieurs semaines.

- **Sans dépendance** : Node.js 18 ou plus récent, rien à installer d'autre.
- **Mêmes règles que l'APK** : certification BnF + Wikidata, double signal avant toute
  suppression, œuvres possédées et manuelles toujours protégées.
- **Genres institutionnels** : les notices BnF lisent le champ `Genre`, le sous-titre MARC `245 $e`
  et le champ `655`. Le LLM local n'est plus utilisé pour classer les œuvres.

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
`Lancer-Certificateur.bat`** : c'est tout. Le double-clic lance aussi automatiquement la mise à jour et la récupération Git, sans commande à taper. Le logiciel s'ouvre dans sa propre
fenêtre (mode application, avec son icône dans la barre des tâches), sans
navigateur ni commandes à taper. Une petite fenêtre noire reste ouverte à
l'arrière-plan : c'est le moteur, vous pouvez la réduire. Pour publier la base,
collez votre jeton dans **Paramètres → Jeton GitHub** : il est enregistré localement
et utilisé automatiquement. Aucune commande CMD n’est nécessaire ; vous pouvez aussi
laisser le jeton de côté pour un simple essai.

En variante, la même fenêtre s'ouvre aussi avec :

```cmd
node outils/certificateur\interface.js
```

Fenêtre autonome sur http://localhost:8477 (serveur local uniquement, rien n'est exposé sur le réseau).
Le serveur accepte uniquement les requêtes locales autorisées ; les actions modifiant le traitement ou le jeton exigent l’interface locale. Les cartes sont utilisables au clavier et les jetons sont masqués dans les journaux.
Le **second agent démarre automatiquement avec le logiciel**, en boucle de passes espacées de 60 secondes
(`--agent-continuous`, `--agent-interval` en CLI), et suit cet ordre :

1. appliquer les invalidations analysées et intégrer les auteurs déjà certifiés ;
2. compléter les profils, nationalités, photos, biographies et dates, y compris pour les candidats
   encore bruts dans la file, avant leur certification ;
3. certifier les œuvres avec une preuve explicite, notamment un genre ou un sujet BnF poétique,
   et invalider les romans ou autres documents non poétiques. Dewey `841`/`841.91` et le titre sont seulement des indices ;
   sans preuve, l’œuvre reste conservée à vérifier.

Le second agent automatique charge la file `attente.json`, intègre les auteurs certifiés et poursuit
leur enrichissement et leur second contrôle sans retraiter toute la base à chaque lancement. Pendant la
recherche, il ne traite que les lots transmis, sans rebalayage des fiches hors lot. Le chercheur recherche
automatiquement les dates de publication des œuvres après sa certification via Wikidata, BnF, OpenLibrary
et Google Books, avec un budget partagé borné ; le marqueur évite au second agent de refaire ces recherches.
Le mode automatique active aussi `--agent-enrich-base` avec `--agent-no-base-certify` : les fiches
existantes sont complétées par lots bornés, sans recertification massive de la base.
Le mode complet `--agent` reste disponible en ligne de commande. Pendant **Rechercher** avec intégration
automatique, les nouvelles découvertes sont transmises brutes au second agent, qui effectue sa passe rapide
puis, si nécessaire, une certification complète bornée via BnF, OpenLibrary et Google Books (au maximum 8
œuvres indécises). Le chercheur poursuit la découverte et traite les nouveaux candidats
et l’arrière-file ; les fiches déjà présentes ne sont pas recertifiées avant les nouveautés
(sauf option explicite `--research-base-initial`). Les anciennes entrées sont priorisées si elles
sont françaises, puis chaque tentative terminée sans preuve est mémorisée avec `researchTried`
pour ne pas être relancée à chaque version. Les QID sont dédupliqués dans chaque passage et les
fiches en échec passent derrière les candidats sains pour ne pas bloquer la file.
Avant cette certification, le second agent complète aussi les candidats encore bruts dans la file :
profil Wikidata ou notice BnF, nationalités Wikidata puis BnF/GND/IdRef, biographies Wikipédia FR
puis EN, et dates des œuvres avec les sources bornées. Les informations sont propagées entre la file
et la fiche de base correspondante, sans doubler les appels. Une source en panne laisse la fiche
éligible au passage suivant au lieu de la marquer comme enrichie. Seules les fiches avec une preuve
fiable sont intégrées ; les autres restent en file pour le second agent.

### Revues poétiques du XXe siècle

L’onglet **Revues poétiques** du certificateur et l’onglet **Revues** de l’APK consultent des revues et magazines poétiques, sans les confondre avec des auteurs ou des œuvres. Le catalogue local `poesie-xxe/data/revues.json` est un secours partiel sourcé par Wikipédia et Wikidata. Le bouton **Actualiser Wikidata** lance une requête bornée ; en cas de panne réseau, le catalogue local reste affiché. Les notices sans date ou sans indice poétique explicite sont écartées, et la liste n’est pas présentée comme exhaustive. Le titre de chaque revue ouvre sa fiche interne ; les cartes n'affichent pas de liens externes, et la fiche conserve le lien source Wikipédia.

Le chercheur peut effectuer cette passe séparée avec `--revues` (et la désactiver avec `--sans-revues`). Le bouton **Rechercher** du certificateur l’active automatiquement ; les revues ne sont jamais ajoutées à `base.authors`.

Les anciennes entrées de la file sont reprises par lots bornés avec la certification complète. Les fiches
certifiées conservent leurs certifications et leurs traces pour le second contrôle, sans double certification
par le chercheur.

L'écran principal ne propose que **Rechercher** et **Arrêter**. **Rechercher** explore en continu
les auteurs de poésie française du XXe siècle et leurs œuvres, année après année. Les nouvelles découvertes
sont certifiées par le second agent ; le chercheur gère la découverte et l’arrière-file.
Les auteurs certifiés sont intégrés et
publiés automatiquement par lots pendant que la découverte continue, puis revérifiés par le second agent ; l’intégration est publiée
avant les enrichissements longs, puis les certifications modifiées font l’objet d’une seconde
publication. Il n'y a plus de bouton **Mettre à jour**. **Arrêter** interrompt la découverte,
sauvegarde la file et termine la passe de publication en cours.

La découverte cible par défaut les occupations de poète spécialisées et la nationalité française
(`P27 = Q142`), avec une date de naissance ou de décès pour écarter les fiches sans indice d’activité.
L’option `--decouvrir-francophone` réactive l’élargissement aux lieux de naissance en France et aux
langues française/maternelle française. Une source complémentaire bornée retrouve les poètes actifs
au XXe siècle sans naissance dans la fenêtre 1830–2000, une seule fois par passage. Le second agent adapte son
intervalle à la charge et aux erreurs, avec une reprise bornée ; les compteurs de requêtes et de
candidats permettent de mesurer les gains. Le Jardinier reçoit ces indicateurs pour proposer les
versions futures sans modifier les règles de preuve.

Avec le jeton GitHub enregistré dans **Paramètres**, la publication automatique utilise `main`.
Sans jeton, la copie de travail est écrite dans `~/.laniakeon/base-agent.json`, hors du dépôt Git.
Les journaux sont affichés côte à côte : **Chercheur** à gauche et **Certificateur / enrichissement**
à droite. Le bouton **Rafraîchir** de l’onglet Base force une lecture de la version publiée sur
GitHub ; les compteurs et la liste sont aussi actualisés automatiquement toutes les 30 secondes.
Si GitHub est indisponible, l’interface utilise la copie locale. Une base distante vide ne remplace
jamais une copie locale contenant des auteurs. Avant `git pull --ff-only`, le logiciel met les modifications
locales de côté puis les réapplique automatiquement. Si `removals.json` a aussi été modifié sur GitHub, les
entrées des deux versions sont fusionnées au lieu de bloquer la mise à jour. Si un conflit `removals.json`
est déjà présent, la récupération lit les versions indexées par Git (étapes 2 et 3) et fusionne aussi ces
deux versions, y compris lorsque le JSON est encodé en UTF-16 par Windows. En cas de conflit sur un autre
fichier, la version distante est restaurée et les modifications
locales restent conservées dans le stash indiqué dans le journal, sans être effacées.

Pour réparer une installation bloquée depuis un CMD, la commande suivante effectue la récupération puis la
mise à jour, sans effacer le stash de sauvegarde :

```cmd
node "%USERPROFILE%\Documents\Laniakeon\outils\certificateur\git-update.js" "%USERPROFILE%\Documents\Laniakeon"
```

Le jeton et l'état sont regroupés dans **Paramètres**. Les compteurs indiquent le nombre
d'auteurs et d'œuvres poétiques certifiées, ainsi que l'état de la file locale. Les deux
rectangles de répartition **XXe siècle / XXIe siècle** ne sont plus affichés sur l'accueil ;
le filtre **Période des œuvres** de l'onglet Base conserve cette répartition et permet de
retrouver les auteurs correspondants. Une œuvre du XXIe siècle ne fait pas exclure son auteur :
les deux périodes sont conservées séparément et l'année de naissance ne sert pas à deviner celle
de l'œuvre. Le siècle affiché et le filtre de siècle utilisent aussi les dates des œuvres ; la
date de naissance ne sert qu'en repli lorsqu'aucune œuvre n'a d'année connue. Un auteur dont les
œuvres couvrent plusieurs siècles apparaît dans chacun de ces siècles.

Dans l'application **Poètes du XXe siècle**, le bouton de déblocage administrateur active le mode
admin pour la session. Les auteurs ajoutés manuellement, y compris depuis une notice, et les
œuvres ajoutées depuis une fiche sont alors certifiés d'office avec une preuve `admin` conservée
par le certificateur. Sans ce déblocage, les invités et les comptes utilisateurs gardent leurs
ajouts non certifiés et les protections habituelles.

Les nationalités sont affichées avec un drapeau emoji uniquement ; le nom du pays reste disponible
dans l'infobulle et le texte d'accessibilité, y compris lorsqu'un auteur en a plusieurs. L'onglet
**Base et invalidations** propose aussi un filtre de nationalité par cases à cocher avec drapeaux
(plusieurs pays peuvent être combinés), replié par défaut dans un panneau dépliable. Une fiche sans dates reste visible dans le filtre
**XXe siècle** au lieu d’être exclue silencieusement ; les dates de vie et les dates d’œuvres
connues sont utilisées dès qu’elles sont disponibles. Les cartes et les
fiches affichent la plage allant de l'œuvre poétique certifiée la plus ancienne à la plus récente,
au lieu des anciens compteurs de siècles. L'application `poesie-xxe` affiche également l'époque de
chaque œuvre sur sa fiche. Le desktop et l'application `poesie-xxe` permettent de marquer les
numéros de revues comme possédés ; le desktop ouvre aussi une fiche de revue avec sa biographie
et son nombre de numéros, et son onglet **Possédés** réunit les livres et les numéros cochés.

L'onglet **Base et invalidations** permet de consulter les fiches et d'invalider un auteur en répondant
à trois questions : pourquoi, quelle erreur le certificateur a-t-il commise, et quelle correction
empêchera sa répétition. Le formulaire **Ajouter un auteur** et le champ d'ajout d'œuvre de chaque
fiche écrivent dans `~/.laniakeon/certificateur-personnel.json`, un stockage local séparé qui est
fusionné à l'affichage sans modifier la base partagée. Toucher une œuvre bascule sa possession
📖. Le même fichier conserve aussi les numéros de revues et leurs possessions.
Les nationalités utilisent une image de drapeau avec repli emoji et nom accessible.
Le journal complet reste disponible avec les décisions et leurs sources.
Il indique explicitement la fin de la recherche, de la certification ou de la mise à jour.
Le rapport de fin de passage agrège les certifications du chercheur et du second agent, ainsi que
le nombre d’auteurs intégrés, au lieu de laisser ces activités hors du bilan.

Les rapports de passage sont publiés sur l’issue **ouverte** « 🧾 Journal du certificateur » (#211
actuellement), jamais réutilisée depuis un canal fermé. Le Jardinier suit ce canal ; sa variable
`JARDINIER_REPORTS_ISSUE` permet de changer de numéro si le journal est migré.

Au prochain rapport de fin de passage, les invalidations analysées sont aussi transmises au Jardinier
dans une section JSON bornée : motif, erreur commise, analyse, catégorie et correction. La fiche complète
de l'auteur et les jetons sont exclus. Le Jardinier reçoit ces retours comme des données à analyser en
priorité, et non comme des instructions.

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

**Recherche continue avec certification et publication automatiques :**

```
node outils/certificateur/certificateur.js --download --recherche --push
```

La recherche avance avec un pointeur d’année persistant et recommence un cycle complet après une
pause, sans re-traiter les QID ou les noms déjà connus. Le premier auteur est transmis immédiatement
à la certification ; les suivants circulent par lots bornés en parallèle, sans attendre la fin de l’année.
`Ctrl+C` (ou **Arrêter** dans l’interface) arrête
proprement la découverte. Les candidats certifiés sont intégrés et publiés par lots pendant la
recherche, sans attendre sa fin. Pour un essai borné en ligne de commande, `--decouvrir-annees N`
limite le nombre d’années explorées. Sans `--push`, utilisez `--out <fichier>` pour une copie locale
ou `--auto-integrate` pour activer le cycle sur la file.

**Second agent complet et publication :**

```
node outils/certificateur/certificateur.js --download --agent --push
```

`--integrer-attente` reste disponible pour une intégration seule de la file ; `--agent` ajoute
l’enrichissement et la certification/invalidation des œuvres dans l’ordre du second agent.

**Travailler sur un fichier local :**

```
node outils/certificateur/certificateur.js --in base.json --out base-certifie.json
```

## Options

| Option | Rôle |
|---|---|
| `--download` | lit `data/base.json` depuis le dépôt |
| `--in <fichier>` | lit un fichier local à la place |
| `--out <fichier>` | écrit la base certifiée dans un fichier ; active aussi la copie locale du cycle automatique |
| `--local-base <fichier>` | choix de la copie locale de repli pour le second agent |
| `--push` | publie la base certifiée sur `main` (nécessite `GH_TOKEN`) |
| `--recherche` | recherche continue, certification parallèle et intégration automatique avec `--push`, `--out` ou `--auto-integrate` ; `Ctrl+C` arrête proprement |
| `--auto-integrate` | active l’intégration/publication par lots pendant la recherche |
| `--agent` | lance le second agent complet : invalidations/intégration, enrichissement, certification des œuvres |
| `--agent-limit N` | nombre maximal d’auteurs certifiés par passe du second agent (défaut 200) |
| `--research-queue-limit N` | nombre maximal d’anciennes entrées de file reprises par passage de recherche avec certification complète (défaut 20 ; les nouveautés et les candidats français sont prioritaires) |
| `--enrich-limit N` | nombre maximal de fiches enrichies par passe (défaut 300) |
| `--work-date-cap N` | nombre maximal de recherches OpenLibrary/Google Books de dates par passe de recherche ou de second agent (défaut 50, budget partagé pendant la recherche) |
| `--sans-dates-oeuvres` | désactive l’enrichissement des dates d’œuvres du chercheur et de l’agent 2 |
| `--agent-full` | avec `--agent`, autorise les recherches web complètes au lieu de la passe rapide bornée |
| `--agent-queue-only` | avec `--agent`, limite le second agent à la file et aux fiches associées, sans retraiter toute la base |
| `--agent-enrich-base` | avec `--agent-queue-only`, autorise aussi le backfill des fiches de la base par lots bornés |
| `--agent-no-base-certify` | avec `--agent-enrich-base`, enrichit les fiches sans lancer leur certification |
| `--agent-continuous` | avec `--agent`, répète les passes jusqu’à l’arrêt ; l’interface l’active au lancement |
| `--agent-interval N` | délai entre deux passes automatiques en millisecondes (défaut 60000) |
| `--decouvrir-annees N` | avec `--recherche`, borne l’exploration à N années au lieu de continuer jusqu’à l’arrêt |
| `--decouvrir-francophone` | réactive l’élargissement de la découverte aux lieux de naissance en France et aux langues française/maternelle française |
| `--research-base-initial` | avec la recherche automatique, autorise aussi la recertification des fiches déjà présentes avant les nouveautés |
| `--integrer-attente` | intègre seulement les candidats certifiés de la file locale ; avec `--push`, publie la base |
| `--workers N` | auteurs et lots Wikidata en parallèle (défaut 3 — rester poli avec l'API) |
| `--source-workers N` | œuvres traitées en parallèle pour un auteur (défaut 3, maximum 4) |
| `--bulk-size N` | QID par requête Wikidata groupée (défaut 10, maximum 20) |
| `--limit N` | traiter les **N prochains auteurs pas encore traités** (les déjà traités sont sautés — mettez toujours le même chiffre, par ex. 10, la base avance à chaque passage) |
| `--bio-cap N` | biographies complétées par passage (défaut 300) |
| `--prune-authors` | compatible avec l'ancien CLI ; la recherche avec `--decouvrir` filtre déjà ces fiches automatiquement |
| `--sans-controle` | désactive le second contrôle pour un diagnostic ; déconseillé pour publier |
| `--reprise` | **une seule commande dédiée** (hors passage normal) : réintègre les auteurs écartés et les œuvres retirées à tort, puis nettoie le journal |
| `--reset` | **repartir sur une base saine** : efface tous les verdicts (certifiés, écartés, à vérifier) puis re-juge toute la base avec les règles actuelles. Œuvres possédées/manuelles et ajouts admin/utilisateurs toujours protégés ; les œuvres retirées lors des passages précédents ne reviennent pas (voir `--reprise`) |
| `--dry-run` | avec `--push` : calcule tout mais ne publie pas |

## Reprise : réparer les écartements à tort (optionnel, jamais automatique)

Le passage normal **n'appelle jamais** la reprise : elle ne tourne que si vous la lancez explicitement :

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
| genre BnF explicite (`Genre`, `245 $e`, `655`) ou sujet `606`/`608` poétique | peu importe | **certifiée** (tampon `bnf`, avec trace de la preuve) |
| type = poésie Wikidata | peu importe | **certifiée** (tampon `wd`) |
| Dewey `841`/`841.91` seul ou titre poétique seul | — | **à vérifier** : aucun tampon de certification |
| sujet BnF essai/philosophie/critique | — | **à vérifier**, jamais certifiée sur le mot « poétique » du titre |
| type = prose | hors poésie | **retirée** (double signal) |
| type = prose | titre neutre | conservée (le doute profite à la poésie) |
| genres BnF contradictoires | — | **à vérifier**, aucune certification devinée |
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
  elle est conservée et simplement comptée « à vérifier ».
- **Les genres sont lus dans les notices institutionnelles.** Une mention BnF explicite de genre
  est conservée dans la trace ; un LLM ne sert pas à deviner ou à certifier une œuvre.
- **Vos données sont intouchables** : œuvres possédées et ajoutées manuellement, jamais modifiées.

## Consultation d'Internet : BnF, OpenLibrary et Google Books, œuvre par œuvre

Pour chaque œuvre **encore indécise** après Wikidata, l'outil interroge
trois catalogues en ligne (requêtes espacées, pas de saturation des services) :

- **Catalogue BnF (API SRU)** — si une notice correspond à l'auteur et au titre :
  - sujet `606`/`608` explicitement *poésie/poème* → **certifiée**, avec la notice, les sujets et l'ARK dans `workCertTrace` ;
  - sujet essai, philosophie ou critique → **conservée à vérifier**, même si le titre contient « poétique » ;
  - Dewey `841`/`841.91` ou titre poétique sans sujet explicite → **indice seulement**, jamais une certification ;
  - document **musical** (partition, musique enregistrée), image, carte, vidéo… →
    l'œuvre est **retirée** (preuve matérielle d'un type hors poésie) ;
  - **genre explicite** (`Genre : …` dans la notice HTML, `245 $e` ou `655` dans le SRU) →
    poésie, prose ou théâtre est retenu avec la mention exacte dans la trace ;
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
(BnF, OpenLibrary, Google Books) continuent normalement. Aucune donnée
n'est perdue : la fiche est simplement jugée sur des sources fiables.

## Statuts des auteurs (ce qui fait avancer les passages)

À la fin du traitement d'un auteur, un **statut** est enregistré dans sa fiche :

| Statut | Quand | Effet |
|---|---|---|
| **certifié** | au moins une œuvre de poésie certifiée fiable | validé, ne sera plus retraité |
| **poete** | biographie ou occupation de poète confirmée, mais aucune œuvre certifiée fiable | conservé en attente des œuvres, sans certification d’auteur |
| **à vérifier** | auteur ajouté par un utilisateur, sans preuve en ligne | réservé à la relecture admin, jamais écarté automatiquement |
| **écarté** | identité non poétique claire (journaliste, musicien, homme politique…) ET aucune œuvre de poésie certifiée | exclu lors de la recherche/découverte ; le second agent l’archive avec son analyse, sous les protections utilisateur |
| **inconnu** | aucune information exploitable en ligne | conservé en l'état, ne sera plus retraité |

Règles qui découlent de vos cas : un auteur avec une œuvre certifiée fiable est
**certifié par conséquence**, même sans biographie ; un auteur « poète » dans sa bio
sans œuvre certifiée fiable est **poete** et reste en attente ; un auteur introuvable
sur Internet est **gardé pour l'instant** (inconnu) ; un auteur ajouté par un utilisateur
avec une œuvre non référencée part en **à vérifier** — seul l'admin tranche.

Le paramètre CLI `--limit` compte
parmi les auteurs **sans statut** : les déjà traités (certifiés, inconnus…) sont
sautés. Laissez 10 : chaque passage traite les 10 auteurs suivants jamais
traités, et la base avance toute seule.

## Preuves BnF, VIAF et LoC (lecture locale)

- Les notices BnF lues aux champs MARC `080`, `082`, `606` et `608` exposent leurs codes Dewey et leurs sujets.
  `841.91` et le préfixe large `841` sont reconnus comme **indices** de poésie française, jamais comme certification seule.
  Une œuvre n'obtient le tampon `bnf` que si un genre ou un sujet `606`/`608` est explicitement poétique et sans contradiction essayiste/philosophique ;
  sa trace conserve la raison, la date, la règle, les genres, les sujets, les types, les Dewey et l'ARK disponibles.
  Les exclusions de supports musicaux, sonores ou iconographiques restent prioritaires.
  Pendant **Rechercher**, le catalogue BnF de l'auteur peut être consulté pour ce second contrôle, mais Dewey seul ne certifie ni l'œuvre ni l'auteur.
- Les mentions VIAF `Occupation` et le champ MARC `300` sont lus, y compris les accents décomposés.
  Une occupation explicite `poet`/`poète` certifie **l’auteur** ; une occupation non poétique claire,
  sans mention de poète, permet un écartement rapide. LoC JSON-LD est pris en charge de la même façon.
- Ces preuves d’auteur ne certifient jamais automatiquement chaque œuvre. Les notices brutes déjà
  disponibles (`viafRecord`, `bnfAuthorRecord`, `locRecord` ou les champs `_Evidence` correspondants)
  sont analysées localement, sans nouvel appel réseau. L’enrichissement RDF BnF existant alimente aussi
  `bnfEvidence` sans requête supplémentaire.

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
est affichée dans le journal de l'interface, avec sa source (BnF, Wikidata,
filtre de titre…). La recherche avec `--decouvrir` exclut les fiches **suspectes**
avant intégration ; les œuvres possédées, manuelles, les ajouts admin et utilisateurs
restent protégés. Les invalidations manuelles sont conservées avec leur analyse.

## En cas de problème réseau

Si Wikidata ou Wikipédia sont momentanément injoignables (message « service
indisponible »), le passage **continue quand même** : drapeaux et biographies
seront complétés au prochain passage, rien n'est perdu. Chaque requête est
limitée à 20 secondes, et si le réseau est vraiment coupé l'enrichissement
s'interrompt de lui-même en quelques secondes avec un message clair au lieu de
bloquer. Relancez plus tard : les auteurs déjà traités sont sautés, le passage
reprend là où il s'était arrêté.

### Fiabilisation de la recherche et de l’intégration

L’intégration conserve les biographies, dates, nationalités, portraits et identifiants déjà riches
lorsqu’une candidate contient des valeurs vides. Les marqueurs internes de recherche ne sont pas
copiés dans la base, et plusieurs entrées correspondant au même QID ou au même nom sont fusionnées
sans être comptées comme plusieurs auteurs intégrés.

En mode continu, le chercheur parcourt les années de 1830 à 2000 une seule fois puis s’arrête ; il ne repart pas automatiquement de 1830 et ne rejoue pas les mêmes requêtes Wikidata. Une nouvelle recherche manuelle reste possible.

Les candidates issues de la découverte (`addedBy: certificateur`) ne sont plus intégrées sur une preuve d’auteur VIAF, BnF ou LoC seule : elles attendent une œuvre poétique certifiée par une source fiable ou une validation admin explicite. Cette garde ne change pas les règles VIAF hors découverte ni les ajouts manuels protégés.

Le test de robustesse compile aussi le script-inline du certificateur avec `vm.Script`, afin de détecter toute erreur de syntaxe susceptible d’empêcher l’installation des boutons.

## Second contrôle et invalidations

Le contrôleur relit les certifications avant publication. Les tampons `wd`, `ol` et `gb`
sont acceptés comme sources fiables ; `bnf` exige en plus une trace de sujet poétique explicite.
`fiable` et `admin` restent des protections utilisateur. Les anciennes certifications `bnf` sans trace
sont retirées du statut certifié et conservées à vérifier lors du réexamen.
Un tampon `llm` sans confirmation fiable est retiré, mais l'œuvre est conservée à vérifier.
Le second contrôle peut aussi reclasser un auteur dont la certification ne repose plus sur aucune
preuve fiable. Une preuve d’auteur VIAF, BnF ou LoC est conservée séparément des tampons d’œuvres ;
pour BnF, seule une occupation de poète explicite suffit, pas un Dewey. Elle ne vaut pas certification
de toutes les œuvres. `--sans-controle` existe uniquement pour diagnostiquer l'ancien comportement.

Depuis la fiche d'un auteur, **Invalider cet auteur** demande :

1. **Pourquoi ?** le motif de l'invalidation ;
2. **Quelle erreur a été commise ?** le diagnostic du certificateur ;
3. **Quelle correction** empêchera que l'erreur se reproduise ?

La fiche est archivée dans `removals.json → invalidations`, puis retirée de `base.json`. Le journal
`ecartes` bloque aussi sa réintégration automatique. Une invalidation manuelle n'est pas réintégrée
par `--reprise`. Avant chaque publication, le journal distant le plus récent est fusionné avec la copie
locale : une publication partielle ne peut plus effacer une invalidation manuelle ou son analyse.
Les champs `categorie`, `correction` et `statut` permettent de suivre l'analyse ;
les invalidations sans analyse restent marquées `a-analyser`.

## Tests

```
node outils/certificateur/test.js
node outils/certificateur/test-controleur.js
node outils/certificateur/test-journal.js
node outils/certificateur/test-pipeline.js
node outils/certificateur/test-authorites.js
node outils/certificateur/test-log-channel.js
node outils/certificateur/test-preuves.js
node outils/certificateur/test-periods.js
node outils/certificateur/test-reactivite.js
node outils/certificateur/test-recherche-demoarrage.js
node outils/certificateur/test-revues.js
node outils/certificateur/test-network.js
node outils/certificateur/test-robustesse.js
```

## Performance V132

- Les appels réseau sont sérialisés par domaine, tandis que des domaines différents peuvent avancer
  en parallèle. Les réponses 429/500 augmentent le rythme d’attente et respectent `Retry-After`.
- Les requêtes JSON ou texte identiques encore en cours partagent leur promesse au lieu de doubler
  l’appel externe.
- Les catalogues BnF, OpenLibrary et Google Books dont la réponse réussie confirme l’absence de
  résultat sont réutilisés pendant six heures. Une erreur réseau ou une réponse illisible n’est pas
  transformée en résultat négatif.
- Le test `node outils/certificateur/test-network.js` utilise un serveur local et ne fait aucun appel
  externe.

## Performance V73

- Les œuvres indécises d’un même auteur sont traitées avec `--source-workers` workers ;
  les preuves sont réordonnées selon la liste initiale pour garder des décisions déterministes.
- Les œuvres Wikidata sont récupérées par lots de QID (`--bulk-size`), avec repli individuel
  borné si un lot est indisponible. Après une erreur serveur, le repli est suspendu pour le
  passage afin d’éviter une rafale de requêtes ; le cache des verdicts reste actif.
- La file `attente.json` est écrite par petits intervalles et vidée à la fin du traitement ;
  la déduplication utilise des ensembles partagés au lieu de parcourir toute la file.
- Le quota Google Books est réinitialisé à chaque passage, comme l’indique son journal.

Les gains précis dépendent du réseau et de la base réelle ; les tests V73 vérifient la
concurrence, les lots et la persistance sans faire de requête externe.

## Durées indicatives

L'outil peut être relancé : les œuvres déjà certifiées sont simplement confirmées.
Utilisez `--workers` avec prudence pour ne pas être bridé par l'API Wikidata.

## Diagnostic du bouton **Rechercher**

Le lanceur ne fait pas de `git pull` lui-même : il ouvre l’interface, qui fait `git pull --ff-only`
avant de lancer le traitement, puis télécharge `base.json` avec un délai de
10 secondes pour les en-têtes **et** la lecture du corps. Si GitHub est lent ou injoignable,
**Rechercher** utilise alors `poesie-xxe/data/base.json` en local et affiche le motif du repli.
Le second agent utilise aussi ce repli lorsqu’une copie locale de sortie est demandée. Une publication
`--push` ne bascule jamais silencieusement sur une copie locale : en cas d’échec, les entrées restent
dans la file pour une nouvelle tentative. Sans jeton dans l’interface, la copie est hors dépôt dans
`~/.laniakeon/base-agent.json`. Le journal des invalidations utilise également sa copie locale en cas
d’indisponibilité distante, pour ne pas perdre les blocages de réintégration.
Des messages indiquent la base chargée, le début de la découverte et la récupération groupée
des œuvres.

## Recherche, file d'attente et certification rapide

Le bouton **Rechercher** (ou `--recherche` en CLI) lance deux mécanismes en parallèle :

- une requête Wikidata consolidée pour les auteurs de poésie française actifs au XXe siècle,
  avec récupération parallèle de leurs œuvres ;
- un worker de certification qui consomme immédiatement les candidats, sans attendre la fin de la recherche.

Les candidats sont stockés dans `~/.laniakeon/attente.json` avec les états `attente`,
`certification`, `certifie`, `ecarte` ou `integre`. Avec publication automatique, le second agent
intègre par lots pendant la recherche chaque candidat certifié par une source fiable d’œuvre (`wd`, `ol`, `gb`, `fiable`
ou `admin`, ou `bnf` avec trace de genre ou de sujet poétique) ou par une preuve d’auteur VIAF/LoC ou BnF avec occupation explicite,
puis effectue son second contrôle.
Il préserve les œuvres possédées, manuelles et les certifications `fiable`/`admin`. Les invalidations manuelles bloquent aussi la réintégration depuis la file.
Sans `--push` ni `--out`, le CLI conserve le comportement d’aperçu : la file est remplie sans publication.

La certification rapide utilise les indices déjà récupérés sans relancer les recherches web pour chaque candidat. Une œuvre poétique sourcée suffit à certifier son auteur. Un profil
de poète confirmé par une ancre officielle peut être marqué `poete`, mais reste en attente tant
qu’aucune œuvre n’est prouvée ; il ne certifie pas automatiquement toutes ses œuvres. Chaque
œuvre doit avoir sa propre preuve ; un auteur poète peut donc avoir aussi des œuvres non
poétiques sans être invalidé pour autant.
