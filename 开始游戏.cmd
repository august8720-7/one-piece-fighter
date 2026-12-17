@echo off
setlocal
cd /d "%~dp0"
set "NODE_EXE=node"
if exist "%~dp0..\..\envs\node\node.exe" set "NODE_EXE=%~dp0..\..\envs\node\node.exe"
"%NODE_EXE%" scripts\playCandidate.mjs --release local-pc --full %*
if errorlevel 1 if "%~1"=="" pause
