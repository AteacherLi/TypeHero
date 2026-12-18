rem SPDX-FileCopyrightText: 2026 科学城春蕾学校 信息科技李老师
rem SPDX-License-Identifier: Zlib
@echo off
cd /d "%~dp0"
set "ARENA_NODE=%~dp0runtime\node.exe"
if exist "%ARENA_NODE%" goto RUN
where node >nul 2>&1
if errorlevel 1 goto MISSING
set "ARENA_NODE=node"
:RUN
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-teacher-lan.ps1" -NodePath "%ARENA_NODE%" -ProjectRoot "%~dp0"
if errorlevel 1 pause
exit /b
:MISSING
echo Keep the runtime folder next to start-teacher-lan.bat, or install Node.js 22+.
pause
exit /b 1
