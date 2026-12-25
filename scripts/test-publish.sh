#!/bin/sh
# Exercise the real publication scripts against recording stubs. Never authenticate or push.
set -eu
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export RUNNER_TEMP="$sandbox"
export GITHUB_REPOSITORY=Richard202019Wang/Memora GITHUB_EVENT_NAME=push GITHUB_ACTOR=ci
export GITHUB_SHA=0123456789abcdef0123456789abcdef01234567 GH_TOKEN=test-only
export GITHUB_OUTPUT="$sandbox/output" GITHUB_STEP_SUMMARY="$sandbox/summary"
cp -R "$1" "$sandbox/bundle"
tag=$(python3 -c 'import sys; sys.path.insert(0, "scripts"); import release; print(release.jar_tag(release.Path(sys.argv[1])))' "$sandbox/bundle/memora-server.jar")
# Check the extracted site contract, independently of the packager's allowlist.
python3 - "$sandbox/bundle/Memora-${tag#v}-site.zip" <<'PYTHON'
from sys import argv
from zipfile import ZipFile

with ZipFile(argv[1]) as site:
    assert site.testzip() is None
    home = site.read("index.html")
    for name in ("privacy", "terms"):
        en, zh = f"{name}.html", f"{name}.zh.html"
        assert en.encode() in home
        for page, alternate in ((en, zh), (zh, en)):
            content = site.read(page)
            assert b"./policies.css" in content
            assert f'href="./{alternate}"'.encode() in content
    assert site.read("policies.css")
PYTHON
export GITHUB_REF_NAME=$tag GITHUB_REF="refs/tags/$tag"
cat > "$sandbox/gh" <<'EOF'
#!/bin/sh
echo "$*" >> "$RUNNER_TEMP/calls"
case "$1 $2" in
    "release view") exit 1 ;;
    "api "*) echo "$GITHUB_SHA" ;;
esac
EOF
cat > "$sandbox/docker" <<'EOF'
#!/bin/sh
echo "$*" >> "$RUNNER_TEMP/calls"
case "$1 $2" in
    "buildx build") echo '{"containerimage.digest":"sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}' > "$RUNNER_TEMP/metadata.json" ;;
    "buildx imagetools") echo '{"manifests":[{"platform":{"os":"linux","architecture":"amd64"}},{"platform":{"os":"linux","architecture":"arm64"}}]}' ;;
esac
EOF
chmod +x "$sandbox/gh" "$sandbox/docker"
export PATH="$sandbox:$PATH"
if GITHUB_EVENT_NAME=pull_request sh scripts/publish-image.sh; then exit 1; fi
if GITHUB_REF=refs/heads/main sh scripts/publish-release.sh; then exit 1; fi
test ! -f "$sandbox/calls"
GITHUB_REF=refs/heads/main sh scripts/publish-image.sh
grep -q "memora:sha-$GITHUB_SHA " "$sandbox/calls"
sh scripts/publish-image.sh
grep -q "memora:$tag " "$sandbox/calls"
export IMAGE
IMAGE=$(tail -1 "$GITHUB_OUTPUT" | cut -d= -f2)
sh scripts/publish-release.sh
grep -q "release create $tag --verify-tag --draft " "$sandbox/calls"
grep -q "release edit $tag --draft=false" "$sandbox/calls"
case "$tag" in
    *-rc.*) grep -q -- '--prerelease' "$sandbox/calls" ;;
    *) if grep -q -- '--prerelease' "$sandbox/calls"; then exit 1; fi ;;
esac
printf 'tamper' >> "$sandbox/bundle/memora-server.jar"
if sh scripts/publish-release.sh 2>"$sandbox/error"; then exit 1; fi
grep -q 'Checksum mismatch' "$sandbox/error"
# Monitoring also constructs a Compose argument list. It must preserve the operator's tags.
mkdir -p "$sandbox/app/scripts" "$sandbox/app/memora-server"
cp start.sh "$sandbox/app/"
cp scripts/release.py scripts/local-settings.sh "$sandbox/app/scripts/"
printf 'MEMORA_DB_PASSWORD=synthetic\nMEMORA_METRICS_TOKEN=synthetic\n' > "$sandbox/app/.env"
for file in start-ai.sh scripts/setup-ocr.sh scripts/media-setup.sh; do
    printf '#!/bin/sh\n: > "$0.done"\n' > "$sandbox/app/$file"
    chmod +x "$sandbox/app/$file"
done
printf 'import sys\nassert sys.argv[1:] == ["deploy", "v2.0.0", "--from", "v1.0.0"]\n' > "$sandbox/app/scripts/delivery.py"
MEMORA_GRAFANA_ENABLED=true MEMORA_TRACING_ENABLED=false sh "$sandbox/app/start.sh" --deploy v2.0.0 --from v1.0.0 >/dev/null
for attempt in 1 2 3 4 5; do
    if test -e "$sandbox/app/start-ai.sh.done" && grep -q 'wait grafana' "$sandbox/calls"; then break; fi
    sleep 1
done
test -e "$sandbox/app/start-ai.sh.done"
grep -q 'wait grafana' "$sandbox/calls"
echo 'Publication dry run passed.'
