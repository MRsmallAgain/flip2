#!/usr/bin/env bash
# Flip2 Xeonjia: portrait SDL pointer (cursor + OK click — past launch "tap" gates).
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG=xyz.deepdaikon.xeonjia
LAUNCHER=xyz.deepdaikon.xeonjia/.MainActivity
GP=/data/local/flip2/gamepad.conf
SKIP_LAUNCH=0
PUSH_APK=""

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

usage() {
  cat <<EOF
Usage: flip2 xeonjia start [options]

Merge portrait SDL pointer + dpad passthrough: D-pad = cursor; numpad 2/4/6/8 = move (arrows).
Use D-pad + OK at launch; numpad 2/4/6/8 on ice in the world.

Options:
  --apk PATH      adb install -r this APK before launch
  --skip-launch   gamepad.conf + mouse reload only
  -h, --help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --apk) PUSH_APK="${2:?}"; shift 2 ;;
    --skip-launch) SKIP_LAUNCH=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: $1" ;;
  esac
done

command -v adb >/dev/null || die "adb not on PATH"
adb get-state >/dev/null 2>&1 || die "adb: no authorized device"

MERGE_SH="$ROOT/pipeline/lib/gamepad-conf-merge.sh"
[[ -f "$MERGE_SH" ]] || die "missing $MERGE_SH"

log "gamepad.conf: portrait SDL pointer for Xeonjia (preserve SPD/ScummVM policies)"
adb push "$MERGE_SH" /data/local/tmp/flip2-gamepad-merge.sh >/dev/null
cat > /tmp/flip2-xeonjia-gamepad.sh <<SCRIPT
#!/system/bin/sh
set -e
GP='$GP'
PKG='$PKG'
. /data/local/tmp/flip2-gamepad-merge.sh
strip_pkg native_keypad_bypass_packages "\$PKG"
strip_pkg portrait_sdl_pointer_numpad_passthrough_packages "\$PKG"
strip_pkg portrait_gamepad_packages "\$PKG"
merge_pkg portrait_sdl_pointer_packages "\$PKG"
merge_pkg portrait_sdl_pointer_dpad_passthrough_packages "\$PKG"
ensure_flip2_gamepad_owner
SCRIPT
adb push /tmp/flip2-xeonjia-gamepad.sh /data/local/tmp/flip2-xeonjia-gamepad.sh >/dev/null
adb shell "su -c 'sh /data/local/tmp/flip2-xeonjia-gamepad.sh'" || die "gamepad.conf failed"

if [[ -n "$PUSH_APK" ]]; then
  [[ -f "$PUSH_APK" ]] || die "missing APK: $PUSH_APK"
  log "install $PUSH_APK"
  adb install -r "$PUSH_APK"
fi

if [[ "$SKIP_LAUNCH" != 1 ]]; then
  log "launch Xeonjia + reload mouse"
  adb shell am force-stop "$PKG" 2>/dev/null || true
  sleep 0.5
  adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1 \
    || adb shell am start -n "$LAUNCHER" >/dev/null 2>&1 || true
  for _ in $(seq 1 25); do
    sleep 0.4
    if adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -q "$PKG"; then
      break
    fi
  done
fi

adb shell "su -c 'killall mouse 2>/dev/null || true'"
sleep 1

log "Live: D-pad = cursor; numpad 2/4/6/8 = move; OK = tap. See pipeline/xeonjia/README.md"
