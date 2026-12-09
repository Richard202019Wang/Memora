#!/bin/sh
# Prepare local English and Simplified Chinese recognition on first launch.
set -eu
command -v tesseract >/dev/null || { echo "Install Tesseract OCR (brew install tesseract on macOS)." >&2; exit 1; }
mkdir -p "$TESSDATA_PREFIX"
for lang in chi_sim eng; do
    case "$lang" in
        chi_sim) digest=a5fcb6f0db1e1d6d8522f39db4e848f05984669172e584e8d76b6b3141e1f730 ;;
        eng) digest=7d4322bd2a7749724879683fc3912cb542f19906c83bcc1a52132556427170b2 ;;
    esac
    file="$TESSDATA_PREFIX/$lang.traineddata"
    if [ -f "$file" ] && echo "$digest  $file" | shasum -a 256 -c - >/dev/null; then continue; fi
    tmp=$(mktemp "$file.XXXXXX")
    trap 'rm -f "$tmp"' EXIT
    curl -fsSL --retry 2 "https://raw.githubusercontent.com/tesseract-ocr/tessdata_fast/4.1.0/$lang.traineddata" -o "$tmp"
    echo "$digest  $tmp" | shasum -a 256 -c - >/dev/null
    mv "$tmp" "$file"
done
