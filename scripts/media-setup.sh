#!/bin/sh
# Optional, self-contained tools for local PDF and speech archives.
set -eu
cd "$(dirname "$0")/.."
umask 077
mode=${1:-}
if [ "$mode" = "--upgrade-existing" ] && [ ! -d .memora-media ]; then exit 0; fi
mkdir -p .memora-media
cd .memora-media

# The archive worker decodes original WebM, M4A, MP3 and WAV uploads. Keep
# the standalone tool outside the JAR and never install it system-wide.
decoder() {
    if [ -x ./ffmpeg ]; then return; fi
    installed=$(command -v ffmpeg || true)
    case "$installed" in
        /*) ln -sf "$installed" ffmpeg; return ;;
    esac
    if [ "$(uname -s)" != Darwin ]; then
        echo "Install FFmpeg and rerun setup to enable original audio decoding."
        return
    fi
    python3 -m pip install --no-deps --no-compile --only-binary=:all: --require-hashes \
        --target audio-tool --upgrade -r ../scripts/media-requirements.txt
    for file in audio-tool/imageio_ffmpeg/binaries/ffmpeg-*; do
        if [ -x "$file" ]; then
            ln -sf "$file" ffmpeg
            return
        fi
    done
    echo "No local audio decoder found." >&2
    exit 1
}

pdf_tool() {
    swiftc -module-cache-path "$PWD/swift-cache" ../scripts/media-pdf.swift -o media-pdf.new
    mv media-pdf.new media-pdf
    shasum -a 256 ../scripts/media-pdf.swift > media-pdf.sha256
    echo "PDF text extraction is ready."
}

if [ "$mode" = "--decoder-only" ]; then decoder; exit 0; fi
if [ "$mode" = "--upgrade-existing" ]; then
    if [ "$(uname -s)" = Darwin ] && [ -x media-pdf ] && \
        ! shasum -a 256 -c media-pdf.sha256 >/dev/null 2>&1; then
        pdf_tool
    fi
    if [ -x whisper-cli ] && [ -f ggml-base.bin ]; then decoder; fi
    exit 0
fi
if [ "$(uname -s)" = Darwin ]; then
    pdf_tool
else
    echo "PDF text extraction requires macOS PDFKit."
fi
if [ "$mode" = "--pdf-only" ]; then exit 0; fi
decoder

download() {
    if [ -f "$2" ] && echo "$3  $2" | shasum -a 256 -c - >/dev/null 2>&1; then return; fi
    curl -fLSs --proto '=https' --proto-redir '=https' --retry 2 --max-time 600 "$1" -o "$2.partial"
    echo "$3  $2.partial" | shasum -a 256 -c -
    mv "$2.partial" "$2"
}

version=1.9.6
archive="whisper-$version.tar.gz"
download "https://codeload.github.com/ggml-org/whisper.cpp/tar.gz/refs/tags/v$version" "$archive" \
    7ab15dc88022d2425ad94dcffd8abbf1b6d7018089b4e48d6b40780738e0b445
download https://huggingface.co/ggerganov/whisper.cpp/resolve/5359861c739e955e79d9a303bcbc70fb988958b1/ggml-base.bin ggml-base.bin \
    60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe
mkdir -p source
tar -xzf "$archive" --strip-components=1 -C source
# A translated Intel CMake may invoke Apple Silicon compiler tools in the wrong architecture.
cmake=cmake
if [ "$(uname -s)" = Darwin ] && [ "$(uname -m)" = arm64 ] &&
    ! /usr/bin/arch -arm64 cmake --version >/dev/null 2>&1; then
    cmake="$PWD/tools/cmake/data/bin/cmake"
    if [ ! -x "$cmake" ]; then
        python3 -m pip install --only-binary=:all: --target tools cmake==3.31.6
    fi
fi
"$cmake" -S source -B build-native -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF \
    -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF -DGGML_METAL=OFF -DGGML_OPENMP=OFF
"$cmake" --build build-native --target whisper-cli -j 3
cp build-native/bin/whisper-cli whisper-cli.new
mv whisper-cli.new whisper-cli
echo "Voice transcription is ready."
