#!/bin/sh
# Install the optional local cross-encoder without changing the system Python.
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir -p .memora-reranker
cd .memora-reranker
python3 -m venv venv
venv/bin/python -m pip install --only-binary=:all: onnxruntime==1.23.2 tokenizers==0.22.1 numpy==2.2.2
base=https://huggingface.co/Xenova/bge-reranker-base/resolve/280bcc27a84e0b898c251e06fddb25171bd9b101
download() {
    if [ -f "$2" ] && echo "$3  $2" | shasum -a 256 -c - >/dev/null 2>&1; then return; fi
    curl -fLSs --retry 3 "$base/$1" -o "$2.partial"
    echo "$3  $2.partial" | shasum -a 256 -c -
    mv "$2.partial" "$2"
}
download onnx/model_int8.onnx model.onnx 2059d8ef0b6e935b4845e11b38c9af9e9e2e7b91f69fc99efe03254e0a7da8d3
download tokenizer.json tokenizer.json 48564c5c7d3fa64d85d95e65414a542385f88b0f128fd8d4163fd7a57f2be05c
venv/bin/python ../scripts/rerank.py </dev/null
