#!/bin/sh
# A fresh single-node kind lab. This script never targets the current kubectl context.
set -eu
umask 077
cd "$(dirname "$0")/.."
fail() { printf '%s\n' "$*" >&2; exit 1; }

name=memora-day-lab
kind_bin=${KIND_BIN:-kind}
jar=${MEMORA_LAB_JAR:-memora-server/target/memora-server-0.2.1-SNAPSHOT.jar}
node='kindest/node:v1.32.11@sha256:5fc52d52a7b9574015299724bd68f183702956aa4a2116ae75a63cb574b35af8'
postgres='postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9'
[ -s "$jar" ] || fail 'Run mvn verify in memora-server first.'
command -v "$kind_bin" >/dev/null || fail 'Set KIND_BIN to a local kind executable.'
for dependency in docker kubectl openssl awk python3; do
    command -v "$dependency" >/dev/null || fail "Install $dependency first."
done

# Refuse network Docker endpoints, even when the environment overrides the active context.
case "${DOCKER_HOST:-}" in ''|unix://*) ;; *) fail 'Use a local Docker socket.' ;; esac
case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in
    unix://*) ;; *) fail 'This lab requires a local Docker context.' ;;
esac
export KIND_EXPERIMENTAL_PROVIDER=docker
unset KUBERNETES_MASTER KUBERNETES_SERVICE_HOST KUBERNETES_SERVICE_PORT
export NO_PROXY='127.0.0.1,localhost' no_proxy='127.0.0.1,localhost'
lab=$(mktemp -d "${TMPDIR:-/tmp}/memora-lab.XXXXXXXX")
export KUBECONFIG="$lab/kubeconfig"
: > "$KUBECONFIG"
tag=$(openssl rand -hex 8)
db_image="memora-day-db:$tag"
worker_image="memora-day-worker:$tag"
control=
cleanup() {
    result=$?
    trap - EXIT INT TERM
    if [ -n "$control" ]; then
        current=$(docker inspect --format '{{.Id}}' "$name-control-plane" 2>/dev/null || true)
        if [ "$current" = "$control" ]; then
            "$kind_bin" delete cluster --name "$name" --kubeconfig "$KUBECONFIG" || result=1
        else
            echo 'Cluster identity changed. Refusing automatic deletion.' >&2
            result=1
        fi
    fi
    for image in "$worker_image" "$db_image"; do
        if docker image inspect "$image" >/dev/null 2>&1; then
            docker image rm "$image" >/dev/null || result=1
        fi
    done
    rm -f "$lab/images.tar" "$lab/memora.jar" "$lab/password" "$KUBECONFIG" "$KUBECONFIG.lock"
    rmdir "$lab" || result=1
    exit "$result"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
existing=$(docker ps -a --filter "label=io.x-k8s.kind.cluster=$name" --format '{{.ID}}')
[ -z "$existing" ] || fail "A cluster named $name already exists. Leaving it untouched."
if docker inspect "$name-control-plane" >/dev/null 2>&1; then fail 'The lab node name is in use.'; fi
# Restrict the Docker build context to a temporary copy of this one artifact.
cp "$jar" "$lab/memora.jar"
docker build --provenance=false --network=none -t "$worker_image" -f docker/worker.Dockerfile "$lab"
docker image inspect "$postgres" >/dev/null 2>&1 || docker pull "$postgres"
docker tag "$postgres" "$db_image"
python3 docker/lab/export.py "$lab/images.tar" "$db_image" "$worker_image"
"$kind_bin" create cluster --name "$name" --kubeconfig "$KUBECONFIG" --image "$node" \
    --config docker/lab/kind.yaml --wait 100s
control=$(docker inspect --format '{{.Id}}' "$name-control-plane")
[ -n "$control" ] || fail 'No disposable control plane found.'
context=$(kubectl --kubeconfig="$KUBECONFIG" config current-context)
[ "$context" = "kind-$name" ] || fail 'Unexpected context.'
server=$(kubectl --kubeconfig="$KUBECONFIG" config view --minify -o 'jsonpath={.clusters[0].cluster.server}')
printf '%s\n' "$server" | grep -Eq '^https://127[.]0[.]0[.]1:[0-9]+$' || fail 'Expected a loopback API server.'
local_kube() {
    kubectl --kubeconfig="$KUBECONFIG" --context="$context" --server="$server" --namespace=default "$@"
}
echo "Using isolated $context at $server"
"$kind_bin" load image-archive --name "$name" "$lab/images.tar"
openssl rand -hex 24 | tr -d '\n' > "$lab/password"
local_kube create secret generic lab-login --from-file=password="$lab/password"
sed "s|__DB_IMAGE__|$db_image|" docker/lab/database.yaml | local_kube apply -f -
local_kube wait --for=condition=Ready pod/lab-db --timeout=90s

lab_sql() {
    local_kube exec -i lab-db -- psql -X -q -U lab -d lab -v ON_ERROR_STOP=1 "$@"
}
db=memora-server/src/main/resources/db
# Only the worker's schema is needed. PostgreSQL-only vector triggers are intentionally excluded.
cat "$db"/migration/V1__*.sql "$db"/migration/V2__*.sql "$db"/migration/V3__*.sql \
    "$db"/migration/V4__*.sql "$db"/migration/V6__*.sql "$db"/migration/V8__*.sql \
    "$db"/migration/V1[0-6]__*.sql "$db"/postgresql/V17__*.sql "$db"/migration/V18__*.sql "$db"/migration/V19__*.sql \
    docker/lab/seed.sql | lab_sql --single-transaction -f -
sed "s|__WORKER_IMAGE__|$worker_image|" docker/lab/worker.yaml | local_kube apply -f -
local_kube rollout status deployment/imports --timeout=90s

wait_until() {
    until_time=$(( $(date +%s) + 100 ))
    while [ "$(lab_sql -Atc "$1" </dev/null)" != t ]; do
        if [ "$(date +%s)" -ge "$until_time" ]; then
            local_kube get pods
            local_kube logs -l app=imports --tail=12
            fail "Timed out during $2."
        fi
        sleep 2
    done
}
sample() {
    query="SELECT count(*),extract(epoch from clock_timestamp()) FROM writes"
    start=$(lab_sql -Atc "$query" </dev/null)
    sleep 8
    end=$(lab_sql -Atc "$query" </dev/null)
    awk -v first="$start" -v last="$end" -v n="$1" 'BEGIN {
        split(first, a, "[|]"); split(last, b, "[|]");
        if (b[1] <= a[1] || b[1] >= 640 || b[2] <= a[2]) exit 1;
        printf "%s replica(s) | %d to %d notes | %.2f s | %.2f notes/s\n", n,a[1],b[1],b[2]-a[2],(b[1]-a[1])/(b[2]-a[2])
    }'
}
wait_until 'SELECT count(*)>0 FROM writes' 'worker startup'
sample 1
local_kube scale deployment/imports --replicas=2
local_kube rollout status deployment/imports --timeout=90s
wait_until 'SELECT count(DISTINCT pod)=2 FROM writes' 'second worker startup'
sample 2
wait_until 'SELECT count(*)=32 FROM text_imports WHERE state = '\''complete'\''' 'import completion'
lab_sql -f - < docker/lab/check.sql
echo 'PASS. 640 unique IDs with exact content and owners. No pending items.'
