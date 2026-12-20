#!/usr/bin/env bash
# Push Beneath a Steel Sky CD talkie into ScummVM app-private files/games/bass/.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
PKG=org.scummvm.scummvm
BASS_SRC="${FLIP2_BASS_SRC:-$HOME/scummvm-flip2/games/build/bass}"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

for f in sky.dsk sky.dnr sky.cpt; do
  [[ -f "$BASS_SRC/$f" ]] || die "missing $BASS_SRC/$f (set FLIP2_BASS_SRC)"
done

command -v adb >/dev/null || die "adb not on PATH"
adb get-state >/dev/null 2>&1 || die "adb: no authorized device"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
cp -a "$BASS_SRC"/sky.dsk "$BASS_SRC"/sky.dnr "$BASS_SRC"/sky.cpt "$TMP/"

log "stage BaSS on device (/sdcard)"
adb push "$TMP/sky.dsk" "$TMP/sky.dnr" "$TMP/sky.cpt" /sdcard/ >/dev/null

adb shell "su -c 'mkdir -p /data/data/$PKG/files/games/bass && \
  cp /sdcard/sky.dsk /sdcard/sky.dnr /sdcard/sky.cpt /data/data/$PKG/files/games/bass/ && \
  chown -R \$(stat -c %u:%g /data/data/$PKG) /data/data/$PKG/files/games/bass && \
  rm -f /sdcard/sky.dsk /sdcard/sky.dnr /sdcard/sky.cpt'"

log "Beneath a Steel Sky data at files/games/bass/ (use flip2 scummvm start --push-ini if needed)"
