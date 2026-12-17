@echo off
cd /d "%~dp0"
set "ARENA_NODE=%~dp0runtime\node.exe"
if not exist "%ARENA_NODE%" set "ARENA_NODE=node"
"%ARENA_NODE%" scripts\stop.js
pause
