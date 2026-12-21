#!/usr/bin/env bash
# One-shot Flip2 SPD: portrait cursor (auto mouse) + light APK + scale/zoom + launch.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG=com.shatteredpixel.shatteredpixeldungeon
GP=/data/local/flip2/gamepad.conf
SPD_SCALE="${SPD_SCALE:-2}"
SPD_ZOOM="${SPD_ZOOM:-0}"
SKIP_CONTROLS="${SKIP_CONTROLS:-0}"
SKIP_APK="${SKIP_APK:-0}"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

usage() {
  cat <<EOF
Usage: flip2 shattered-pd start [options]

Apply Flip2 portrait cursor (auto mouse while SPD focused), optional light APK,
scale/zoom prefs, controls sheet, then launch SPD.

Options:
  --scale N       Interface scale pref (default: 2 = low slider 2X on light APK)
  --zoom N        Camera zoom offset (default: 0; dungeon = defaultZoom + zoom)
  --skip-controls Do not push controls HTML
  --skip-apk      gamepad.conf + prefs only
  --conf-only     Alias for --skip-apk
  -h, --help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --scale) SPD_SCALE="${2:?}"; shift 2 ;;
    --zoom) SPD_ZOOM="${2:?}"; shift 2 ;;
    --skip-controls) SKIP_CONTROLS=1; shift ;;
    --skip-apk|--conf-only) SKIP_APK=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown option: $1" ;;
  esac
done

adb get-state >/dev/null 2>&1 || die "adb: no authorized device"
log "Device: $(adb get-serialno 2>/dev/null || true)"

log "gamepad.conf: merge portrait cursor + hybrid numpad for SPD (preserve ScummVM)"
MERGE_SH="$ROOT/pipeline/lib/gamepad-conf-merge.sh"
[[ -f "$MERGE_SH" ]] || die "missing $MERGE_SH"
adb push "$MERGE_SH" /data/local/tmp/flip2-gamepad-merge.sh >/dev/null
cat > /tmp/flip2-spd-gamepad.sh <<SCRIPT
#!/system/bin/sh
set -e
GP='$GP'
PKG='$PKG'
. /data/local/tmp/flip2-gamepad-merge.sh
strip_pkg portrait_gamepad_packages "\$PKG"
strip_pkg native_keypad_bypass_packages "\$PKG"
merge_pkg portrait_sdl_pointer_packages "\$PKG"
merge_pkg portrait_sdl_pointer_numpad_passthrough_packages "\$PKG"
ensure_flip2_gamepad_owner
SCRIPT
adb push /tmp/flip2-spd-gamepad.sh /data/local/tmp/flip2-spd-gamepad.sh >/dev/null
adb shell "su -c 'sh /data/local/tmp/flip2-spd-gamepad.sh'" || die "gamepad.conf failed"

sleep 2

if [[ "$SKIP_APK" != 1 ]]; then
  log "Installing light-patched SPD"
  "$HERE/patch-shattered-pd.sh" --uninstall
else
  log "SKIP_APK=1 — conf and prefs only"
fi

log "Force-stop SPD, then write scale=${SPD_SCALE} + zoom=${SPD_ZOOM}"
adb shell am force-stop "$PKG" 2>/dev/null || true
sleep 1

cat > /tmp/spd-settings.xml <<EOF
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <int name="scale" value="${SPD_SCALE}" />
    <int name="zoom" value="${SPD_ZOOM}" />
    <int name="version" value="932" />
    <boolean name="intro" value="false" />
</map>
EOF

adb push /tmp/spd-settings.xml /sdcard/Download/spd-settings.xml >/dev/null
cat > /tmp/flip2-spd-prefs.sh <<SCRIPT
#!/system/bin/sh
PKG='$PKG'
PREFS='/data/data/'\$PKG'/shared_prefs/settings.xml.xml'
mkdir -p "\$(dirname "\$PREFS")"
cp /sdcard/Download/spd-settings.xml "\$PREFS"
SP=\$(dirname "\$PREFS")
O=\$(stat -c '%u:%g' "/data/data/\$PKG" 2>/dev/null)
if [ -n "\$O" ]; then
  chown "\$O" "\$SP" 2>/dev/null || true
  chown "\$O" "\$PREFS" 2>/dev/null || true
fi
chmod 770 "\$SP" 2>/dev/null || true
chmod 660 "\$PREFS"
SCRIPT
adb push /tmp/flip2-spd-prefs.sh /data/local/tmp/flip2-spd-prefs.sh >/dev/null
adb shell "su -c 'sh /data/local/tmp/flip2-spd-prefs.sh'"

log "Cold start SPD (am start -S)"
adb shell am start -S -n "$PKG/.android.AndroidLauncher" >/dev/null 2>&1

log "Wait for SPD foreground, then reload mouse (portrait cursor)"
for _ in $(seq 1 25); do
  sleep 0.4
  if adb shell dumpsys activity activities 2>/dev/null | tr -d '\r' | grep -q "${PKG}/.android.AndroidLauncher"; then
    break
  fi
done
adb shell "su -c 'killall mouse 2>/dev/null || true'"
sleep 2

if [[ "$SKIP_CONTROLS" != 1 ]]; then
  START_HTML="$HERE/flip2-spd-start.html"
  [[ -f "$START_HTML" ]] || START_HTML="$HERE/flip2-spd-controls.html"
  adb push "$START_HTML" /sdcard/Download/flip2-spd-controls.html >/dev/null
  log "Controls: Download/flip2-spd-controls.html"
fi

log "Live: D-pad = cursor; numpad = virtual gamepad (movement). Bind Wait/Inv/Examine in SPD Settings → controller: 0=B, *=Y, #=RT; 5=A. scale=${SPD_SCALE}; zoom=${SPD_ZOOM}."
log "Tune: flip2 shattered-pd start --zoom N"
