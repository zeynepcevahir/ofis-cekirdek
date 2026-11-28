@echo off
rem Ofis'i başlatır ve tarayıcıda açar. Pencereyi kapatınca ofis de kapanır.
cd /d "%~dp0"
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start "" http://localhost:3737"
node sunucu.mjs
