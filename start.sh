#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ ! -f .env ]; then
    umask 077
    secret=$(openssl rand -hex 32)
    printf 'MEMORA_DB_PASSWORD=%s\n' "$secret" > .env
fi
MEMORA_DB_PASSWORD=$(sed -n 's/^MEMORA_DB_PASSWORD=//p' .env)
export MEMORA_DB_PASSWORD
: "${MEMORA_DB_PASSWORD:?Missing MEMORA_DB_PASSWORD in .env}"
docker compose up -d --wait
cd memora-server
mvn -B -ntp verify
exec java -jar target/memora-server-0.2.0-SNAPSHOT.jar
