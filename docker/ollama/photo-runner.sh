#!/bin/bash
# The pinned Ollama runner requests at least 1024 visual tokens for Qwen-VL.
# Album captions use a reduced overview. Full-resolution text goes through OCR.
args=("$@")
for ((i=0; i+1<${#args[@]}; i++)); do
    if [[ ${args[i]} == --image-min-tokens && ${args[i+1]} == 1024 ]]; then
        args[i+1]=64
        args+=(--image-max-tokens 160)
        break
    fi
done
exec /usr/lib/ollama/llama-server-original "${args[@]}"
