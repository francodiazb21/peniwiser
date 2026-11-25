@echo off
rem Registra el enlace peniwiser: para el usuario actual (no pide administrador). Con el, otras apps (Cerebro...) abren o
rem crean una nota en Peniwiser. Volver a ejecutarlo si la carpeta de Peniwiser cambia de sitio.
rem Para quitarlo: reg delete HKCU\Software\Classes\peniwiser /f
set "CLAVE=HKCU\Software\Classes\peniwiser"
set "PS=%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe"
reg add "%CLAVE%" /ve /d "URL:Peniwiser" /f >nul
reg add "%CLAVE%" /v "URL Protocol" /d "" /f >nul
reg add "%CLAVE%\shell\open\command" /ve /d "\"%PS%\" -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"%~dp0peniwiser-enlace.ps1\" \"%%1\"" /f >nul
if errorlevel 1 (echo No se pudo registrar el enlace peniwiser:.) else (echo Listo: otras apps ya pueden abrir notas de Peniwiser.)
pause
