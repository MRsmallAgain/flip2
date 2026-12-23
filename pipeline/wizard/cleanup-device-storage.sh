#!/usr/bin/env bash
# Free /data space from failed or completed wizard staging (root via adb).
# Does not wipe apps or userdata unless --trim-caches is passed.
set -euo pipefail

usage() {
  cat <<EOF
Usage: flip2 wizard cleanup-storage [--dry-run] [--trim-caches]

Phone: USB debugging authorized on this PC (adb devices shows "device").

Removes wizard staging only:
  /data/local/tmp/flip2-staging
  /data/local/flip2/incoming/*  (re-push on next Apply)

Optional --trim-caches: cmd package trim-caches on /data
EOF
}

DRY=0
TRIM=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run) DRY=1; shift ;;
    --trim-caches) TRIM=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown: $1" >&2; exit 1 ;;
  esac
done

adb_dev() { adb "${ANDROID_SERIAL:+-s "$ANDROID_SERIAL"}" "$@"; }

if ! adb devices 2>/dev/null | awk '/\tdevice$/{print $1; exit}' | grep -q .; then
  echo "No authorized adb device. On phone: Allow USB debugging." >&2
  adb devices -l >&2
  exit 2
fi

run_su() {
  [[ "$DRY" -eq 1 ]] && { echo "[dry-run] $*"; return; }
  adb_dev shell su -c "$*"
}

echo "==> before"
run_su 'df -h /data | head -2; du -sh /data/local/flip2/incoming /data/local/tmp/flip2-staging 2>/dev/null || true'

run_su 'rm -rf /data/local/tmp/flip2-staging; rm -f /data/local/flip2/incoming/* /data/local/flip2/*.apk /data/local/flip2/.sherpa-* 2>/dev/null; echo OK: wizard staging cleared'

if [[ "$TRIM" -eq 1 ]]; then
  echo "==> trim caches"
  run_su 'cmd package trim-caches 5000000000 2>/dev/null || pm trim-caches 5000000000 2>/dev/null || true'
fi

echo "==> after"
run_su 'df -h /data | head -2'
echo "==> done — Retry Push and install."
