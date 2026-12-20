#!/usr/bin/env bash
# Refresh launcher4/assets/game-icons/*.png from pipeline deploy APKs.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"
flip2_env_init
flip2_require_cmd unzip

OUT="$FLIP2_ROOT/launcher4/assets/game-icons"
DEPLOY="$FLIP2_ROOT/pipeline/deploy"
mkdir -p "$OUT"

BOUNCY="$DEPLOY/dist/com.dozingcatsoftware.bouncy_43.apk"
ASTRO="$DEPLOY/sources/com.astroloop.game_6.apk"
SCUMM="$DEPLOY/dist/scummvm.apk"
SPD="$DEPLOY/dist/shattered-pixel-dungeon.apk"
XEON="${FLIP2_XEONJIA_APK:-$HOME/Downloads/xyz.deepdaikon.xeonjia_19.apk}"

for f in "$BOUNCY" "$ASTRO" "$SCUMM" "$SPD"; do
  [[ -f "$f" ]] || { echo "Missing $f" >&2; exit 1; }
done
[[ -f "$XEON" ]] || echo "warn: Xeonjia APK missing at $XEON (skip game_icon_xeonjia)" >&2

unzip -p "$BOUNCY" res/mipmap-hdpi/icon.png >"$OUT/game_icon_bouncy.png"
unzip -p "$SPD" res/mipmap-xhdpi/ic_launcher.png >"$OUT/game_icon_spd.png"

TMP="${TMPDIR:-/tmp}/flip2-extract-icons-$$"
rm -rf "$TMP"
mkdir -p "$TMP"
export JAVA_HOME="${JAVA_HOME:-$HOME/.local/opt/jdk}"
export PATH="$JAVA_HOME/bin:$HOME/.local/bin:$PATH"
apktool d -f -s "$ASTRO" -o "$TMP/astro" >/dev/null
cp "$TMP/astro/res/mipmap-xhdpi/ic_launcher.png" "$OUT/game_icon_astro.png"
apktool d -f -s "$SCUMM" -o "$TMP/scumm" >/dev/null
cp "$TMP/scumm/res/drawable-xhdpi/ic_scummvm.png" "$OUT/game_icon_scummvm.png"
if [[ -f "$XEON" ]]; then
  apktool d -f -s "$XEON" -o "$TMP/xeon" >/dev/null
  cp "$TMP/xeon/res/mipmap-xhdpi/ic_launcher.png" "$OUT/game_icon_xeonjia.png"
fi
rm -rf "$TMP"

N=4
[[ -f "$OUT/game_icon_xeonjia.png" ]] && N=5
echo "extract-game-icons: wrote $N PNGs to $OUT"
