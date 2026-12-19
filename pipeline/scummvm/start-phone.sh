#!/usr/bin/env bash
# Flip2 ScummVM: portrait SDL pointer (same path as SPD D-pad cursor — no numpad gamepad).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG=org.scummvm.scummvm
LAUNCHER=org.scummvm.scummvm/.SCUMMVMActivity
GP=/data/local/flip2/gamepad.conf
SKIP_LAUNCH=0
PUSH_INI=0

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

usage() {
  cat <<EOF
Usage: flip2 scummvm start [options]

Ensures $PKG stays on portrait_sdl_pointer_packages (merged with other apps).
Does not enable portrait_sdl_pointer_numpad_passthrough (numpad moves cursor).

Options:
  --push-ini      Push docs/templates/scummvm.ini into app private files
  --skip-launch   gamepad.conf + mouse reload only
  -h, --help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --push-ini) PUSH_INI=1; shift ;;
    --skip-launch) SKIP_LAUNCH=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: $1" ;;
  esac
done

command -v adb >/dev/null || die "adb not on PATH"
adb get-state >/dev/null 2>&1 || die "adb: no authorized device"

MERGE_SH="$ROOT/pipeline/lib/gamepad-conf-merge.sh"
[[ -f "$MERGE_SH" ]] || die "missing $MERGE_SH"

log "gamepad.conf: merge portrait SDL pointer for ScummVM (preserve SPD etc.)"
adb push "$MERGE_SH" /data/local/tmp/flip2-gamepad-merge.sh >/dev/null
cat > /tmp/flip2-scummvm-gamepad.sh <<SCRIPT
#!/system/bin/sh
set -e
GP='$GP'
PKG='$PKG'
. /data/local/tmp/flip2-gamepad-merge.sh
strip_pkg portrait_sdl_pointer_numpad_passthrough_packages "\$PKG"
strip_pkg portrait_gamepad_packages "\$PKG"
strip_pkg native_keypad_bypass_packages "\$PKG"
merge_pkg portrait_sdl_pointer_packages "\$PKG"
ensure_flip2_gamepad_owner
SCRIPT
adb push /tmp/flip2-scummvm-gamepad.sh /data/local/tmp/flip2-scummvm-gamepad.sh >/dev/null
adb shell "su -c 'sh /data/local/tmp/flip2-scummvm-gamepad.sh'" || die "gamepad.conf failed"

if [[ "$PUSH_INI" == 1 ]]; then
  INI="$ROOT/docs/templates/scummvm.ini"
  [[ -f "$INI" ]] || die "missing $INI"
  log "push scummvm.ini"
  adb push "$INI" /sdcard/scummvm.ini >/dev/null
  adb shell "su -c 'mkdir -p /data/data/$PKG/files && cp /sdcard/scummvm.ini /data/data/$PKG/files/scummvm.ini'"
fi

if [[ "$SKIP_LAUNCH" != 1 ]]; then
  log "launch ScummVM + reload mouse"
  adb shell am start -n "$LAUNCHER" >/dev/null 2>&1 || true
  for _ in $(seq 1 25); do
    sleep 0.4
    if adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -q "$PKG"; then
      break
    fi
  done
fi

adb shell "su -c 'killall mouse 2>/dev/null || true'"
sleep 1

log "Live: D-pad + numpad 2/4/6/8 = cursor; OK / numpad 5 = click; 0 = right click."
log "See pipeline/scummvm/README.md"
