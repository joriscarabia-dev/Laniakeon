@echo off
title Certificateur - Poetes du XXe siecle
set REPO=%USERPROFILE%\Documents\Laniakeon

if not exist "%REPO%\.git" (
  echo.
  echo  Le dossier "%REPO%" est introuvable.
  echo  Premiere installation : ouvrez un CMD et lancez :
  echo      cd %%USERPROFILE%%\Documents
  echo      git clone https://github.com/joriscarabia-dev/Laniakeon
  echo.
  pause
  exit /b 1
)

where git >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Git n'est pas installe : https://git-scm.com/download/win
  echo.
  pause
  exit /b 1
)

cd /d "%REPO%"
echo.
echo  Mise a jour automatique du Certificateur...
node "%REPO%\outils\certificateur\git-update.js" "%REPO%"
if errorlevel 1 (
  echo.
  echo  La mise a jour automatique a rencontre un probleme.
  echo  Le logiciel va essayer de demarrer avec la version locale.
) else (
  set "LANIAKEON_GIT_UPDATED=1"
)
echo.
echo  Lancement du Certificateur...
echo  (la fenetre du logiciel va s'ouvrir ; cette console se ferme seule)
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList 'outils\certificateur\interface.js' -WorkingDirectory '%REPO%' -WindowStyle Hidden"
exit
