#!/bin/sh
# Capture a consistent logical snapshot from the local Compose PostgreSQL service.
set -eu
umask 077
if [ "$#" -ne 0 ]; then
    echo "Run scripts/backup.sh without arguments. See docs/backup.md for options." >&2
    exit 2
fi
cd "$(dirname "$0")/.."
root=$(pwd -P)
database=${MEMORA_BACKUP_DATABASE:-memora}
if [ -z "${MEMORA_BACKUP_DATABASE:-}" ] && [ -f .memora-delivery/current ]; then
    database=$(cat .memora-delivery/current)
fi
case "$database" in
    ''|*[!a-zA-Z0-9_]*) echo "Invalid local database name." >&2; exit 2 ;;
esac
destination=${MEMORA_BACKUP_DIR:-$HOME/.memora/backups}
case "$destination" in
    /*) ;;
    *) echo "Use an absolute backup directory outside the checkout." >&2; exit 2 ;;
esac
mkdir -p "$destination"
destination=$(cd "$destination" && pwd -P)
case "$destination/" in
    "$root/"*) echo "Keep private backups outside the checkout." >&2; exit 2 ;;
esac
folder=$(mktemp -d "$destination/memora-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXXXX")
archive=$folder/snapshot.dump
cleanup() {
    if [ ! -f "$archive" ]; then
        rm -f "$archive.part" "$archive.sha256"
        rmdir "$folder" || :
    fi
}
trap cleanup EXIT
trap 'exit 1' INT TERM HUP

# Use container-local credentials over TCP. Never expand the password on the host.
docker compose exec -T postgres sh -ec '
    export PGPASSWORD="$POSTGRES_PASSWORD"
    exec pg_dump -h 127.0.0.1 -U "$POSTGRES_USER" --no-password --format=custom \
        --no-owner --no-acl --lock-wait-timeout=10s --dbname="$1"
' memora-backup "$database" > "$archive.part"
test -s "$archive.part"
if command -v shasum >/dev/null; then
    digest=$(shasum -a 256 < "$archive.part")
else
    digest=$(sha256sum < "$archive.part")
fi
printf '%s\n' "${digest%% *}" > "$archive.sha256"
mv "$archive.part" "$archive"
printf '%s\n' "$archive"
