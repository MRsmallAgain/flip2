#!/usr/bin/env bash
# Push SPD interface scale + camera zoom offset; cold start so prefs apply.
set -euo pipefail
PKG=com.shatteredpixel.shatteredpixeldungeon
SCALE="${1:-2}"
ZOOM="${2:-2}"
log() { echo "==> $*"; }
die() { echo "error: $*" >&2; exit 1; }

[[ "$SCALE" =~ ^[0-9]+$ ]] && [ "$SCALE" -ge 0 ] || die "usage: set-scale-phone.sh [scale 0-4] [zoom]  (default scale=2 = 2x interface, zoom=2)"
[[ "$ZOOM" =~ ^-?[0-9]+$ ]] || die "usage: zoom must be integer offset"

adb get-state >/dev/null 2>&1 || die "adb: no device"

log "Force-stop SPD (write prefs while app is dead)"
adb shell am force-stop "$PKG"
sleep 1

cat > /tmp/spd-settings.xml <<EOF
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <int name="scale" value="${SCALE}" />
    <int name="zoom" value="${ZOOM}" />
</map>
EOF
adb push /tmp/spd-settings.xml /sdcard/Download/spd-settings.xml >/dev/null

cat > /tmp/flip2-spd-prefs.sh <<SCRIPT
#!/system/bin/sh
PKG='$PKG'
PREFS='/data/data/'\$PKG'/shared_prefs/settings.xml.xml'
mkdir -p "\$(dirname "\$PREFS")"
cp /sdcard/Download/spd-settings.xml "\$PREFS"
O=\$(stat -c '%u:%g' "/data/data/\$PKG" 2>/dev/null)
[ -n "\$O" ] && chown "\$O" "\$PREFS" 2>/dev/null || true
chmod 660 "\$PREFS"
SCRIPT
adb push /tmp/flip2-spd-prefs.sh /data/local/tmp/flip2-spd-prefs.sh >/dev/null
adb shell "su -c 'sh /data/local/tmp/flip2-spd-prefs.sh'"

log "Cold start (am start -S)"
adb shell am start -S -n "$PKG/.android.AndroidLauncher" >/dev/null 2>&1

log "scale=${SCALE}, zoom=${ZOOM} applied"
