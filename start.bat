@echo off
REM Script de demarrage de l'AI Agent avec interface PySide6 (Windows)

title AI Agent - Demarrage
color 0A

echo ========================================
echo    AI Agent - Demarrage
echo ========================================
echo.

REM Verifier Python
python --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python non trouve. Installation requise.
    echo Telechargez Python depuis https://www.python.org/downloads/
    pause
    exit /b 1
)

REM Repertoire du script
set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

echo [1/3] Installation des dependances backend...
cd backend
python -m pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo Erreur lors de l'installation des dependances backend
    pause
    exit /b 1
)
cd ..

echo [2/3] Installation des dependances GUI...
cd gui
python -m pip install -r requirements.txt --quiet
if errorlevel 1 (
    echo Erreur lors de l'installation des dependances GUI
    pause
    exit /b 1
)
cd ..

echo [3/3] Creation des repertoires necessaires...
if not exist workspace mkdir workspace
if not exist logs mkdir logs
if not exist config mkdir config

echo.
echo ========================================
echo    Demarrage des services...
echo ========================================
echo.

REM Demarrer le backend dans une nouvelle fenetre
start "AI Agent Backend" /min cmd /c "cd /d %SCRIPT_DIR%backend && python main.py"

REM Attendre que le backend demarre
timeout /t 3 /nobreak >nul

REM Demarrer l'interface GUI
echo Lancement de l'interface graphique...
cd gui
python run_gui.py
cd ..

echo.
echo Application fermee.
pause >nul
