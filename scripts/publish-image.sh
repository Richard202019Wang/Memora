#!/bin/sh
# Run on an ephemeral GitHub runner, after both verification jobs succeed.
set -eu
test "$GITHUB_EVENT_NAME" = push
test "$GITHUB_REPOSITORY" = Richard202019Wang/Memora
image=ghcr.io/richard202019wang/memora
case "$GITHUB_REF" in
    refs/heads/main) tag=sha-$GITHUB_SHA ;;
    refs/tags/v*)
        tag=$GITHUB_REF_NAME
        python3 scripts/release.py verify "$RUNNER_TEMP/bundle" "$tag"
        if gh release view "$tag" --repo "$GITHUB_REPOSITORY" >/dev/null 2>&1; then
            echo "A release already exists for this tag." >&2
            exit 1
        fi ;;
    *) exit 1 ;;
esac
context=$(mktemp -d "$RUNNER_TEMP/image.XXXXXXXX")
cp "$RUNNER_TEMP/bundle/memora-server.jar" "$context/"
printf '%s' "$GH_TOKEN" | docker login ghcr.io -u "$GITHUB_ACTOR" --password-stdin
trap 'docker logout ghcr.io >/dev/null' EXIT
docker buildx create --name memora --driver docker-container --use
docker buildx build --platform linux/amd64,linux/arm64 --network=none \
    --label "org.opencontainers.image.source=https://github.com/$GITHUB_REPOSITORY" \
    --label "org.opencontainers.image.revision=$GITHUB_SHA" \
    --metadata-file "$RUNNER_TEMP/metadata.json" --push \
    --tag "$image:$tag" -f docker/server.Dockerfile "$context"
digest=$(jq -er '."containerimage.digest" | select(test("^sha256:[0-9a-f]{64}$"))' "$RUNNER_TEMP/metadata.json")
docker buildx imagetools inspect "$image@$digest" --raw >"$RUNNER_TEMP/index.json"
jq -e '[.manifests[].platform | select(.os == "linux") | .architecture] | contains(["amd64","arm64"])' "$RUNNER_TEMP/index.json"
echo "image=$image@$digest" >> "$GITHUB_OUTPUT"
printf 'Published `%s:%s` for AMD64 and ARM64. Pull by digest with `docker pull %s@%s`.\n' \
    "$image" "$tag" "$image" "$digest" >> "$GITHUB_STEP_SUMMARY"
