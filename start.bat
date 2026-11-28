@echo off
setlocal EnableExtensions
title AquaTrace Launcher
cd /d "%~dp0"

echo ========================================================
echo   AquaTrace — One-Click Web App Launcher
echo ========================================================
echo.

REM --- Locate Python (prefer local virtualenv if present) ---
set "PYTHON_CMD=python"
if exist "%~dp0.venv\Scripts\python.exe" (
    set "PYTHON_CMD=%~dp0.venv\Scripts\python.exe"
) else if exist "%~dp0venv\Scripts\python.exe" (
    set "PYTHON_CMD=%~dp0venv\Scripts\python.exe"
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Please install Node.js v18+.
    pause
    exit /b 1
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH. Please install Node.js v18+.
    pause
    exit /b 1
)

REM --- Install Node dependencies if missing ---
if not exist "%~dp0live_track_ship\node_modules" (
    echo [SETUP] Installing live_track_ship dependencies...
    pushd "%~dp0live_track_ship"
    call npm install
    popd
)

if not exist "%~dp0frontend\node_modules" (
    echo [SETUP] Installing frontend dependencies...
    pushd "%~dp0frontend"
    call npm install
    popd
)

REM --- 1. Start FastAPI Attribution & SAR Backend (port 8000) ---
echo [1/3] Starting FastAPI backend on http://localhost:8000 ...
start "AquaTrace - FastAPI (8000)" /D "%~dp0" cmd /k ""%PYTHON_CMD%" -m uvicorn api_server:app --host 0.0.0.0 --port 8000"

REM --- 2. Start ShipTrack Live AIS Server (port 3001) ---
echo [2/3] Starting Live AIS server on http://localhost:3001 ...
start "AquaTrace - Live AIS (3001)" /D "%~dp0live_track_ship" cmd /k npm start

REM --- 3. Start AquaTrace React/Vite Frontend (port 8443) ---
echo [3/3] Starting Frontend on http://localhost:8443 ...
start "AquaTrace - Frontend (8443)" /D "%~dp0frontend" cmd /k npm run dev

echo.
echo Waiting for services to initialize...
timeout /t 4 /nobreak >nul

echo Opening AquaTrace in your default browser...
start "" "http://localhost:8443"

echo.
echo ========================================================
echo   AquaTrace is running!
echo   - Web App:      http://localhost:8443
echo   - Live Tracker: http://localhost:8443/tracker
echo   - FastAPI:      http://localhost:8000/docs
echo   - Live AIS WS:  ws://localhost:3001/ws
echo.
echo   Close the 3 service windows to stop the servers.
echo ========================================================
echo.
pause
