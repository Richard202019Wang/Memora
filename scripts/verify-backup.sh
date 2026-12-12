#!/bin/sh
# Restore only in a disposable container. No connection to the application database.
set -eu
umask 077
if [ "$#" -ne 1 ] || [ ! -f "$1" ] || [ ! -f "$1.sha256" ]; then
    echo "Supply a Memora snapshot.dump and keep its .sha256 file beside it." >&2
    exit 2
fi
case "$1" in
    /*) archive=$1 ;;
    *) archive=$PWD/$1 ;;
esac
if command -v shasum >/dev/null; then
    digest=$(shasum -a 256 < "$archive")
else
    digest=$(sha256sum < "$archive")
fi
if [ "${digest%% *}" != "$(cat "$archive.sha256")" ]; then
    echo "Backup checksum mismatch. The drill has stopped." >&2
    exit 1
fi
cd "$(dirname "$0")/.."
# Read the pinned image from Compose even on a machine without Memora credentials.
image=$(MEMORA_DB_PASSWORD=unused docker compose config --images postgres)
test -n "$image"
runner=$(cat <<'RUNNER'
set -eu
umask 077
root=$(mktemp -d /tmp/memora-restore-XXXXXXXX)
export PGHOST=$root PGUSER=postgres
initdb -D "$root/db" --auth-local=peer --auth-host=reject --encoding=UTF8 >/dev/null </dev/null
pg_ctl -s -D "$root/db" -l "$root/log" -o "-h \"\" -k $root" -w start </dev/null
trap 'pg_ctl -s -D "$root/db" -m fast -w stop' EXIT
createdb memora_check </dev/null
pg_restore --no-owner --no-acl --exit-on-error --single-transaction -d memora_check
psql -X -v ON_ERROR_STOP=1 -d memora_check <<'SQL'
SELECT (SELECT count(*) FROM accounts) AS accounts,
       (SELECT count(*) FROM memories) AS notes,
       (SELECT count(*) FROM flyway_schema_history WHERE success) AS migrations;
SELECT to_regclass('public.answer_feedback') IS NOT NULL AS has_feedback \gset
\if :has_feedback
SELECT count(*) AS feedback FROM answer_feedback;
\endif
SQL
RUNNER
)
docker run --rm --pull=never --network none --cap-drop ALL --security-opt no-new-privileges \
    --user postgres --entrypoint sh -i "$image" -c "$runner" < "$archive"
echo "Restore drill passed in an isolated PostgreSQL container."
