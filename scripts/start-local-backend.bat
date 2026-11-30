@echo off
TITLE Elvora AI Commerce OS — Local Backend Runner
COLOR 0A

echo ========================================================
echo       ELVORA AI COMMERCE OS — LOCAL BACKEND RUNNER
echo ========================================================
echo.

:: 1. Verify Node.js
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Node.js is not installed or not in PATH!
    pause
    exit /b 1
)

:: 2. Ensure MongoDB Container is Running
echo [1/3] Checking MongoDB container...
docker ps | findstr "elvora-mongodb" >nul
if %ERRORLEVEL% NEQ 0 (
    echo Starting local MongoDB via docker-compose...
    docker compose up -d mongodb
) else (
    echo MongoDB container is already active.
)

:: 3. Build Packages
echo.
echo [2/3] Building TypeScript packages...
call npm.cmd run build
if %ERRORLEVEL% NEQ 0 (
    echo [ERROR] Build failed! Check terminal errors.
    pause
    exit /b 1
)

:: 4. Start API Server and Worker in Separate Windows
echo.
echo [3/3] Launching API and Worker processes...
start "Elvora API (Port 4000)" cmd /k "npm.cmd run dev:api"
start "Elvora Background Worker" cmd /k "npm.cmd run dev:worker"

echo.
echo ========================================================
echo [SUCCESS] Backend services are running!
echo  - API:    http://127.0.0.1:4000/api/v1
echo  - Worker: Active polling MongoDB queue
echo  - Docs:   http://127.0.0.1:4000/api/v1/docs
echo ========================================================
echo.
pause
