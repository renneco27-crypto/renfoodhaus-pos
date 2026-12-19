@echo off
title RenFOODHaus POS Server (localhost:8000)
cd /d "%~dp0"
echo Starting RenFOODHaus POS + SQLite Server on http://localhost:8000 ...
start "" "http://localhost:8000/shift-overview.html"
python -m uvicorn server:app --host 127.0.0.1 --port 8000
pause
