#!/usr/bin/env bash
# First-boot helper on Lightsail or any single-VM Linux host (no ALB).
set -euo pipefail

INSTALL_ROOT="${FLIP2_BRIDGE_ROOT:-/opt/flip2-bridge}"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

[ "$(id -u)" -eq 0 ] || die "run with sudo"

log "Docker + compose"
if command -v dnf >/dev/null 2>&1; then
  systemctl is-active docker >/dev/null 2>&1 || {
    dnf install -y docker
    systemctl enable --now docker
  }
elif command -v apt-get >/dev/null 2>&1; then
  systemctl is-active docker >/dev/null 2>&1 || {
    apt-get update -qq
    apt-get install -y docker.io
    systemctl enable --now docker
  }
else
  die "need dnf or apt-get"
fi

if ! docker compose version 2>/dev/null; then
  mkdir -p /usr/local/lib/docker/cli-plugins
  curl -fsSL https://github.com/docker/compose/releases/download/v2.29.7/docker-compose-linux-x86_64 \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

if ! swapon --show 2>/dev/null | grep -q swapfile; then
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q swapfile /etc/fstab 2>/dev/null || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

for u in ubuntu ec2-user debian; do
  id "$u" &>/dev/null && usermod -aG docker "$u" 2>/dev/null || true
done

mkdir -p "$INSTALL_ROOT"
cd "$INSTALL_ROOT"

[ -f compose.synapse.yml ] && [ -f compose.lightsail.yml ] || {
  log "Extract flip2-bridge-kit tarball into $INSTALL_ROOT first"
  exit 1
}

if [ ! -f .env ]; then
  cp .env.example .env
  log "Edit .env — set SYNAPSE_SERVER_NAME and secrets (flip2 bridges rotate-creds on PC)"
  exit 1
fi

if [ -f images.env.example ] && [ ! -f images.env ]; then
  cp images.env.example images.env
  log "Review images.env and pin tags for production"
fi

set -a
[ -f .env ] && source .env
[ -f images.env ] && source images.env
set +a

if ! docker compose -f compose.synapse.yml --profile synapse run --rm --no-deps --entrypoint test synapse -f /data/homeserver.yaml 2>/dev/null; then
  log "Generate Synapse config (one-time; lives in Docker volume synapse-data)"
  docker compose -f compose.synapse.yml --profile synapse run --rm \
    -e SYNAPSE_SERVER_NAME="${SYNAPSE_SERVER_NAME:-bridge.flip2burn.online}" \
    synapse generate
fi

if [ -f scripts/patch-homeserver-volume.py ]; then
  log "Patch homeserver.yaml in volume"
  docker run --rm -v flip2-bridge_synapse-data:/data \
    -e SYNAPSE_REGISTRATION_SHARED_SECRET \
    -e POSTGRES_PASSWORD \
    -v "$INSTALL_ROOT/scripts/patch-homeserver-volume.py:/patch.py:ro" \
    python:3.11-alpine python3 /patch.py
fi

log "Starting Synapse + bridges + Caddy :443 (Lightsail overlay)"
docker compose \
  -f compose.synapse.yml \
  -f compose.vps.yml \
  -f compose.lightsail.yml \
  --profile synapse \
  --profile bridges \
  up -d

HOST="${SYNAPSE_SERVER_NAME:-bridge.flip2burn.online}"
log "Wait for TLS + Synapse (first start may take ~60s for Let's Encrypt)…"
sleep 15
if curl -fsS "https://${HOST}/_matrix/client/versions" -o /dev/null 2>/dev/null; then
  log "OK: https://${HOST}/_matrix/client/versions"
else
  log "Health not ready yet — check: docker compose logs caddy synapse"
  log "Ensure DNS A record points at this instance and firewall allows 80+443"
fi
if curl -fsS "https://${HOST}/_flip2/health" 2>/dev/null | grep -q '"ok":true'; then
  log "OK: https://${HOST}/_flip2/health (Chrome wizard registration)"
else
  log "WARN: _flip2/health not OK — rebuild flip2-register + Caddy (see docs/BRIDGE-LIGHTSAIL.md §7)"
fi
