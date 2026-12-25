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

ADB_SERIAL="${ANDROID_SERIAL:-}"
if [[ -z "$ADB_SERIAL" ]]; then
  ADB_SERIAL="$(adb devices 2>/dev/null | awk '/\tdevice$/{print $1; exit}')"
fi
if [[ -z "$ADB_SERIAL" ]]; then
  echo "No authorized adb device. On phone: Allow USB debugging." >&2
  adb devices -l >&2
  exit 2
fi

adb_dev() { adb -s "$ADB_SERIAL" "$@"; }

run_su() {
  [[ "$DRY" -eq 1 ]] && { echo "[dry-run] $*"; return; }
  # Magisk on Flip2: `su -c` is not valid; use su 0 sh -c (same as wizard WebUSB).
  adb_dev shell su 0 sh -c "$*"
}

echo "==> before"
run_su 'df -h /data | head -2; du -sh /data/local/flip2/incoming /data/local/tmp/flip2-staging 2>/dev/null || true'

run_su 'rm -rf /data/local/tmp/flip2-staging /sdcard/Download/flip2-wizard-staging; rm -f /data/local/flip2/incoming/* /data/local/flip2/*.apk /data/local/flip2/.sherpa-* 2>/dev/null; rm -f /sdcard/Download/flip2-matrix-*.txt /sdcard/Download/flip2-matrix-login*.json /sdcard/Download/fluffychat-*.json 2>/dev/null; mkdir -p /data/local/flip2/incoming; echo OK: wizard staging cleared'

if [[ "$TRIM" -eq 1 ]]; then
  echo "==> trim caches"
  run_su 'cmd package trim-caches 5000000000 2>/dev/null || pm trim-caches 5000000000 2>/dev/null || true'
fi

echo "==> after"
run_su 'df -h /data | head -2'
echo "==> done — Retry Push and install."
