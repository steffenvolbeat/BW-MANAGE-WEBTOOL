#!/bin/bash
# BW-Manage-Webtool — Autostart Script
# Startet den Dev-Server falls nötig und öffnet die App

APP_DIR="/home/nu-metal-ubuntu/Schreibtisch/BW-MANAGE-WEBTOOL"
PORT=5001
LOG="$APP_DIR/.server.log"

# Prüfe ob Server bereits läuft
if ! curl -s -o /dev/null -w "%{http_code}" "http://localhost:$PORT" 2>/dev/null | grep -q "200\|307\|302"; then
  # Server starten
  cd "$APP_DIR"
  nohup npx next dev --port $PORT > "$LOG" 2>&1 &

  # Warten bis Server bereit ist (max 30 Sekunden)
  for i in $(seq 1 30); do
    if curl -s -o /dev/null "http://localhost:$PORT" 2>/dev/null; then
      break
    fi
    sleep 1
  done
fi

# Chrome als App öffnen
google-chrome --app="http://localhost:$PORT" --new-window --class=BW-Manage-Webtool 2>/dev/null &
