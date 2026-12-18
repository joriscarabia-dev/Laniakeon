@echo off
title Certificateur - Poetes du XXe siecle
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js n'est pas installe sur ce PC.
  echo  Telechargez la version "LTS" sur https://nodejs.org , installez-la,
  echo  puis double-cliquez a nouveau sur ce fichier.
  echo.
  pause
  exit /b 1
)

echo.
echo  Demarrage du Certificateur... La fenetre du logiciel va s'ouvrir.
echo  Laissez cette fenetre noire ouverte (vous pouvez la reduire) :
echo  c'est le moteur du logiciel. Pour tout fermer : fermez le logiciel,
echo  puis cette fenetre.
echo.

node outils\certificateur\interface.js

echo.
echo  Certificateur ferme.
pause
