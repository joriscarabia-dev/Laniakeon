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
echo  1/3  Mise a jour depuis GitHub...
git fetch origin >nul 2>&1
git reset --hard origin/main >nul 2>&1

echo  2/3  Fermeture de l'instance precedente (si presente)...
taskkill /IM node.exe /F >nul 2>&1
timeout /t 1 /nobreak >nul

echo  3/3  Lancement du Certificateur...
echo  (la fenetre du logiciel va s'ouvrir ; cette console se ferme seule)
powershell -NoProfile -WindowStyle Hidden -Command "Start-Process -FilePath 'node' -ArgumentList 'outils\certificateur\interface.js' -WorkingDirectory '%REPO%' -WindowStyle Hidden"
exit
