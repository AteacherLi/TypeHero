@echo off
cd /d "%~dp0"
set "ARENA_NODE=%~dp0runtime\node.exe"
if exist "%ARENA_NODE%" goto RUN
where node >nul 2>&1
if errorlevel 1 goto MISSING
set "ARENA_NODE=node"
:RUN
"%ARENA_NODE%" scripts\launch.js --teacher
if errorlevel 1 pause
exit /b
:MISSING
echo Keep the runtime folder next to start-game.bat.
pause
exit /b 1
