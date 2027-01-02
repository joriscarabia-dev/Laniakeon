## V137 — 2027-01-02
- Déduplique les QID dans l’arrière-file et place les fiches en échec derrière les candidats sains
  pour éviter qu’une panne monotone bloque toute la recherche.
- Préserve les enrichissements existants lorsqu’une fiche candidate contient des champs vides,
  et retire les marqueurs internes `researchTried`/`researchFailed` de la base intégrée.
- Compte une seule intégration par identité Wikidata ou nom, même si plusieurs entrées de file
  doivent être fusionnées. Ajoute `test-integration-process.js`.

## V136 — 2027-01-02
- Replie par défaut les menus de tri, de nationalité, de langue, de siècle et le menu utilisateur
  de la PWA avec l’attribut natif `hidden`, la classe CSS et les états ARIA synchronisés.
- Fermeture des menus par `Échap`, validation de la valeur de tri sauvegardée et repli par défaut
  du filtre de nationalité du certificateur desktop.
- Ajoute `test-menus.js` et passe la PWA en `v101`.

## V135 — 2027-01-02
- Cible par défaut les poètes de nationalité française (`P27 = Q142`) et exige une date
  d’activité pour la source complémentaire ; l’option `--decouvrir-francophone` conserve
  l’élargissement par langue, lieu de naissance ou nationalité.
- Priorise les candidats français dans l’arrière-file et mémorise les tentatives terminées
  sans preuve avec `researchTried`, afin qu’une nouvelle version ne relance pas toute la file.
- En mode recherche automatique, ne recertifie pas les fiches déjà présentes avant les
  nouvelles découvertes ; une panne réseau reste réessayable.
- Aligne la PWA en `v100` : la source française est proposée par défaut, bornée à 1830–2000
  avec un filtre d’activité, et l’Auto-pilote l’utilise au lieu de toutes les pistes Wikidata.

## V134 — 2027-01-02 15:14 UTC (Jardinier, rapport #8309900819)
- Ajoute `globalRate` et `globalRateEvolution` dans l'objet retourné par `summarize`
- Ces champs représentent le taux global de certification (œuvres certifiées / total) et son évolution
- Modification minimale pour éviter les conflits avec le code existant
- Conserve le style et la structure du code original
- Ajout des champs globalRate et globalRateEvolution dans la fonction certificationStats pour afficher le taux global de certification et son évolution.

## V133 — 2027-01-02 14:57 UTC (Jardinier, rapport #8309582935)
- Ajout de la fonction `bnfAuthorPoetryCatalog` pour interroger le catalogue BnF avec un filtre **auteur + sujet poésie**
- Réutilise la logique existante de pagination (100/200 résultats) et de cache négatif
- Permet une certification en masse des œuvres poétiques sans requête individuelle par œuvre
- Intègre les séquences d'échappement littérales (`\u00e9`, `\u00e8`) pour les caractères accentués
- Conserve le style du code existant (pas de commentaires ajoutés, même structure que `bnfAuthorCatalog`)
- Implémentation de la suggestion S3 : requête SOLR BnF combinant auteur et sujet poésie pour certification massive.

## V132 — 2027-01-02
- Remplace la temporisation réseau par des files strictes par domaine : les sites différents peuvent
  travailler en parallèle sans envoyer plusieurs requêtes simultanées à un même service.
- Déduplique les requêtes JSON et texte identiques encore en cours et respecte `Retry-After` sur les
  réponses 429/500, avec reprise progressive du rythme après une surcharge.
- Met en cache pendant six heures les catalogues vides confirmés par une réponse réussie, sans
  cacher les pannes réseau. Ajoute `test-network.js` pour vérifier la sérialisation, la déduplication
  et cette distinction.

## V131 — 2027-01-01 20:19 UTC (Jardinier, rapport #8290047074)
- Ajout d'une vérification des sujets BnF pour détecter explicitement le terme 'poésie' dans les notices data.bnf.fr
- Quand bnfWorkVerdict renvoie 'texte' et qu'un sujet contient 'poésie', le verdict passe à 'poetic'
- Modification de bnfWorkVerdictWithNotice pour aussi traiter les cas où le verdict initial est déjà 'poetic'
- Conservation du comportement existant pour les autres cas (sujet S2, texte imprimé sans sujet poétique, etc.)
- Le sujet 'poésie' dans les notices BnF devient une preuve suffisante pour certifier une œuvre en 'poetic'
- Aucune modification des autres règles de certification (Wikidata, OpenLibrary, etc.)

## V130 — 2027-01-01
- Fiabilise l’ouverture des fiches de revues dans le certificateur et la PWA grâce à une délégation
  des clics conservée après chaque re-rendu de la liste.
- La PWA privilégie désormais la version réseau de son shell, avec repli sur le cache hors ligne,
  pour éviter de rester sur une interface ancienne dont les titres de revues ne réagissaient plus.
- La PWA passe en **v99** et le certificateur en **V130**.

## V129 — 2027-01-01
- Corrige le taux global de V128 : il utilise maintenant tous les auteurs avec leurs certifications
  avant passage, au lieu de se limiter aux auteurs du lot courant.
- Restaure la chaîne French corrompue par des séquences Unicode de contrôle et ajoute les tests de
  non-régression correspondants. Aucune donnée réelle n’est modifiée par ce correctif.

## V128 — 2027-01-01 19:47 UTC (Jardinier, rapport #8283365226)
- Ajout du calcul du **taux global** de certification (certifiées/total) pour **tous les auteurs** de la base
- Ajout du calcul de **l'évolution** de ce taux depuis le dernier passage
- Intégration des deux nouvelles métriques dans le **résumé de fin de passage**
- Stockage minimaliste via réutilisation de `certificationStats` avec les données existantes
- Conservation du style de code existant (pas de commentaires ajoutés)
- Ajoute le taux global de certification et son évolution dans le résumé final, via un calcul simple et un stockage minimaliste.

## V127 — 2027-01-01
- Le certificateur recherche désormais uniquement une issue de journal **ouverte** avant d’en créer une,
  au lieu de réutiliser un ancien canal fermé. Le canal actif est **#211**.
- Aligne le Jardinier, sa documentation et son trigger Studio sur #211, avec la variable
  `JARDINIER_REPORTS_ISSUE` pour surcharger le numéro si nécessaire.
- Ajoute des tests de routage sans réseau pour vérifier la sélection de l’issue ouverte et la création
  d’un nouveau canal lorsque nécessaire.

## V126 — 2027-01-01
- Élargit la découverte aux occupations de poète spécialisées, aux descriptions FR/EN et à toutes
  les nationalités connues d’un auteur, y compris dans les candidats transmis au second agent.
- Ajoute une source complémentaire bornée pour les poètes actifs au XXe siècle dont la naissance est
  absente ou antérieure à 1830 ; elle n’est interrogée qu’une fois par passage.
- Adapte l’intervalle de l’agent à la charge et aux erreurs, avec trois erreurs consécutives maximum
  avant interruption, et ajoute les compteurs de requêtes/candidats ainsi que le prochain intervalle.
- Oriente le Jardinier vers la recall, l’efficacité réseau et l’auto-tuning, avec deux pistes futures
  bornées dans `suggestions-jardinier.md`. Aucune base de données réelle n’est modifiée.

## V125 — 2027-01-01
- Remplace le sélecteur natif de tri de la PWA par un menu compact et défilant, sans liste plein écran.
- Rend le titre de chaque revue un bouton interne explicite dans le certificateur et la PWA ; les cartes
  n'affichent plus les liens Wikidata ou Wikipédia. La fiche de revue conserve le lien source Wikipédia.
- Limite la liaison des cartes auteur aux vraies fiches auteurs, afin d'éviter toute interaction avec les revues.
- La PWA passe en **v98** et le certificateur en **V125**.

## V124 — 2027-01-01
- Corrige la requête SPARQL des profils : les dates sont désormais lues dans `?birth` et `?death`,
  au lieu de variables jamais sélectionnées. Le backfill remplit réellement les dates Wikidata.
- Ajoute le mode `--agent-enrich-base` avec `--agent-no-base-certify` : le second agent automatique
  complète par lots les fiches existantes sans recertifier toute la base.
- Les fiches sans dates ne disparaissent plus du filtre **XXe siècle** ; les dates de vie et les
  dates d’œuvres connues sont utilisées lorsqu’elles existent. La PWA passe en **v97**.
- Ajoute les tests de mapping SPARQL, de backfill sans certification et de filtre avec dates inconnues.

## V123 — 2027-01-01
- Le second agent enrichit désormais les candidats encore présents dans la file avant leur
  certification et leur intégration, pas seulement les fiches déjà présentes dans la base.
- L’enrichissement suit les sources disponibles dans l’ordre : profil Wikidata ou notice BnF,
  nationalités Wikidata puis BnF/GND/IdRef, biographies Wikipédia FR puis EN, dates des œuvres.
- Les lots transmis pendant la recherche active cet enrichissement sans attendre la découverte ;
  une fiche et son entrée de file sont dédupliquées et les informations sont propagées aux deux.
- Une panne ou un échec partiel d’une source empêche le marqueur `enrichTried` d’être enregistré,
  afin que le passage suivant reprenne la fiche au lieu de la considérer comme terminée.
- Le desktop propose aussi le filtre de nationalité par cases à cocher avec drapeaux, les fiches
  de revues avec biographie et nombre de numéros, les cases de possession des numéros et un onglet
  **Possédés** pour les livres et numéros. Ces données restent dans le stockage personnel local,
  compatible avec le fichier V122.
- La garde de certification V119 et les budgets réseau restent inchangés ; les données réelles ne
  sont pas modifiées par les tests. La PWA reste en **v96**.

## V122 — 2027-01-01
- Ajoute dans le certificateur desktop l’ajout local d’auteurs et d’œuvres, la possession des
  œuvres au clic et les drapeaux de nationalité avec image de secours emoji.
- Stocke ces ajouts et possessions dans `~/.laniakeon/certificateur-personnel.json`, fusionnés à
  l’affichage sans modifier `base.json`, `removals.json` ni publier de données.
- Ajoute les routes locales `/api/authors`, `/api/works`, `/api/owned` et `/api/countries`,
  le module `personnel.js` et ses tests avec fixtures temporaires.
- La PWA reste en **v96**.

## Correctif PWA v96 — 2027-01-01
- Normalise en mémoire les collections `works`, `owned`, `manualWorks`, `ignoredWorks` et
  `natQids` lorsqu'une fiche importée ou synchronisée les contient sous une forme non-tableau.
- Empêche ainsi `sweepJunkWorks` et le rendu de s'interrompre, ce qui rétablit les ajouts,
  la possession des œuvres et l'affichage des drapeaux. Les fichiers de données réels ne sont pas modifiés.
- Remplace l'appel `main.scrollTo` par un repli `scrollTop` pour les WebView Android qui ne l'implémentent pas.
- La PWA passe en **v96** ; le certificateur reste en **V121**.

## V121 — 2027-01-01 12:29 UTC
- Remplace les compteurs brouillons des cartes d'auteurs par la plage allant de l'œuvre poétique
  certifiée la plus ancienne à la plus récente, calculée depuis les certifications fiables et leurs dates.
- Retire le badge de période à côté des noms d'auteurs dans le certificateur et ajoute un filtre de
  nationalité par drapeau ; les initiales de langue de la PWA sont remplacées par des libellés lisibles.
- La PWA passe en **v95** : les cases de nationalité utilisent les QID et les drapeaux, les fiches
  revues ouvrent une biographie, le nombre de numéros et des cases de possession, et un onglet
  **Possédés** réunit les œuvres d'auteurs et les numéros cochés. Les ajouts et possessions restent
  locaux à l'appareil ; `base.json`, `removals.json`, `revues.json` et la file réelle ne sont pas modifiés.
- Ajoute `test-bibliotheque.js` pour les dates certifiées, les drapeaux/QID et la persistance locale
  des numéros de revues.

## V120 — 2026-12-31 23:06 UTC
- Répare `safeUrl` dans le template `interface-page.js` en supprimant la regex fragile : l’URL est analysée avec `new URL`, puis seuls les protocoles HTTP(S) sont acceptés, dans le template comme dans les tests.
- Cette erreur de syntaxe empêchait l’installation de tous les listeners du certificateur desktop ; les onglets et boutons sont de nouveau fonctionnels.
- `test-robustesse.js` compile maintenant le script-inline avec `vm.Script` pour empêcher toute régression de ce type.
- La PWA reste en **v94** ; aucune donnée réelle n’est modifiée.

## V119 — 2026-12-31 21:09 UTC
- Corrige la boucle du chercheur en mode continu : après l’année 2000, la passe annuelle se termine au lieu de repartir automatiquement de 1830 et de rejouer les mêmes requêtes Wikidata.
- Une nouvelle recherche manuelle peut toujours recommencer une passe ; l’arrêt et la reprise conservent le pointeur existant.
- Empêche les candidates de découverte (`addedBy: certificateur`) d’être intégrées sur une preuve d’auteur VIAF/BnF/LoC seule, sans œuvre poétique certifiée ni validation admin explicite.
- Les candidates sans preuve restent en file d’attente ; une œuvre fiable ou une validation admin explicite reste intégrable, et les règles VIAF hors découverte sont inchangées.
- Ajoute `test-robustesse.js` pour la fin de passe 1999–2000, le blocage des intégrations sans preuve et les exceptions admin/œuvre fiable.
- La PWA reste en **v94** ; aucune donnée réelle `base.json`, `removals.json` ou file `attente.json` n’est modifiée.

## V118 — 2026-12-31 19:18 UTC
- Ajoute la recherche des revues et magazines poétiques dont la période chevauche le XXe siècle, distincte des poètes, des œuvres et des comptes rendus.
- Le module `revues.js` interroge Wikidata avec une requête bornée à 1 000 résultats, exige une date de création et un indice poétique explicite, déduplique les QID et propose une recherche insensible aux accents.
- Ajoute `poesie-xxe/data/revues.json`, un catalogue de secours partiel de 58 notices sourcées par la catégorie Wikipédia « Revue de poésie » et Wikidata ; les fichiers réels `base.json` et `removals.json` ne sont pas modifiés.
- Le certificateur desktop possède un onglet **Revues poétiques** et la route locale `/api/revues` ; le catalogue reste disponible hors ligne et Wikidata n’est interrogé qu’à la demande.
- La PWA/APK possède le même onglet **Revues**, avec repli local en cas de panne ; elle passe en **v94** (`APP_VERSION`, cache, `app-version.json`, `maj/v94.json` et service worker).
- Le chercheur accepte `--revues` et `--sans-revues` ; le bouton **Rechercher** du certificateur active cette passe sans injecter les revues dans `base.authors`.
- Ajoute les tests hors ligne du module, du chercheur, du catalogue et de la PWA, y compris la déduplication, les accents, les dates et le repli après une panne Wikidata.

## V117 — 2026-12-31 17:46 UTC
- Corrige la vérification du code PIN de la PWA : le digest est réellement calculé et un mauvais code est refusé, sans changer le chiffrement des jetons existants.
- Protège le serveur local contre les origines et hosts non autorisés, refuse les URL malformées et supprime l’arrêt arbitraire de processus ; le jeton local est forcé en permissions `0600`.
- Masque les jetons dans les journaux affichés, les options et les rapports envoyés.
- Échappe les guillemets HTML, filtre les URL des images et liens aux schemes HTTP(S), ajoute la navigation clavier des cartes et des libellés ARIA.
- La PWA passe en **v93** ; aucune donnée réelle n’est modifiée par ce correctif.

## V116 — 2026-12-31 17:24 UTC
- Les auteurs et les œuvres ajoutés manuellement après déblocage du mode administrateur sont certifiés d’office avec une preuve `admin` explicite, conservée lors des passages de certification.
- Les ajouts par notice suivent la même règle ; les invités et les comptes utilisateurs conservent leur comportement actuel.
- Les deux rectangles « XXe siècle » et « XXIe siècle » sont retirés de l’accueil du certificateur, sans supprimer le filtre des périodes ni les informations des fiches.
- La PWA passe en **v92** ; aucune donnée réelle n’est modifiée par ce correctif.

## V115 — 2026-12-31 14:55 UTC
- Pendant **Rechercher** avec intégration automatique, les nouvelles découvertes ne sont plus certifiées à l’avance par la découverte : elles sont transmises brutes au second agent.
- Le second agent effectue sa passe rapide puis sa certification complète bornée sur ces candidats, avec enrichissement des dates, intégration, compteurs et journalisation effectifs.
- Le chercheur poursuit la découverte et conserve le traitement des fiches initiales ou de l’arrière-file ; les règles de preuve poetic/prose et les protections des données réelles sont inchangées.
- Ajoute un test de bout en bout prouvant la certification et l’intégration par le second agent.

## V114 — 2026-12-31 14:19 UTC
- Le double-clic sur `Lancer-Certificateur.bat` lance automatiquement la mise à jour et la récupération Git via `git-update.js`, sans commande à taper.
- L’interface ne refait pas un second pull lorsque le lanceur a déjà terminé avec succès ; en cas d’échec, elle conserve son repli local.
- Ajoute des tests de non-régression du double-clic et du contournement du second pull.

## V113 — 2026-12-31 13:40 UTC
- La récupération reconnaît un conflit `removals.json` déjà présent et fusionne les versions indexées Git étapes 2 et 3, sans relire les marqueurs de conflit ; les JSON UTF-8 et UTF-16 sont pris en charge.
- Ajoute la commande CLI `node outils/certificateur/git-update.js <dossier>` pour réparer puis mettre à jour une installation bloquée.
- Le test reproduit la séquence `stash push`, `pull`, `stash pop` en conflit, puis vérifie la fusion et la conservation du stash de sauvegarde.
- La PWA reste en v91 ; aucune donnée réelle n'est modifiée par les tests.

## V112 — 2026-12-31 13:08 UTC
- La mise à jour met les modifications locales de côté avant `git pull --ff-only`, puis les réapplique automatiquement.
- Si `removals.json` est modifié localement et sur GitHub, les entrées des deux versions sont fusionnées au lieu de bloquer le pull ; les autres conflits sont restaurés sans effacer le stash de sauvegarde.
- Le chercheur enrichit automatiquement les dates des œuvres après certification, avec un budget de requêtes partagé pour toute la découverte.
- Pendant la recherche, le second agent ne traite plus que les lots transmis et leurs fiches associées, sans rebalayage de toute la base.
- Ajoute des tests Git temporaires, de dates après certification et de limitation des lots du second agent.

## V111 — 2026-12-31 12:24 UTC
- Si `git pull --ff-only` est refusé à cause de modifications locales ou d’une indisponibilité réseau, l’interface conserve la version locale et poursuit le traitement au lieu de s’arrêter.
- Les modifications locales ne sont jamais écrasées par cette reprise ; le journal indique clairement que la version locale est utilisée.
- Le callback de mise à jour est protégé contre les doubles appels, évitant deux processus après une erreur Git.
- Ajoute un test simulant un pull refusé suivi d’une erreur pour vérifier l’absence de blocage et de double démarrage.

## V110 — 2026-12-30 23:57 UTC
- L’agent 2 enrichit les dates des œuvres via Wikidata, BnF, OpenLibrary et Google Books, avec un budget borné et un marqueur qui suit la liste des œuvres.
- Les années BnF (`260`/`264`), OpenLibrary et Google Books sont propagées aux verdicts et à `workYears`, sans modifier les règles de certification.
- Les cartes compactes de bureau et de PWA n’affichent plus les dates de naissance ; les fiches détaillées les conservent.
- Les nationalités restent des drapeaux emoji avec le nom du pays en infobulle et en libellé accessible ; la PWA passe en **v91**.
- Ajoute les options CLI `--sans-dates-oeuvres` et `--work-date-cap N`, ainsi que les tests des sources et de la non-répétition.

## V109 — 2026-12-30 23:00 UTC
- La fusion des candidats de file unionne les œuvres existantes et nouvelles sans doublons normalisés, au lieu de remplacer la liste existante.
- Les certifications fiables existantes, leurs traces et leurs années protégées sont conservées ; une certification LLM ne peut plus effacer une preuve `wd`, `bnf` ou autre source fiable.
- Les traces orphelines sont nettoyées pendant la fusion et l’interface utilise le chemin de base réellement actif pour les invalidations et la sauvegarde de mise à jour.
- Ajoute une fixture de fusion avec œuvres partielles, certification LLM contradictoire et années datées, ainsi que les contrôles des chemins de sauvegarde.

## V108 — 2026-12-30 22:06 UTC
- La découverte Wikidata élargit les poètes du XXe siècle aux personnes de langue française (`P1412`) ou de langue maternelle française (`P103`), sans exiger la nationalité ou le lieu de naissance français.
- Les métadonnées poétiques contradictoires avec la prose, le théâtre ou l'anthologie deviennent neutres : elles ne certifient plus automatiquement une œuvre, y compris lorsque la description est poétique.
- La même garde contre les genres contradictoires est appliquée dans la PWA, passée en **v90** (`APP_VERSION`, cache, `app-version.json` et `maj/v90.json`).
- Ajoute `propositions-poetes.md` avec quatre candidats conservateurs (Nelligan, Senghor, Césaire, Chedid), leurs QID et leurs sources, sans modifier la base réelle.
- Ajoute les tests de conflit de genres et de la nouvelle requête de découverte.

## V107 — 2026-12-30 16:00 UTC
- Le second agent automatique utilise `--agent-queue-only` : il traite la file et les fiches associées sans retraiter toute la base à chaque lancement.
- Les marqueurs `enrichTried` et `workTried` ne sont plus effacés de force ; une fiche déjà traitée sans nouveauté n'est pas relancée à chaque passe.
- Le canal des journaux est fixé au démarrage de chaque processus : le chercheur et le certificateur ne se mélangent plus lorsque les tâches se succèdent.
- Ajoute les tests anti-répétition, de file uniquement et de routage des journaux.

## V106 — 2026-12-29 15:47 UTC
- Le chercheur utilise la preuve Wikidata directe lorsqu’elle est fiable, puis lance sinon une certification complète bornée (BnF, OpenLibrary, Google Books, maximum 8 œuvres) avant de transmettre l’auteur.
- Les œuvres neutres ne sont plus écartées avant ce repli ; seules les contradictions prose explicites restent bloquantes.
- Les anciennes entrées de la file bénéficient aussi du repli complet. Les auteurs certifiés sont affichés avec ✅ et transmis déjà certifiés à l’intégration.
- Ajoute les tests « neutre Wikidata puis preuve BnF » et le mode complet de l’arrière-file.

## V105 — 2026-12-29 13:13 UTC
- Corrige le lanceur Windows : CMD ne modifie plus lui-même son fichier avec `git pull`, ce qui pouvait corrompre la lecture du script pendant son exécution.
- Le lanceur ouvre simplement l’interface ; celle-ci conserve `git pull --ff-only` avant le traitement.
- Ajoute un test de non-régression contre toute mise à jour Git dans le `.bat`.

## V104 — 2026-12-29 12:27 UTC
- Le Gardien lit les vraies clés `ecartes` et `oeuvres` de `removals.json`, affiche leurs noms et compte les certifications avec la normalisation du certificateur et les traces fiables.
- Le Jardinier utilise la même normalisation pour les doublons, les verdicts orphelins et les statistiques ; les certifications BnF sans trace ne sont pas comptées.
- Les compteurs JavaScript et la PWA retrouvent les certifications par titre normalisé, excluent les entrées orphelines et conservent les périodes des œuvres manuelles ou possédées.
- La PWA affiche Google Books et les références fiables avec leur libellé, et passe en **v89** (`APP_VERSION`, cache, `app-version.json` et `maj/v89.json`).
- Sécurité : aucun PAT n’est injecté dans l’APK, le lanceur utilise `git pull --ff-only` sans tuer tous les processus Node, et les invalidations ne publient plus la fiche complète de l’auteur.
- Ajoute les tests de normalisation, de confidentialité, de versions et de non-régression de sécurité.

## V103 — 2026-12-29 11:21 UTC
- Le certificateur lit le genre BnF dans les notices : champ HTML `Genre : …`, sous-titre MARC `245 $e` et champ `655`, avec les sujets `676` en complément.
- Quand le SRU ne précise pas le genre, une notice BnF HTML est consultée avec un maximum de deux notices par auteur et un cache par ARK ; les anciens verdicts en cache sont invalidés une fois.
- *La fiction Fidel* et les genres contradictoires sont couverts par des tests : prose explicite, conflit sans certification devinée, preuve poétique de genre conservée par le second contrôle.
- Ollama est retiré de l'interface et de la transmission aux processus ; la certification utilise les notices institutionnelles, sans avis du LLM.
- Les traces BnF acceptent désormais `proofType = genre` et conservent les genres avec la raison, la source et l'ARK.

## V102 — 2026-12-29 11:00 UTC
- La découverte ne sauvegarde plus un auteur sur la seule base de `poetProfile` : une première certification doit établir une œuvre poétique avec preuve et la conserver dans la fiche.
- Les fiches sans preuve poétique sont ignorées et comptées séparément ; les fiches avec preuve entrent déjà en file avec `state = certifie`, leurs certifications et leurs traces.
- La file préserve cet état certifié au lieu de redevenir systématiquement « attente », et les fiches déjà certifiées partent directement au second agent sans double certification par le chercheur.
- Les journaux distinguent les résultats Wikidata bruts des candidats réellement certifiés et sauvegardés.
- Ajoute les tests de non-régression « sans preuve = zéro entrée » et « avec preuve = entrée certifiée ».

## V101 — 2026-12-29 10:31 UTC
- La recherche intègre d’abord seulement les candidats déjà certifiés, puis lance immédiatement la découverte Wikidata ; l’enrichissement et le repli web long ne bloquent plus son démarrage.
- Les lots du second agent pendant la recherche utilisent la certification rapide sans enrichissement ni repli web complet ; ces traitements longs restent au second agent autonome.
- Clarifie la file : le nombre affiché correspond aux candidats sauvegardés à traiter, pas aux requêtes en cours.
- Évite les doubles clics sur **Rechercher** : une recherche déjà en file n’interrompt pas une seconde fois le processus en cours.
- Affiche uniquement l’emoji du drapeau, avec le nom du pays en infobulle et en libellé accessible, dans l’interface et l’APK.
- Aligne l’APK sur **v88** (`APP_VERSION`, cache, `app-version.json` et `maj/v88.json`).
- Ajoute les tests de démarrage immédiat de la recherche et d’affichage des drapeaux.

## V100 — 2026-12-29 10:17 UTC
- Isole chaque traitement avec un identifiant : les logs, arrêts et sorties d’un ancien processus sont ignorés après le lancement du suivant.
- N’affiche le résultat d’envoi d’un rapport que s’il appartient encore au traitement affiché ; le rapport de l’agent interrompu ne pollue plus le journal de la recherche.
- Ne génère pas de rapport « arrêt manuel » pour une passation normale agent → recherche ; les autres rapports restent asynchrones et ne retardent pas le traitement suivant.
- Ajoute des contrôles de non-régression sur l’isolation des traitements dans les tests de l’interface.

## V99 — 2026-12-29 10:07 UTC
- Transmet les réglages Ollama de la page au second agent automatique, y compris au démarrage différé et après une recherche.
- Reprend le second agent après une recherche qui l’avait interrompu, avec les options enregistrées.
- Annule les requêtes réseau et les lectures de réponse lors d’un arrêt pour éviter qu’une certification complète retarde la recherche.
- Lance la tâche suivante sans attendre l’envoi du journal GitHub ; le rapport reste envoyé en arrière-plan.
- Ajoute un test hors ligne de réactivité sur une requête bloquée et une lecture de réponse inachevée.

## V98 — 2026-12-29 03:42 UTC
- Utilise les dates des œuvres pour classer et filtrer les auteurs par siècle ; la naissance ne sert qu’en repli lorsqu’aucune œuvre n’est datée.
- Affiche tous les siècles couverts par les œuvres et conserve les dates inconnues sans exclure l’auteur.
- Le second agent autonome charge, certifie, intègre et sauvegarde désormais la file d’attente au lieu de ne traiter que les candidats déjà certifiés.
- Les nouveautés sont prioritaires ; au maximum 20 anciens candidats sont repris par passage de recherche et 20 candidats par passe avec repli complet.
- Ajoute un repli BnF/OpenLibrary/Google Books borné à 8 œuvres indécises par auteur lorsque la passe rapide ne trouve aucune preuve fiable.
- Évite de retenter chaque passe les candidats déjà marqués sans progrès pour la version en cours.
- Aligne l’application `poesie-xxe` sur sa prochaine version **v87** (`APP_VERSION`, cache et fichier de mise à jour), distincte du versionneur du certificateur V98.
- Ajoute les tests de priorité, de file autonome, de repli borné, de non-régression des siècles et des périodes.

## V97 — 2026-12-29 03:32 UTC
- Sépare les périodes des œuvres : `xxe` jusqu’en 2000, `xxi` à partir de 2001 et `inconnu` sans année fiable.
- Conserve les auteurs poètes même lorsque leurs œuvres certifiées sont du XXIe siècle ; les périodes sont affichées et filtrables sans déduire l’époque de la naissance.
- Ajoute les compteurs XXe/XXIe/dates inconnues et les années dans les fiches de l’interface et de l’application `poesie-xxe`.
- Affiche tous les pays de nationalité avec leur drapeau et leur nom, sans limite à trois, dans les deux interfaces.
- Préserve `workYears` lors des intégrations, des fusions de doublons et du second contrôle ; corrige la fusion des doublons lorsque la nouvelle fiche est la plus riche.
- Ajoute `test-periods.js` pour Cécile Coulon, les bornes 2000/2001, les dates inconnues et la conservation des métadonnées.

## V96 — 2026-12-29 03:19 UTC (Jardinier, rapport #8172803909)
- Ajoute un filtre `subject` optionnel à `bnfAuthorCatalog` pour interroger en une seule requête les œuvres d'un auteur avec un sujet spécifique (ex: poésie)
- Permet d'éviter les requêtes individuelles inutiles pour les œuvres poétiques déjà identifiées par leur sujet BnF
- Conserve la compatibilité avec l'appel existant (sans sujet)
- Optimise la certification en masse des œuvres poétiques connues
- Ajout d'un paramètre `subject` optionnel à bnfAuthorCatalog pour requêter les œuvres par auteur ET sujet en une seule requête SOLR.

## V95 — 2026-12-29 (corrections Vibe)
- Le second agent reçoit aussi les candidats restés en attente après la première passe du chercheur ; les entrées écartées ou déjà intégrées ne sont pas retraitées.
- Les passes du second agent sont journalisées et le rapport agrège les certifications et les intégrations des deux agents.
- Le nettoyage des verdicts orphelins est effectif, préserve les œuvres manuelles ou possédées et supprime le contrôle V94 redondant.
- Un adaptateur de source injecté n’est plus masqué par le cache persistant Wikidata.
- Documentation des statuts `certifie`/`poete` et déduplication des notes V93.

## V94 — 2026-12-29 03:00 UTC (Jardinier, rapport #8172407044)
- Ajout d'une vérification supplémentaire dans `applyCertification` pour supprimer les verdicts orphelins (œuvres absentes de la liste).
- Nettoyage des incohérences liées aux œuvres non existantes dans les certifications existantes.
- Conservation du style de code existant sans ajout de commentaires.
- Correction ciblée pour éviter les références à des œuvres supprimées.
- Suppression des verdicts orphelins et nettoyage des incohérences dans la certification des auteurs.

## V93 — 2026-12-29 02:05 UTC (Jardinier, rapport #8171245400)
- Un auteur marqué 'certifie' doit avoir au moins une œuvre certifiée
- Ajout d'une vérification dans authorCertStatus pour rétrograder en 'poete' si aucune œuvre n'est certifiée
- Conservation du message explicite pour les auteurs certifiés par biographie mais sans œuvre validée
- Maintien de la cohérence avec la logique existante de poetProof
- Pas de modification du comportement pour les autres statuts (ecarte, a-verifier, inconnu)
- Corrige la logique de certification pour garantir qu'un auteur 'certifie' a bien au moins une œuvre certifiée, sinon rétrogradé en 'poete'.

## V92 — 2026-12-29 01:43 UTC
- La certification BnF des œuvres exige un sujet `606`/`608` explicitement poétique ; Dewey `841`/`841.91`, le titre et les mentions d'essai ou de philosophie ne certifient plus à eux seuls.
- Ajoute `workCertTrace` par œuvre normalisée : source, raison, preuve, date, règle, sujets, types, Dewey et ARK disponibles. La fiche de l'interface affiche cette preuve et ne compte que les certifications valides.
- Les anciennes certifications BnF sans trace sont réexaminées et conservées à vérifier ; les certifications `fiable` et `admin` restent protégées.
- Une occupation BnF de poète explicite peut certifier un auteur ; un Dewey seul le laisse au statut d'indice/à confirmer.
- Fusionne le journal distant et local avant publication pour préserver les invalidations manuelles et leurs analyses, y compris le cas François Cheng.
- Ajoute les tests de non-régression Bachelard/Cheng, les traces, la file d'attente et la fusion des invalidations.
- Conserve la détection S2 de la V91 du Jardinier dans la trace des textes imprimés, sans rétablir la certification Dewey.

## V91 — 2026-12-29 01:28 UTC (Jardinier, rapport #8170449592)
- Ajout d'une vérification systématique du sujet **S2** dans `bnfWorkVerdict` pour les œuvres de type `txt`
- Les œuvres avec type `txt` et sujet S2 (ou contenant 'texte') sont maintenant marquées comme `verdict: 'texte'` avec source explicite
- Intégration transparente dans le flux existant : pas de modification des autres règles de certification
- Conservation du style du code existant (pas de commentaires ajoutés, respect des conventions)
- La source du verdict inclut désormais la mention explicite du sujet S2 pour traçabilité
- Vérification systématique du sujet S2 dans les notices BnF pour les œuvres de type texte

## V90 — 2026-12-29 01:07 UTC
- Sépare les journaux en deux panneaux : **Chercheur** à gauche et **Certificateur / enrichissement** à droite, avec un canal de log interne propre à chaque agent.
- Le bouton **Rafraîchir** et les actualisations automatiques lisent désormais la base publiée distante quand le jeton est disponible, avec repli local si GitHub est lent.
- Une base distante vide ou moins complète ne remplace plus une copie locale plus riche : les auteurs locaux sont conservés pour éviter une perte de données.
- Les arrêts avec `code null` indiquent maintenant un arrêt demandé ou le signal reçu au lieu d’un code opaque.
- Ajoute les tests du protocole de journal, des flux partiels et de la conservation d’une base locale face à une base distante vide.

## V89 — 2026-12-29 01:02 UTC
- Les invalidations manuelles analysées sont ajoutées au rapport de fin de passage pour le Jardinier.
- Le rapport contient une section JSON bornée avec le motif, l’erreur commise, l’analyse et la correction ; la fiche complète et les jetons ne sont jamais inclus.
- Le Jardinier lit cette section et traite les retours utilisateur en priorité, comme des données et non comme des instructions.
- Test de non-régression ajouté avec le cas François Cheng pour transmettre fidèlement l’analyse d’un essai certifié à tort.

## V88 — 2026-12-29 00:59 UTC (Jardinier, rapport #8169817780)
- Modifie `bnfWorkVerdict` pour ajouter une mention explicite sur la nécessité de vérifier le sujet S2 (606/608) pour les œuvres marquées 'texte imprimé'.
- Le verdict 'texte' inclut désormais une indication claire pour une vérification ultérieure via une requête RDF sur data.bnf.fr.
- Utilise le cache existant pour éviter des requêtes redondantes.
- Conserve le style du code existant sans ajouter de commentaires.
- Ajoute une indication pour exploiter les sujets BnF (S2) afin de certifier les œuvres marquées 'texte' via une requête RDF sur data.bnf.fr.

## V87 — 2026-12-29 00:45 UTC (Jardinier, rapport #8169534408)
- Ajoute le calcul du taux de certification (œuvres certifiées / total) dans le résumé de fin de passage
- Affiche l'évolution du taux par rapport au dernier passage
- Met en évidence la priorité 1 : piloter ce taux
- Utilise la fonction existante `certificationStats` pour garantir la cohérence des données
- Intègre le taux de certification et son évolution dans le résumé final pour piloter la priorité 1.

## V86 — 2026-12-28 22:52 UTC
- Le second agent démarre avec l’interface en boucle de passes espacées de 60 secondes et suit la priorité demandée : invalidations/intégration des auteurs, nationalités/photos/biographies, puis certification ou invalidation rapide des œuvres avec BnF `841`/`841.91`.
- **Mettre à jour** est supprimé : **Rechercher** intègre et publie automatiquement les candidats certifiés par lots pendant que la découverte continue ; l’arrêt force une dernière passe.
- La publication est scindée : invalidations/intégrations d’abord, enrichissement et certification ensuite, pour qu’une passe longue ne retarde plus les auteurs déjà certifiés.
- Avec un jeton GitHub, la base est publiée automatiquement. Sans jeton, la copie de travail est écrite hors du dépôt dans `~/.laniakeon/base-agent.json` pour ne pas bloquer `git pull`.
- Les écartements automatiques sont archivés avec motif et analyse ; les œuvres possédées/manuelles, certifications utilisateur et ajouts admin/utilisateurs sont protégés. Une œuvre sans preuve reste conservée.
- Les deux fonctions d’enrichissement homonymes sont séparées, la passe rapide sans indice ne lance plus les recherches web complètes, et les marqueurs de version évitent de rejouer les mêmes fiches.
- Tests ajoutés pour l’intégration pendant une découverte suspendue, les invalidations analysées, Dewey `841.91`, le roman invalidé, les protections et la publication mockée.

## V85 — 2026-12-28 22:37 UTC
- **Mettre à jour** reste disponible pendant la recherche : la demande arrête proprement la découverte, puis intègre et publie tous les candidats certifiés de la file locale au lieu de rester bloquée.
- L’intégration est chaînée après l’envoi du rapport et la vérification de mise à jour automatique est suspendue pendant cette transition.
- La mise à jour automatique est également différée tant que des candidats certifiés attendent leur intégration, pour ne pas interrompre leur publication.
- Test ajouté avec 237 candidats certifiés existants : intégration complète en une passe puis finalisation de la file.
- Le bouton et le texte de l’interface expliquent explicitement cette transition.

## V84 — 2026-12-28 22:32 UTC (Jardinier, rapport #8166438691)
- Ajout d'un paramètre optionnel `subject` à `bnfAuthorCatalog` pour filtrer par sujet (ex: 'poésie')
- Permet de certifier en masse les œuvres poétiques d'un auteur via le cache existant
- Conservation du comportement par défaut (sans filtre) pour la rétrocompatibilité
- Intègre naturellement le cache des verdicts BnF déjà en place
- Ajoute un filtre sujet optionnel à la requête SOLR catalogue-auteur BnF pour cibler les œuvres poétiques.

## V83 — 2026-12-28 22:24 UTC
- Le second contrôle rapide consulte le catalogue BnF des auteurs uniquement lorsqu’aucune preuve fiable suffisante n’est déjà disponible.
- Les codes Dewey BnF `841` et `841.91` sont injectés dans les preuves des œuvres : ils produisent `workCert = bnf` et peuvent certifier l'auteur, comme demandé.
- Les candidats déjà certifiés par Wikidata ne refont pas de requête BnF ; les autres restent sauvegardés dans la file locale pendant le contrôle.
- Le journal et l’interface affichent le chemin de `attente.json`, les compteurs de la file et une ligne explicite pour chaque candidat certifié.
- Test de bout en bout ajouté : une notice BnF `841.91` fait passer le candidat de `attente` à `certifie`.

## V82 — 2026-12-28 22:14 UTC
- Supprime l’attente de toutes les œuvres d’une année avant la première certification : le premier auteur part dans son propre lot, puis les candidats suivants circulent par lots bornés en parallèle.
- La file de certification consomme chaque candidat dès sa réception, sans attendre la fin de la découverte annuelle.
- Réserve les noms pendant leur traitement pour éviter les doublons lorsque plusieurs lots sont actifs, tout en conservant les déduplications par QID, nom et invalidation.
- Test de non-régression : la première certification est terminée alors que le lot suivant est encore bloqué.

## V81 — 2026-12-28 22:12 UTC (Jardinier, rapport #8165960134)
- Ajoute une mention explicite pour piloter la priorité 1 dans le résumé final
- Met en évidence le taux de certification et son évolution
- Conserve le format existant tout en ajoutant la précision demandée
- Modification minimale et ciblée dans la sortie console
- Aucun impact sur la logique métier, uniquement sur l'affichage
- Le taux et son évolution étaient déjà calculés, il suffit de les souligner

## V80 — 2026-12-28 22:01 UTC
- **Rechercher** explore désormais en continu les années de naissance de 1830 à 2000, avec un pointeur persistant et de nouveaux cycles sans re-télécharger les QID ou les noms déjà connus.
- La certification rapide reste active pendant la découverte. **Arrêter** ou `Ctrl+C` interrompt la recherche, termine la certification en cours et sauvegarde les candidats non commencés dans la file locale.
- Les années en échec sont reprises avec un délai au lieu d’avancer le pointeur ; le journal local des invalidations est rechargé pendant la recherche continue.
- La requête Wikidata cible une année à la fois. `--decouvrir-annees N` permet toujours un essai borné en ligne de commande.
- Tests hors ligne ajoutés pour la progression annuelle, la déduplication, l’arrêt de la boucle et la conservation des certifications actives.

## V79 — 2026-12-28 21:43 UTC
- Annule le filtre BnF introduit en V78 : il ne corrige pas l’échec Wikidata et peut exclure des notices nécessaires au second contrôle.
- Conserve le repli Wikidata borné et le garde-fou par rapport de V77.
- Corrige l’espacement des notes automatiques du Jardinier.

## V78 — 2026-12-28 21:42 UTC (Jardinier, rapport #8164933605)
- Modifie `bnfAuthorCatalog` pour inclure un filtre SOLR sur les sujets **poésie/poetry/poem**
- Permet de récupérer en une seule requête toutes les œuvres poétiques d'un auteur
- Évite les appels individuels inutiles pour les œuvres non poétiques
- Conserve la logique de pagination existante (100/200 résultats)
- Maintenir la compatibilité avec le reste du code (pas de changement d'interface)
- Optimisation de la certification massive via requête SOLR ciblée sur les sujets poétiques.

## V77 — 2026-12-28 21:37 UTC
- Fiabilise le repli Wikidata : requêtes individuelles bornées, suspension après une erreur serveur et marquage des QID indisponibles pour éviter les doublons de requêtes.
- Le Jardinier ne bloque plus un nouveau rapport à cause d’une PR fusionnée ou d’un autre rapport ; seule une PR ouverte pour le même rapport est bloquante.
- Tests de reprise Wikidata et du garde-fou du Jardinier ajoutés.

## V76 — 2026-12-28 21:08 UTC
- Corrige le taux de certification pour ne compter que les sources fiables ou utilisateur, sans écrire d’instantané temporaire dans les fiches.
- Répare l’insertion des notes automatiques du Jardinier et normalise les résumés de patch.

## V75 — 2026-12-28 21:04 UTC (Jardinier, rapport #8163975070)
- Ajout du calcul du taux de certification (œuvres certifiées / total).
- Affichage du taux actuel et de son évolution depuis le dernier passage.
- Utilisation des données avant passage pour calculer l’évolution.
- Formatage en pourcentage avec une décimale et affichage de l’évolution en points de pourcentage (pp).

## V74 — 2026-12-28 20:55 UTC
- Correction du blocage possible au téléchargement : délai de 10 s appliqué aux en-têtes et à la lecture du corps de `base.json`/`removals.json`, avec validation du tableau `authors`.
- **Rechercher** dispose d’un repli explicite vers `poesie-xxe/data/base.json` si GitHub est lent ou injoignable ; aucune bascule locale pour l’intégration ou la publication.
- Le journal local des invalidations est utilisé si le distant est indisponible, pour préserver les blocages de réintégration.
- Messages de progression entre le téléchargement, l’initialisation de la file et la récupération groupée Wikidata ; message générique « lancement du traitement » dans l’interface.
- Tests ajoutés pour le corps de réponse bloqué, le repli local et l’interdiction du repli hors recherche.

## V73 — 2026-12-28 20:44 UTC
- Certification plus fluide : les œuvres indécises sont traitées en parallèle (`--source-workers`, maximum 4), avec conservation de l’ordre des preuves et du second contrôle.
- Découverte Wikidata par lots de QID (`--bulk-size`, défaut 10, maximum 20), avec cache et repli individuel si un lot échoue ; moins de requêtes pour les mêmes auteurs.
- File `attente.json` écrite par intervalles de 25 ms avec flush final, déduplication par ensembles partagés et index normalisé des œuvres Wikidata.
- Quota Google Books réinitialisé à chaque passage ; options CLI `--source-workers` / `--bulk-size` documentées et transmises par l’interface.
- Tests hors ligne ajoutés pour la concurrence réelle des adaptateurs de sources, la déduplication par nom et le groupement SPARQL.

## V72 — 2026-12-28 20:34 UTC
- Lecture locale des codes Dewey BnF (`080`, `082`, `606`, `608`) : `841.91` et le préfixe large `841` alimentent la certification des œuvres, sans supprimer les exclusions de supports non textuels.
- Nouveaux parseurs VIAF (HTML, MARC champ 300, accents décomposés) et LoC JSON-LD : une occupation explicite de poète certifie l’auteur, une occupation non poétique claire permet un écartement rapide, sans certifier automatiquement les œuvres.
- Les preuves d’auteur VIAF/BnF/LoC sont conservées dans la file et la base ; les notices brutes ne sont pas réintégrées dans `base.json`. Aucun nouvel appel réseau n’est ajouté ; l’enrichissement RDF BnF existant fournit aussi `bnfEvidence`.
- Ajout de la suite hors ligne `test-authorites.js` pour les codes, formats, accents, écartements et intégrations.

## V71 — 2026-12-28 19:44 UTC
- Suppression du mode continu, de sa case dans l’interface et de l’option CLI `--continu` : un clic produit un traitement unique, sans boucle de passages.
- Séparation de **Rechercher** et **Mettre à jour**. Rechercher alimente `~/.laniakeon/attente.json` sans publier ; Mettre à jour intègre les candidats certifiés et publie après confirmation.
- La recherche Wikidata est consolidée pour la poésie française du XXe siècle et récupère les œuvres en parallèle. La certification rapide consomme la file pendant la recherche, avec réutilisation des indices et des QID déjà connus, sans relancer les recherches web ou Ollama pour chaque candidat.
- Règles directionnelles : une œuvre poétique fiable suffit à certifier son auteur ; un profil de poète confirmé peut être marqué `poete`, mais reste en attente sans œuvre prouvée et ne certifie pas toutes ses œuvres. Chaque œuvre conserve sa propre preuve ; un verdict LLM seul n’est pas intégré.
- Les invalidations manuelles bloquent la réintégration depuis la file et la découverte des auteurs invalidés.

## V70 — 2026-12-28 19:03 UTC
- Interface simplifiée : l’écran principal ne propose plus que la recherche de nouveaux auteurs et œuvres, avec le mode continu à côté. Les réglages Ollama, le jeton GitHub et l’état du passage sont déplacés dans **Paramètres → Options / Jeton et état**.
- Les compteurs de la base affichent maintenant le nombre d’auteurs et le nombre d’œuvres poétiques certifiées, au lieu des anciens indicateurs de passage.
- Nouveau contrôleur de second passage : Ollama ne certifie plus seul. Une certification doit être confirmée par BnF, Wikidata, OpenLibrary ou Google Books ; les références `fiable` et `admin` restent protégées. La découverte s’appuie sur le profil poète Wikidata et, quand il est disponible, sur une œuvre poétique sourcée ; les profils non poétiques sont filtrés.
- L’utilisateur peut invalider un auteur depuis sa fiche. Le motif, l’erreur commise et la correction sont obligatoires, la fiche est archivée dans `removals.json`, et une invalidation manuelle ne peut pas être réintégrée par `--reprise`.
- Le périmètre reste volontairement centré sur les poètes et les œuvres poétiques du XXe siècle ; les essais de débit et de qualité précèdent toute extension du projet.

## V69 — 2026-12-28 19:05 UTC
- REMISE À ZÉRO de la base sur décision de Joris : base.json vidée (17 655 fiches → 0), journal des écartés vidé. Le certificateur cherchera à nouveau quand il sera relancé avec --decouvrir.
- Consigne claire, affichée dans l'appli (écran vide, crédits, description) : « Auteurs de poésie et œuvres de poésie (vers et prose hors théâtre) du XXe siècle » — moins d'auteurs étrangers et de fiches hors sujet.
- La découverte d'auteurs reste manuelle (--decouvrir) : rien ne se recharge tant que Joris ne le demande pas.

## V68 — 2026-12-28 17:39 UTC
- Google Books ajouté comme 3e source de genre (après BnF et OpenLibrary) : catégorie « Poetry » → certifiée (tampon gb), « Fiction / Literary Criticism / Science… » → signal prose. Interrogé seulement si BnF et OpenLibrary n'ont rien tranché, plafonné à 150 requêtes par passage, repli silencieux.
- Garde d'identité Wikidata : si l'élément Wikidata de la fiche porte un autre nom que l'auteur (cas « Lilach Lachman » récupérant les œuvres de John Keats), ses œuvres sont ignorées et le journal affiche un avertissement — les autres sources continuent.
- Typo corrigée dans le journal : « BnF connaêt » → « BnF connaît ».

# Notes de patch — Certificateur

## V67 — 2026-12-28 17:55 UTC
- Liste fiable : tu peux maintenant transmettre tes propres références au certificateur. Crée « fiables.csv » (modèle : fiables.exemple.csv) à côté de Lancer-Certificateur.bat, une ligne par œuvre au format « Auteur;Titre » : l'œuvre est ajoutée à la base si absente, certifiée d'office (source « fiable ») et jamais retirée par les passages suivants. Une ligne « Auteur » seule est acceptée. Les auteurs absents de la base sont signalés dans le journal (orthographe à vérifier).
- La reconnaissance des titres tolère les variantes (« Le Cornet à dés » ≡ « Le Cornet à dés (édition originale) ») : pas de doublon créé, la certification s'attache à l'œuvre déjà en base.

## V66 — 2026-12-28 17:30 UTC
- Le catalogue BnF d'un auteur n'est plus demandé quand toutes ses œuvres sont déjà jugées (reprises entièrement certifiées = zéro requête BnF) — les 200 reprises par passage ne paient plus leur catalogue.
- Quand il est nécessaire, le catalogue démarre en parallèle de Wikidata et du LLM local au lieu d'attendre leur tour : 1 à 3 s gagnées par auteur.
- Catalogue BnF étendu à 300 notices (3 pages) au lieu de 200 : les gros fonds (type Maurice Fournier, 163+ notices) sont désormais complets.
- La résolution d'identifiant Wikidata depuis l'ark BnF est mise en cache 30 jours (plus de re-lookup à chaque reprise).

## V65 — 2026-12-22 13:40 UTC
- Audit de performance : le vrai ralentisseur était la liste des œuvres Wikidata de chaque auteur, re-téléchargée à chaque passage (reprises comprises) — c'est elle qui provoquait les « trop de requêtes, nouvelle tentative dans 60 s » et endormait un worker entier. La liste est maintenant mise en cache 30 jours (1 requête par auteur au premier passage, zéro ensuite) : les reprises de 200 fiches ne redemandent plus leurs œuvres Wikidata.
- Ollama : lots de 80 titres au lieu de 40 — moitié moins d'allers-retours pour les auteurs à beaucoup d'œuvres indécises.
- OpenLibrary : rythme passé de 1,1 s à 0,8 s par requête (reste sous les limites du service ; repli automatique en cas de 429).
- Sur le parallélisme : le passage traite déjà plusieurs auteurs en parallèle et chaque site (Wikidata, BnF, OpenLibrary) a son propre rythme global — pendant qu'un auteur attend OpenLibrary, les autres consultent BnF. Réglage « Requêtes en parallèle » jusqu'à 5 dans l'interface.

## V64 — 2026-12-22 00:10 UTC
- Certification par les descriptions Wikidata des œuvres (« recueil de poèmes de… », « pièce de théâtre de… », « roman de… ») : les entités déjà téléchargées sont maintenant lues, sans requête supplémentaire. Beaucoup d'œuvres « à vérifier » deviennent certifiées, et les descriptions « roman/biographie/essai » alimentent le retrait sur double signal. Le théâtre issu des descriptions est conservé (jamais retiré).
- Avertissement en début de passage quand le LLM local (Ollama) est désactivé : des œuvres resteront « à vérifier » — cochez « Utiliser le LLM local (Ollama) » dans les réglages (sur un nouveau PC, la case est décochée).

## V63 — 2026-12-21 21:55 UTC
- Instance unique : ouvrir le certificateur alors qu'une instance tourne déjà ferme maintenant la première (arrêt gracieux demandé via /__fermer, sinon arrêt du processus node qui écoute sur le port, vérifié tasklist). La nouvelle instance prend ensuite le port toute seule — plus jamais deux interfaces ouvertes en même temps, y compris lors d'un double lancement manuel.

## V62 — 2026-12-21 21:10 UTC
- Fin de l'incohérence journal/liste : un verdict Wikidata « neutre » ne bloque plus le double signal BnF + LLM — « Péguy », « Debussy », « Puissances de Pascal »… sont réellement retirées comme l'annonçait le journal.
- Règle du projet : une pièce de théâtre n'est plus jamais retirée par le double signal (l'application inclut le théâtre). Le LLM local reçoit un verdict « théâtre » dédié ; les pièces restent dans la base, à vérifier.
- Doublons résiduels fusionnés : « Le mouvement sioniste, 1894-1918 » ≡ « Le mouvement sioniste », « La Cité présente, Ollendorff, 1903 » ≡ « La Cité présente », « Poèmes juifs, Genève, Kundig, 1919 » ≡ « Poèmes juifs », « Le Poème d'Orphée, suivi du Chœur des Océanides… » ≡ « Le Poème d'Orphée », « Les Charmes. I. II. III. » ≡ « Les Charmes » — avec transfert des certifications et années.
- Nouveau regroupement flou des coquilles (1-2 lettres dans un même mot) : « Gustage Fayet » ≡ « Gustave Fayet », « Jean Letellier » ≡ « Jean Latellier ».

## V61 — 2026-12-21 21:05 UTC
- Le champ « Nouveaux auteurs à traiter » est désormais un total : 5 = 5 auteurs traités au maximum (fin du doublement 5→10, 20→40 causé par l'ajout des reprises).
- Mise à jour automatique : le certificateur ne se relance plus tout seul hors mode continu — il installe la nouvelle version puis s'arrête proprement (relance via Lancer-Certificateur.bat). En mode continu, il se relance et reprend le passage. Fin des deux instances ouvertes en même temps (le port est retenté pendant la bascule au lieu d'abandonner).
- Notes de V57 et V59 (publications du Jardinier sans note) ajoutées.

## V60 — 2026-12-21 19:10 UTC
- Variantes de titres mieux regroupées avant certification : préfixe du nom d'auteur retiré (« Raymond de la Tailhède. Hymne pour la France » = « Hymne pour la France »), suffixe « de <auteur> », et précisions finales ignorées (« , poèmes », « , roman », « Édition originale »…). Cinq doublons de La Tailhède fusionnés d'un coup.
- « …, roman » dans un titre = hors poésie, filtré sans requête (« La solitaire ardente, roman », « L'encerclée, roman »).
- Le LLM propose maintenant « prose » dès qu'un mot de genre non poétique apparaît dans le titre (roman, théâtre, discours, histoire, souvenirs, correspondance, biographie, chanson…) — renforce le double signal BnF+LLM. Le LLM seul ne supprime jamais (règle de sécurité conservée).
- Anti-tournis : un auteur dont aucune œuvre n'a bougé n'est plus repris au passage suivant (marqueur par version — chaque nouvelle version ré-audite une fois).

## V58 — 2026-12-21 14:55 UTC
- Verdicts du LLM local mis en cache : les mêmes titres ne sont plus re-classifiés à chaque passage (fin des « 48 titres soumis au LLM » répétés — gain de temps direct).
- Le LLM peut maintenant répondre « prose » (roman, théâtre, monographie, discours…). Une œuvre connue de la BnF comme imprimé ET jugée non poétique par le LLM est retirée (double signal, réintégrable) — fin des « imprimé, genre non précisé — conservée » sans issue.
- Filtre anti-encyclopédies étendu : Brockhaus, Britannica, enciklopedija/encyklopedia (toutes langues), leksikon… retirés sans requête réseau.

## V57 — 2026-12-21 19:00 UTC (Jardinier)
- Amélioration automatique mineure (montée de version seule).

## V59 — 2026-12-21 20:45 UTC (Jardinier)
- Amélioration automatique mineure (montée de version seule).

## V54 — 2026-12-21 14:30 UTC
- Doublons d'œuvres par variante de titre supprimés : « Païenne », « Païenne (édition imprimée) », « Païenne (première édition) » ne font plus qu'une seule entrée (titre le plus court gardé, verdicts et années transférés, œuvres possédées/manuelles toujours protégées).

## V53 — 2026-12-21 14:20 UTC (Jardinier)
- Amélioration automatique mineure (aucun changement fonctionnel — montée de version seule).

## V52 — 2026-12-21 14:17 UTC
- Certification BnF repensée : le catalogue complet de l'auteur est récupéré en une requête (au lieu d'une requête par œuvre) puis chaque œuvre y est comparée — beaucoup moins de requêtes BnF et un meilleur taux de certification (sujets 606/608 lus sur toutes les notices).
- Filtrage des homonymes : une notice ne juge une œuvre que si l'un de ses auteurs (champs 100/700) partage un nom avec l'auteur visé — fin des verdicts portés par un autre « Vega » ou « Miller ».
- Les œuvres introuvables dans le catalogue BnF de l'auteur sont signalées « absente du catalogue BnF de l'auteur » (toujours conservées, jamais supprimées).

## V51 — 2026-12-21 14:14 UTC
- Étape 1 (bios et drapeaux) limitée aux fiches réellement traitées dans le passage : avec « Nouveaux auteurs = 5 », on ne lit plus 300 notices BnF / IdRef / 300 biographies pour rien — la base complète reste enrichissable via la case « Compléter les fiches ».

## V50 — 2026-12-21 13:15 UTC (Jardinier)
- Amélioration automatique mineure du certificateur.

## V49 — 2026-12-21 12:14 UTC (PR #152)
- Nouveau bouton « 📋 Copier tout le journal » dans l'en-tête de la carte Journal : copie l'intégralité du journal dans le presse-papiers, avec retour visuel « ✅ Copié » et repli automatique pour les navigateurs anciens.

## V48 — 2026-12-21 12:11 UTC (Jardinier, PR #151)
- Re-qualification : un auteur marqué « certifié » sans aucune œuvre certifiée devient « poète confirmé par sa biographie » au lieu de rester incohérent.

## V47 — 2026-12-21 11:16 UTC (PR #150)
- Nouvel onglet « ⚙️ Paramètres » avec deux sous-onglets : « 📝 Notes de patch » (ce fichier) et « ℹ️ Crédits ».

## V46 — 2026-12-21 11:09 UTC (Jardinier, PR #149)
- Enrichissement : message clair quand aucune fiche n'est enrichie (toutes déjà complètes), pour éviter les « +0 » trompeurs en mode continu.

## V45 — 2026-12-21 08:54 UTC
- Réparation automatique de la base avant chaque publication : noms corrigés (guillemets, espaces, apostrophes), dates impossibles effacées, doublons d'auteurs fusionnés, doublons d'œuvres retirés.

## V44 — 2026-12-21 07:48 UTC
- Mode continu : relance immédiate des passages (suppression de la pause de 60 s entre deux passages).

## V43 — 2026-12-21 10:04 UTC
- Envoi automatique du rapport de passage à l'agent (issue #110) à la fin de chaque passage, pour analyse et amélioration continue.
