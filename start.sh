#!/usr/bin/env bash
# Docker & Kubernetes: Zero to Hero — launcher for macOS and Linux.
#
#   ./start.sh              start the course (downloads or updates it first) and open it
#   ./start.sh stop         stop it (your progress and files are kept)
#   ./start.sh update       fetch the newest version and restart
#   ./start.sh status       is it running?
#   ./start.sh logs         show the lab's own log (for troubleshooting)
#   ./start.sh build        build the lab from this folder's source instead of downloading it
#   ./start.sh reset        delete your progress, files and everything inside the lab
#   ./start.sh uninstall    remove the course from this computer completely
#
# The only thing you need installed is Docker. Everything else lives inside
# one container, "the lab", which never touches your own Docker or files.
#
# Settings (optional environment variables):
#   ZTH_PORT=4600           port of the course on your computer
#   ZTH_IMAGE=…             use another image
#   ZTH_NO_OPEN=1           do not open a window
#   ZTH_UNLOCK_ALL=1        open every level without passing exams (teachers, reviewers)
set -euo pipefail

IMAGE="${ZTH_IMAGE:-ghcr.io/ayoubighissou99/docker-k8s-zero-to-hero:latest}"
NAME="zero-to-hero"
HOME_VOLUME="zero-to-hero-home"      # your files and progress
ENGINE_VOLUME="zero-to-hero-engine"  # images and containers created inside the lab
PORT="${ZTH_PORT:-4600}"
HERE="$(cd "$(dirname "$0")" && pwd)"

if [ -t 1 ]; then B=$'\033[1m'; D=$'\033[2m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'; else B=; D=; G=; Y=; R=; N=; fi
say()  { printf '%s\n' "$*"; }
step() { printf '%s==>%s %s\n' "$B" "$N" "$*"; }
ok()   { printf '%s ok %s %s\n' "$G" "$N" "$*"; }
warn() { printf '%s  ! %s %s\n' "$Y" "$N" "$*"; }
die()  { printf '\n%s  x %s %s\n\n' "$R" "$N" "$*" >&2; exit 1; }

os() { case "$(uname -s)" in Darwin) echo mac ;; Linux) if grep -qi microsoft /proc/version 2>/dev/null; then echo wsl; else echo linux; fi ;; *) echo other ;; esac; }

need_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    say ""
    say "${B}Docker is not installed yet.${N} It is the one thing this course needs."
    say ""
    case "$(os)" in
      mac)   say "  Install Docker Desktop for Mac:  https://docs.docker.com/desktop/setup/install/mac-install/" ;;
      wsl)   say "  Install Docker Desktop for Windows and enable its WSL integration:"
             say "  https://docs.docker.com/desktop/setup/install/windows-install/" ;;
      *)     say "  Install Docker Engine:   https://docs.docker.com/engine/install/"
             say "  or Docker Desktop:       https://docs.docker.com/desktop/setup/install/linux/" ;;
    esac
    say ""
    say "Then run this script again."
    exit 1
  fi
  if docker info >/dev/null 2>&1; then return; fi
  if [ "$(os)" = mac ] && [ -d "/Applications/Docker.app" ]; then
    step "Starting Docker Desktop…"
    open -ga Docker || true
    for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && return; sleep 2; done
  fi
  local msg
  msg="$(docker info 2>&1 | tail -1)"
  case "$msg" in
    *"permission denied"*) die "Docker is installed, but your user may not use it. Add yourself to the 'docker' group (sudo usermod -aG docker \$USER, then log out and in), or run this script with sudo." ;;
    *"credential"*)        die "Docker reports a broken credential helper ($msg). Remove the \"credsStore\" line from ~/.docker/config.json and try again." ;;
    *)                     die "Docker is installed but not running. Start Docker (Docker Desktop, or 'sudo systemctl start docker') and run this script again." ;;
  esac
}

running() { [ "$(docker inspect -f '{{.State.Running}}' "$NAME" 2>/dev/null || true)" = true ]; }
exists()  { docker inspect "$NAME" >/dev/null 2>&1; }
url()     { echo "http://localhost:$(published_port)"; }
published_port() {
  local p
  p="$(docker inspect -f '{{(index (index .NetworkSettings.Ports "4600/tcp") 0).HostPort}}' "$NAME" 2>/dev/null || true)"
  echo "${p:-$PORT}"
}

fetch_image() {
  step "Getting the newest version of the course…"
  if docker pull "$IMAGE"; then
    ok "Up to date."
    return
  fi
  # Why did it fail? A broken login helper needs a different answer than "offline".
  local why
  why="$(docker pull "$IMAGE" 2>&1 || true)"
  case "$why" in
    *credential*)
      die "Docker cannot run its saved-login helper (often left behind by an earlier Docker Desktop installation). Open the file ~/.docker/config.json, delete the line that starts with \"credsStore\", and run this script again." ;;
  esac
  if docker image inspect "$IMAGE" >/dev/null 2>&1; then
    warn "Could not check for updates (offline?). Using the version already on this computer."
    return
  fi
  if [ -f "$HERE/Dockerfile" ]; then
    warn "Could not download the ready-made lab. Building it from the source in this folder instead (about 5 minutes, once)."
    build_image
  else
    die "Could not download the lab image ($IMAGE). Check your internet connection and try again."
  fi
}

build_image() {
  step "Building the lab from source…"
  docker build -t "$IMAGE" "$HERE" || die "The build failed. See the messages above."
  ok "Built."
}

start_container() {
  local port try unlock=""
  [ "${ZTH_UNLOCK_ALL:-0}" = 1 ] && unlock="-e ZTH_UNLOCK_ALL=1"
  docker rm -f "$NAME" >/dev/null 2>&1 || true
  for try in 0 1 2 3 4 5 6 7 8 9; do
    port=$((PORT + try))
    if out="$(docker run -d --name "$NAME" --hostname lab --privileged \
        -p "127.0.0.1:${port}:4600" \
        -v "$HOME_VOLUME:/home/learner" -v "$ENGINE_VOLUME:/var/lib/docker" \
        $unlock "$IMAGE" 2>&1)"; then
      [ "$try" = 0 ] || warn "Port $PORT was busy, so the course uses port $port."
      return
    fi
    docker rm -f "$NAME" >/dev/null 2>&1 || true
    case "$out" in
      *"port is already allocated"*|*"address already in use"*|*"Ports are not available"*) continue ;;
      *) die "Could not start the lab: $out" ;;
    esac
  done
  die "Ports $PORT to $((PORT + 9)) are all in use. Choose another one:  ZTH_PORT=5000 ./start.sh"
}

wait_ready() {
  step "Starting the lab…"
  local i
  for i in $(seq 1 120); do
    if ! running; then
      say ""
      docker logs "$NAME" 2>&1 | tail -15 | sed 's/^/    /'
      die "The lab stopped while starting. The lines above say why."
    fi
    if curl -fsS --max-time 2 "$(url)/api/health" 2>/dev/null | grep -q '"engine":"ready"'; then ok "The lab is ready."; return; fi
    sleep 1
  done
  die "The lab did not become ready in two minutes. Run './start.sh logs' to see what it is doing."
}

open_window() {
  local u; u="$(url)"
  [ "${ZTH_NO_OPEN:-0}" = 1 ] && return
  # Prefer a dedicated app-style window (no tabs or address bar) when a
  # Chromium-based browser is installed; otherwise use the default browser.
  case "$(os)" in
    mac)
      for app in "Google Chrome" "Microsoft Edge" "Brave Browser" "Chromium"; do
        if [ -d "/Applications/$app.app" ]; then open -na "$app" --args "--app=$u" --window-size=1500,950 >/dev/null 2>&1 && return; fi
      done
      open "$u" >/dev/null 2>&1 || true ;;
    wsl)
      (cmd.exe /c start "" "$u" >/dev/null 2>&1 || powershell.exe -NoProfile -Command "Start-Process '$u'" >/dev/null 2>&1) || true ;;
    *)
      for bin in google-chrome google-chrome-stable chromium chromium-browser microsoft-edge brave-browser; do
        if command -v "$bin" >/dev/null 2>&1; then (nohup "$bin" "--app=$u" --window-size=1500,950 >/dev/null 2>&1 &) ; return; fi
      done
      if command -v xdg-open >/dev/null 2>&1; then (xdg-open "$u" >/dev/null 2>&1 &) ; fi ;;
  esac
}

memory_hint() {
  local mem
  mem="$(docker info --format '{{.MemTotal}}' 2>/dev/null || echo 0)"
  if [ "${mem:-0}" -gt 0 ] && [ "$mem" -lt 3500000000 ]; then
    warn "Docker has only $((mem / 1000000000)) GB of memory. The Docker levels are fine; the Kubernetes levels want about 4 GB"
    say  "      (Docker Desktop → Settings → Resources → Memory)."
  fi
}

banner() {
  say ""
  say "  ${B}Docker & Kubernetes: Zero to Hero${N} is running."
  say ""
  say "  Open:   ${B}$(url)${N}"
  say "  Stop:   ./start.sh stop     ${D}(your progress and files are kept)${N}"
  say ""
}

cmd_start() {
  need_docker
  if running; then
    ok "The course is already running."
  else
    fetch_image
    start_container
    wait_ready
    memory_hint
  fi
  banner
  open_window
}

cmd_stop() {
  need_docker
  if exists; then
    step "Stopping the lab…"
    docker stop -t 30 "$NAME" >/dev/null 2>&1 || true
    docker rm "$NAME" >/dev/null 2>&1 || true
    ok "Stopped. Your progress and files are kept for next time."
  else
    ok "The course is not running."
  fi
}

confirm() {
  [ "${ZTH_YES:-0}" = 1 ] && return 0
  printf '%s [y/N] ' "$1"
  read -r answer || answer=""
  case "$answer" in y|Y|yes|YES) return 0 ;; *) say "Nothing was changed."; return 1 ;; esac
}

case "${1:-start}" in
  start|"")  cmd_start ;;
  stop)      cmd_stop ;;
  restart)   cmd_stop; cmd_start ;;
  update)    need_docker; cmd_stop; cmd_start ;;
  build)     need_docker; build_image; cmd_stop; start_container; wait_ready; banner; open_window ;;
  status)    need_docker; if running; then say "running at $(url)"; else say "not running"; fi ;;
  logs)      need_docker; docker logs --tail 80 "$NAME" 2>&1; say "${D}--- Docker engine inside the lab ---${N}"; docker exec "$NAME" tail -n 30 /var/log/dockerd.log 2>/dev/null || true ;;
  open)      need_docker; running || die "The course is not running. Start it with ./start.sh"; open_window; say "$(url)" ;;
  reset)
    need_docker
    confirm "This deletes your course progress, your files and everything inside the lab. Continue?" || exit 0
    cmd_stop
    docker volume rm "$HOME_VOLUME" "$ENGINE_VOLUME" >/dev/null 2>&1 || true
    ok "Reset. Run ./start.sh to begin again from scratch." ;;
  uninstall)
    need_docker
    confirm "This removes the course, your progress and your files from this computer. Continue?" || exit 0
    cmd_stop
    docker volume rm "$HOME_VOLUME" "$ENGINE_VOLUME" >/dev/null 2>&1 || true
    docker rmi "$IMAGE" >/dev/null 2>&1 || true
    ok "Removed. You can delete this folder too." ;;
  -h|--help|help) sed -n '2,20p' "$0" | sed 's/^# \{0,1\}//' ;;
  *) die "Unknown command '$1'. Try: ./start.sh help" ;;
esac
