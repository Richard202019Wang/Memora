#!/bin/sh
# Install an unpacked standalone macOS Ollama bundle privately for this checkout.
set -eu
cd "$(dirname "$0")/.."
[ "$(uname -s)/$(uname -m)" = Darwin/arm64 ] || { echo "This runtime is for Apple Silicon." >&2; exit 1; }
if [ -x .memora-ollama/llama-server-original ]; then
    echo "The project-local Ollama runtime is already installed."
    exit 0
fi
if [ "$#" -ne 1 ] || [ ! -x "$1/ollama" ] || [ ! -x "$1/llama-server" ]; then
    echo "Usage: scripts/setup-native-ollama.sh /absolute/path/to/unpacked-ollama-darwin" >&2
    exit 1
fi
src=$(cd "$1" && pwd)
dest="$PWD/.memora-ollama"
[ ! -e "$dest" ] || { echo "The runtime directory is already in use: $dest" >&2; exit 1; }
stage=$(mktemp -d "$PWD/.memora-ollama-install.XXXXXX")
trap 'rm -rf "$stage"' EXIT
# Copy-on-write on APFS; model weights stay in their existing Ollama directory.
cp -cR "$src/." "$stage/" || cp -pR "$src/." "$stage/"
mv "$stage/llama-server" "$stage/llama-server-original"
ln -s ../docker/ollama/llama-runner.sh "$stage/llama-server"
python3 -c 'import os,sys; os.rename(sys.argv[1],sys.argv[2])' "$stage" "$dest"
echo "Installed the native runtime in .memora-ollama."
