#!/bin/sh
set -eu
cd "$(dirname "$0")"
if ! command -v npm >/dev/null 2>&1 && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! test -x node_modules/.bin/tsc || ! cmp -s package-lock.json node_modules/.memora-lock; then
  npm ci --ignore-scripts --no-fund --no-audit
  cp package-lock.json node_modules/.memora-lock
fi
npm run build
