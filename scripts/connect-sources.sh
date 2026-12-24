#!/bin/sh
set -e
cd "$(dirname "$0")/../connectors"
if ! command -v npm >/dev/null 2>&1 && [ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]; then
  . "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
fi
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 22 ? 1 : 0)'; then
  echo "Install Node.js 22 or newer to run the local helper."
  exit 1
fi
if ! test -d node_modules/playwright-core || ! test -d node_modules/parse5 || ! cmp -s package-lock.json node_modules/.memora-lock; then
  npm ci --ignore-scripts --no-fund --no-audit
  cp package-lock.json node_modules/.memora-lock
fi
echo "Choose a connection"
echo "1  Pair a new source using a code from Memora"
echo "2  Resume Rednote"
echo "3  Resume browser bookmarks"
echo "4  Resume GitHub Stars"
printf "Selection [1] "
read -r choice
case "$choice" in
  ""|1) exec node cli.mjs ;;
  2) exec node cli.mjs --resume rednote ;;
  3) exec node cli.mjs --resume bookmarks ;;
  4) exec node cli.mjs --resume github ;;
  *) echo "Unknown selection" >&2; exit 1 ;;
esac
