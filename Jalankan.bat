@echo off
setlocal
cd /d "%~dp0"
where py >nul 2>&1
if not errorlevel 1 (
  py -3 server.py
) else (
  python server.py
)
if errorlevel 1 (
  echo Pastikan Python 3.10 atau lebih baru sudah terpasang dan port 8765 belum dipakai.
  pause
)
