# Laniakeon Solar — Organisme stellaire

Application Android plein écran inspirée des éruptions solaires Three.js du dépôt. Cette version transforme la simulation en un organisme qui croît progressivement dans l’espace : noyau incandescent, couronnes magnétiques, ramifications connectées et plasma turbulent.

## Expérience

- Croissance continue de 54 secondes en six stades : **Germination**, **Éveil**, **Ramification**, **Floraison**, **Expansion**, **Apogée**.
- Réseau déterministe de branches primaires, secondaires et tertiaires, organisé en sept lobes asymétriques. Chaque ramification courbe apparaît après son parent.
- Champ de vision qui s’élargit avec la croissance pour accompagner l’expansion sans perdre le cadrage portrait.
- Particules animées entièrement dans les shaders GPU : aucune boucle JavaScript ne déplace les particules à chaque image.
- Trajectoires hélicoïdales le long de courbes de Bézier, turbulence multi-fréquence et scintillement individuel.
- Surface solaire déformée par bruit procédural, halo additif et palette braise, or, magenta et cyan.
- Qualité adaptative : 26 000, 44 000 ou 68 000 particules selon la mémoire, le processeur et la préférence de mouvement réduit.
- Ressources Three.js embarquées : l’expérience n’effectue aucun appel réseau applicatif et fonctionne hors ligne.

## Commandes tactiles

- **Glisser** : orbiter autour de l’organisme.
- **Pincer** : zoomer ou dézoomer.
- **Toucher le noyau** : provoquer une éruption localisée qui repousse le plasma.
- **Éruption** : déclencher une impulsion sur la face visible du soleil.
- **Pause / Reprendre** : suspendre ou reprendre le temps biologique.
- **Régénérer** : créer un nouvel organisme avec une nouvelle graine.
- **i** : afficher les statistiques et l’aide.

## Structure

- `www/index.html` : interface accessible et stratégie de sécurité de contenu.
- `www/styles.css` : interface plein écran compatible avec les encoches et les zones de sécurité Android.
- `www/organic.js` : modèle pur de croissance, générateur aléatoire et réseau de branches.
- `www/app.js` : scène Three.js, shaders, interactions et boucle de rendu.
- `www/vendor/` : Three.js r128, OrbitControls et licence MIT, servis localement.
- `tests/organic.test.js` : tests du modèle, du déterminisme et des ressources hors ligne.
- `capacitor.config.json` : identité Android `com.joriscarabia.laniakeon.solar`.

## Développement local

Prérequis : Node.js 22, Java 17 et un SDK Android compatible avec Capacitor 6.

```bash
cd solar-3d/android
npm ci
npm test
npx cap add android
npx cap sync android
cd android
./gradlew assembleDebug --no-daemon
```

L’APK debug est alors créé dans `android/app/build/outputs/apk/debug/app-debug.apk`. Le dossier Capacitor `android/` est généré et volontairement ignoré par Git.

## Build GitHub Actions

Le workflow **Build APK Laniakeon Solar** exécute les tests puis compile **`release.apk`** en mode release sur les pushs et pull requests qui modifient cette application. Sa signature est vérifiée avec `apksigner` avant publication de l’artefact `release-apk-<numéro>`, conservé 14 jours. Conformément au choix de test validé, il utilise la clé debug existante du dépôt : cette signature ne convient pas à une distribution de production ou au Play Store.
