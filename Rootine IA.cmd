@echo off
cd /d "%~dp0"
title Rootine IA
chcp 65001 >nul
node servidor.js --abrir
if errorlevel 1 pause
