#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 scripts/phone/bridge.py resume || echo "Check phone access with Connect Phone.command."
if curl -fsS --max-time 2 http://127.0.0.1:8080/api/v1/session | grep -q '"csrfToken"'; then
    open http://127.0.0.1:8080/
    exit 0
fi
echo "Starting Memora. Keep this Terminal window open while using the app."
echo "Open http://127.0.0.1:8080/ when Spring Boot reports that Memora has started."
exec ./start.sh
