#!/usr/bin/env bash
# Pack flip2-bridge-kit tarball for VPS/homelab deploy (no secrets).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
VERSION="${FLIP2_BRIDGE_KIT_VERSION:-1.0.0-flip2}"
OUT="${1:-$HERE/dist}"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

mkdir -p "$OUT"
STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT

NAME="flip2-bridge-kit-${VERSION}"
DEST="$STAGE/$NAME"

mkdir -p "$DEST/docs" "$DEST/caddy" "$DEST/synapse"
for f in README.md compose.vps.yml compose.synapse.yml compose.prod.yml compose.lightsail.yml \
  .env.example images.env.example bootstrap-ec2.sh bootstrap-lightsail.sh; do
  [ -f "$HERE/$f" ] || die "missing $f"
  cp "$HERE/$f" "$DEST/"
done
chmod +x "$DEST/bootstrap-ec2.sh" "$DEST/bootstrap-lightsail.sh" 2>/dev/null || true
cp "$HERE/caddy/Caddyfile" "$DEST/caddy/" 2>/dev/null || true
cp "$HERE/caddy/Caddyfile.lightsail" "$DEST/caddy/" 2>/dev/null || true
cp "$HERE/synapse/homeserver.yaml.example" "$DEST/synapse/" 2>/dev/null || true
	if [ -d "$HERE/scripts" ]; then
	  cp -r "$HERE/scripts" "$DEST/"
	fi
	if [ -d "$HERE/flip2-register" ]; then
	  cp -r "$HERE/flip2-register" "$DEST/"
	fi

cp "$ROOT/docs/BRIDGE-HOSTING.md" "$ROOT/docs/BRIDGES-FLIP2.md" \
  "$ROOT/docs/BRIDGE-FLIP2BURN-ONLINE.md" "$ROOT/docs/BRIDGE-LIGHTSAIL.md" \
  "$ROOT/docs/BRIDGE-SECURITY-UPDATES.md" "$DEST/docs/" 2>/dev/null || true

cat >"$DEST/INSTALL.md" <<'EOF'
# Flip2 bridge kit — Lightsail, VPS, or EC2

FluffyChat homeserver (public): `https://bridge.flip2burn.online` (when DNS points at your host)

## AWS Lightsail (recommended cost / simplicity)

See `docs/BRIDGE-LIGHTSAIL.md`. Extract kit to `/opt/flip2-bridge`, copy `.env`, then:

   sudo bash bootstrap-lightsail.sh

Compose: `compose.synapse.yml` + `compose.vps.yml` + `compose.lightsail.yml` (Caddy :443).

## EC2 + ALB (CloudFormation)

See `docs/BRIDGE-FLIP2BURN-ONLINE.md`. Stack `flip2burn-bridge`, then `sudo bash bootstrap-ec2.sh`
(uses `compose.prod.yml` — Caddy :8080 behind ALB).

## Generic VPS / homelab

1. Extract tarball; `cp .env.example .env` (secrets on host only).
2. Lightsail path above, or ALB path with `compose.prod.yml`, or Caddy on 443 via `compose.lightsail.yml`.
3. Register mautrix appservices (`scripts/register-bridges.sh`).
4. Chrome wizard: Bridged chat → Create chat account (needs `/_flip2/health` on bridge host).
5. Push FluffyChat Hydrate to phone via WebUSB or Flip2 Companion.
EOF

ARCHIVE="$OUT/${NAME}.tar.gz"
tar -C "$STAGE" -czf "$ARCHIVE" "$NAME"
sha256sum "$ARCHIVE" | tee "$OUT/${NAME}.sha256"
log "Packed: $ARCHIVE"
