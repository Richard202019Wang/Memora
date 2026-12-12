#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 scripts/phone/bridge.py start
open .memora-phone/live/connect.html
