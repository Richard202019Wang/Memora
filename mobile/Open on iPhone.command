#!/bin/zsh
# Start Metro only when the Mac owner explicitly runs this launcher.
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
function memora_has_node() {
  command -v npm >/dev/null && node -e 'const [v,m]=process.versions.node.split(".").map(Number); process.exit((v===22&&m>=13)||(v===24&&m>=3)||v>=26?0:1)' 2>/dev/null
}
if ! memora_has_node && [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  set +u
  . "$HOME/.nvm/nvm.sh"
  nvm use --silent 24 || nvm use --silent default
  set -u
fi
if ! memora_has_node; then
  echo 'Install Node 24.3 or later in the 24.x series and reopen this launcher.'
  exit 1
fi
if ! python3 ../scripts/phone/bridge.py status; then
  echo 'Start Memora and run Connect Phone.command first.'
  exit 1
fi
if [[ ! -x node_modules/.bin/expo ]]; then
  npm ci --ignore-scripts --no-fund --no-audit
fi
export EXPO_NO_TELEMETRY=1
echo 'Use the same Expo account here and in Expo Go on your iPhone.'
if ! ./node_modules/.bin/expo whoami; then
  ./node_modules/.bin/expo login
fi
export REACT_NATIVE_PACKAGER_HOSTNAME="$(cut -d: -f1 ../.memora-phone/live/address)"
echo 'Use a trusted private Wi-Fi network only. This shares a development server on port 8081.'
echo 'Open Expo Go (SDK 58) using the QR in this Terminal. Use the separate Mac page for pairing.'
echo 'Press Control-C to stop Metro when finished.'
open ../.memora-phone/live/connect.html
exec npm start
