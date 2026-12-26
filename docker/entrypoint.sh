#!/bin/sh
# Entry point of the lab container.
#
# 1. Prepares cgroups so a Docker engine can run *inside* this container.
# 2. Starts the web app, which in turn supervises that engine.
set -eu

mkdir -p /run/zth /home/learner/.zero-to-hero

# The lab runs its own Docker engine, which needs extra kernel permissions.
# Without --privileged the cgroup filesystem is read-only: explain instead of
# failing later with a cryptic error.
if ! mkdir -p /sys/fs/cgroup/zth-probe 2>/dev/null; then
  cat >&2 <<'EOF'

  This lab must be started with the launcher script (start.sh / start.bat),
  or with:  docker run --privileged ...

  It runs a private Docker engine inside the container, and that needs the
  --privileged flag. Your own computer's Docker is never touched.

EOF
  exit 1
fi
rmdir /sys/fs/cgroup/zth-probe 2>/dev/null || true

# cgroup v2: move our processes into a child group so that the engine can hand
# out CPU/memory controllers to the containers it starts (same trick the
# official docker:dind image uses). Doing it here, before anything else runs,
# avoids a race between the engine and the web app starting up.
if [ -f /sys/fs/cgroup/cgroup.controllers ]; then
  mkdir -p /sys/fs/cgroup/init
  xargs -rn1 < /sys/fs/cgroup/cgroup.procs > /sys/fs/cgroup/init/cgroup.procs 2>/dev/null || :
  sed -e 's/ / +/g' -e 's/^/+/' < /sys/fs/cgroup/cgroup.controllers \
    > /sys/fs/cgroup/cgroup.subtree_control 2>/dev/null || :
fi

exec node /opt/zth/app/server/index.js
