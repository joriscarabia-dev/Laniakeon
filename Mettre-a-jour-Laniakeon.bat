@echo off
title Mise a jour de Laniakeon
set REPO=%USERPROFILE%\Documents\Laniakeon

if not exist "%REPO%\.git" (
  echo.
  echo  Le dossier "%REPO%" est introuvable,
  echo  ou il n'a pas ete telecharge avec Git.
  echo.
  echo  Premiere installation : ouvrez un CMD ^(touche Windows, tapez cmd^) et lancez :
  echo      cd %%USERPROFILE%%\Documents
  echo      git clone https://github.com/joriscarabia-dev/Laniakeon
  echo  puis relancez ce fichier.
  echo.
  pause
  exit /b 1
)

where git >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Git n'est pas installe sur ce PC.
  echo  Telechargez-le sur https://git-scm.com/download/win , installez-le,
  echo  puis double-cliquez a nouveau sur ce fichier.
  echo.
  pause
  exit /b 1
)

cd /d "%REPO%"
echo.
echo  Mise a jour de Laniakeon en cours...
echo.
git pull
echo.
if errorlevel 1 (
  echo  La mise a jour a echoue. Verifiez votre connexion Internet,
  echo  fermez ce fichier et relancez-le.
) else (
  echo  Laniakeon est a jour. Vous pouvez lancer Lancer-Certificateur.bat.
)
echo.
pause
