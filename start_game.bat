@echo off
cd /d "%~dp0"
echo Game: http://localhost:8765/   (keep this window open)
start "" http://localhost:8765/
python server.py 8765
