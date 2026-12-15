#!/bin/sh
set -eu
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REPOSITORY" = Richard202019Wang/Memora
test "$GITHUB_REF" = "refs/tags/$GITHUB_REF_NAME"
bundle=$RUNNER_TEMP/bundle
tag=$GITHUB_REF_NAME
python3 scripts/release.py verify "$bundle" "$tag"
printf '%s\n' "$IMAGE" | grep -Eq '^ghcr.io/richard202019wang/memora@sha256:[a-f0-9]{64}$'
# Confirm the remote tag still points to the commit that passed CI.
test "$(gh api "repos/$GITHUB_REPOSITORY/commits/$tag" --jq .sha)" = "$GITHUB_SHA"
set --
case "$tag" in *-rc.*) set -- --prerelease ;; esac
gh release create "$tag" --verify-tag --draft "$@" --title "Memora $tag" \
    --generate-notes --notes "Server image: $IMAGE" \
    "$bundle/memora-server.jar" "$bundle/Memora.html" \
    "$bundle/Memora-${tag#v}-site.zip" "$bundle/SHA256SUMS"
gh release edit "$tag" --draft=false "$@"
