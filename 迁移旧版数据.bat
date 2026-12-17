@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
echo 请先关闭新旧两版服务。原文件不会被删除。
set "folder=%~1"
if not defined folder set /p "folder=请拖入旧版软件文件夹并按回车："
if not defined folder exit /b 1
"%~dp0runtime\node.exe" "%~dp0lib\user-data.cjs" "%folder:"=%"
pause
