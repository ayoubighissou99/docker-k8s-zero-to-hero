#!/usr/bin/env bash
# Verify the hands-on parts of one or more levels against a real lab.
#
#   scripts/dev/verify-level.sh docker-03            one level
#   scripts/dev/verify-level.sh k8s-02 k8s-03        several
#   scripts/dev/verify-level.sh --track docker       a whole track
#   KEEP=1 scripts/dev/verify-level.sh docker-03     leave the lab running afterwards (for debugging)
#
# It starts a throw-away lab container from the local image (zth:dev, built
# with `docker build -t zth:dev .`), mounts your working copy of the course
# and the app into it, runs app/tools/verify-course.mjs, and cleans up.
#
# A small registry cache (container "zth-mirror") is started once and shared by
# all runs, so images are downloaded from Docker Hub only the first time.
set -euo pipefail
cd "$(dirname "$0")/../.."
# Optional machine-specific settings (for example DOCKER_HOST); not committed.
[ -f scripts/dev/.env.local ] && . scripts/dev/.env.local

IMAGE=${ZTH_IMAGE:-zth:dev}
ARGS=()
TAG=""
KUBE=0
while [ $# -gt 0 ]; do
  case "$1" in
    --track) ARGS+=(--track "$2"); TAG="$2"; [ "$2" = kubernetes ] && KUBE=1; shift 2 ;;
    -v|--verbose) ARGS+=(--verbose); shift ;;
    *) ARGS+=(--level "$1"); TAG="${TAG:+$TAG-}$1"; case "$1" in k8s-*) KUBE=1 ;; esac; shift ;;
  esac
done
[ -n "$TAG" ] || { TAG=all; KUBE=1; }
NAME="zth-verify-$TAG"

docker image inspect "$IMAGE" >/dev/null 2>&1 || { echo "Build the lab image first: docker build -t $IMAGE ."; exit 2; }
# The cache and the labs sit on Docker's default network, exactly like the
# lab a learner starts, so addresses inside the lab look the same.
if ! docker inspect zth-mirror >/dev/null 2>&1; then
  docker run -d --name zth-mirror --restart unless-stopped \
    -e REGISTRY_PROXY_REMOTEURL=https://registry-1.docker.io \
    -v zth-mirror:/var/lib/registry registry:2 >/dev/null
fi
docker start zth-mirror >/dev/null 2>&1 || true
docker network connect bridge zth-mirror >/dev/null 2>&1 || true
MIRROR_IP=$(docker inspect -f '{{.NetworkSettings.Networks.bridge.IPAddress}}' zth-mirror)
[ -n "$MIRROR_IP" ] || { echo "could not find the address of the registry cache"; exit 1; }

# Labs need memory (about 0.5 GB for a Docker level, 1.5 GB with a cluster), so
# only a few may exist at the same time, whoever started them. A lab that was
# kept with KEEP=1 counts too; once it is older than 5 minutes it is removed
# as soon as somebody else needs the room.
if [ "$KUBE" = 1 ]; then POOL=kube; MAX=${ZTH_KUBE_LABS:-1}; else POOL=docker; MAX=${ZTH_DOCKER_LABS:-1}; fi
if [ "$MAX" -lt 1 ]; then
  echo "Local verification of $POOL levels is switched off on this machine (ZTH_KUBE_LABS / ZTH_DOCKER_LABS is 0)."
  echo "It runs in CI instead. Make sure 'node app/tools/validate-course.mjs' is clean and report back; do not wait or retry."
  exit 3
fi
TTL=${ZTH_KEEP_TTL:-300}
LOCK=/tmp/zth-labs.lock
STARTED=0
release() {
  if [ "$STARTED" = 1 ] && [ "${KEEP:-0}" != 1 ]; then
    docker rm -f -v "$NAME" >/dev/null 2>&1 || true
    docker volume rm "$NAME-engine" >/dev/null 2>&1 || true
  fi
}
trap release EXIT
trap 'exit 130' INT TERM

epoch() { python3 -c 'import sys,datetime; print(int(datetime.datetime.fromisoformat(sys.argv[1][:19]+"+00:00").timestamp()))' "$1" 2>/dev/null || echo 0; }
pool_of() { case "$1" in zth-verify-*k8s-*|zth-verify-kubernetes|zth-verify-all) echo kube ;; *) echo docker ;; esac; }

# How many other labs of this kind exist? Expired kept labs are removed on the way.
others() {
  local n=0 now c pid created age
  now=$(date +%s)
  for c in $(docker ps -a --filter 'name=^zth-verify-' --format '{{.Names}}'); do
    [ "$c" = "$NAME" ] && continue
    [ "$(pool_of "$c")" = "$POOL" ] || continue
    pid=$(docker inspect -f '{{index .Config.Labels "zth.pid"}}' "$c" 2>/dev/null || true)
    if [ -n "$pid" ] && [ "$pid" != "<no value>" ] && kill -0 "$pid" 2>/dev/null; then n=$((n + 1)); continue; fi
    created=$(docker inspect -f '{{.Created}}' "$c" 2>/dev/null || true)
    age=$((now - $(epoch "$created")))
    if [ "$age" -gt "$TTL" ]; then
      docker rm -f -v "$c" >/dev/null 2>&1 || true
      docker volume rm "$c-engine" >/dev/null 2>&1 || true
    else
      n=$((n + 1))
    fi
  done
  echo "$n"
}

waited=0
while :; do
  # One script at a time may count and start (the lock is a folder; a lock left
  # behind by a killed script is ignored after a minute).
  if mkdir "$LOCK" 2>/dev/null; then
    if [ "$(others)" -lt "$MAX" ]; then
      docker rm -f -v "$NAME" >/dev/null 2>&1 || true
      docker run -d --name "$NAME" --privileged \
        --label "zth.pid=$$" \
        -e ZTH_UNLOCK_ALL=1 -e ZTH_REGISTRY_MIRROR="http://$MIRROR_IP:5000" \
        -v "$NAME-engine:/var/lib/docker" \
        -v "$PWD/app/server:/opt/zth/app/server:ro" -v "$PWD/app/tools:/opt/zth/app/tools:ro" \
        -v "$PWD/course:/opt/zth/course:ro" -v "$PWD/docker/bashrc:/etc/zth/bashrc:ro" \
        "$IMAGE" >/dev/null
      STARTED=1
      rmdir "$LOCK" 2>/dev/null || true
      break
    fi
    rmdir "$LOCK" 2>/dev/null || true
  elif [ $(( $(date +%s) - $(python3 -c 'import os,sys; print(int(os.path.getmtime(sys.argv[1])))' "$LOCK" 2>/dev/null || date +%s) )) -gt 60 ]; then
    rmdir "$LOCK" 2>/dev/null || true
    continue
  fi
  [ $((waited % 60)) -eq 0 ] && echo "waiting for room: $MAX $POOL labs already exist (kept labs are removed after $((TTL / 60)) minutes)…"
  sleep 10; waited=$((waited + 10))
done

for i in $(seq 1 240); do
  docker exec "$NAME" curl -fsS http://127.0.0.1:4600/api/health 2>/dev/null | grep -q '"engine":"ready"' && break
  [ "$i" = 240 ] && { echo "the lab did not start:"; docker logs "$NAME" 2>&1 | tail -20; exit 1; }
  sleep 1
done

set +e
docker exec "$NAME" node /opt/zth/app/tools/verify-course.mjs "${ARGS[@]}"
code=$?
set -e
[ "${KEEP:-0}" = 1 ] && echo "lab left running as container $NAME (docker exec $NAME bash -lc '…'). Remove it when you are done; it is removed automatically after $((TTL / 60)) minutes if others need the room."
exit $code
