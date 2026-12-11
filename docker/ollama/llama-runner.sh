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
# Chat can reuse short instruction prefixes. Embeddings and one-off photo
# captions do not need an archive of earlier prompts.
prompt_cache_mib=128
for arg in "${args[@]}"; do
    if [[ $arg == --embedding || $arg == --mmproj ]]; then
        prompt_cache_mib=0
        break
    fi
done
args+=(--cache-ram "$prompt_cache_mib")
# Use packed ARM matrix kernels for text inference on the native CPU runner.
# Embedding batches retain their full token budget for long saved passages.
if [[ ${MEMORA_NATIVE_CPU:-0} == 1 ]]; then
    threads=6
    layout=(--repack --ubatch-size 16)
    for arg in "${args[@]}"; do
        case "$arg" in
            --embedding) threads=4; layout=(--repack); break ;;
            --mmproj) layout=(--no-repack); break ;;
        esac
    done
    args+=(--device none --n-gpu-layers 0 --no-kv-offload --no-op-offload
           --load-mode mmap "${layout[@]}" --no-warmup --threads "$threads" --threads-batch "$threads")
fi
exec "$(dirname "$0")/llama-server-original" "${args[@]}"
