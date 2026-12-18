#!/bin/sh
# Disposable loopback-only PostgreSQL, never the Memora volume.
set -eu
cd "$(dirname "$0")/../memora-server"
MEMORA_CONNECTOR_PG_PASSWORD=$(openssl rand -hex 32)
export MEMORA_CONNECTOR_PG_PASSWORD
export POSTGRES_PASSWORD="$MEMORA_CONNECTOR_PG_PASSWORD"
image=pgvector/pgvector:1.0.0-pg17-trixie
if [ "${MEMORA_TEST_POSTGIS:-0}" = 1 ]; then image=memora/pgvector-postgis:17; fi
id=$(docker run --rm -d --pull=never -e POSTGRES_PASSWORD -e POSTGRES_USER=connector_test -e POSTGRES_DB=connector_test \
  --tmpfs /var/lib/postgresql/data -p 127.0.0.1::5432 "$image")
trap 'docker stop "$id" >/dev/null' EXIT
MEMORA_CONNECTOR_PG_PORT=$(docker port "$id" 5432/tcp | cut -d: -f2)
export MEMORA_CONNECTOR_PG_PORT
for i in $(seq 1 40); do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U connector_test -d connector_test >/dev/null; then break; fi
  sleep 1
done
mvn --no-transfer-progress -Dexec.skip=true -Dtest=ConnectorPostgresTests,MapPostgresTests test
