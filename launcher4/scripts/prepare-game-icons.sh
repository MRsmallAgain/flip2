#!/usr/bin/env bash
# Copy arcade launcher PNGs into decoded APK res/ and register in public.xml.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: prepare-game-icons.sh <decoded-dir>}"
ASSETS="$FLIP2_ROOT/launcher4/assets/game-icons"
RES="$WORK/res"

[[ -d "$RES" ]] || { echo "No res in $WORK" >&2; exit 1; }

for name in game_icon_bouncy game_icon_astro game_icon_scummvm game_icon_spd game_icon_xeonjia; do
  src="$ASSETS/$name.png"
  [[ -f "$src" ]] || { echo "Missing $src (run scripts/extract-game-icons.sh)" >&2; exit 1; }
  for dpi in mdpi hdpi xhdpi xxhdpi; do
    d="$RES/drawable-$dpi"
    mkdir -p "$d"
    cp "$src" "$d/$name.png"
  done
done

PUBLIC="$RES/values/public.xml"
if [[ -f "$PUBLIC" ]]; then
  python3 - "$PUBLIC" <<'PY'
import sys
from pathlib import Path

public = Path(sys.argv[1])
text = public.read_text(encoding="utf-8")
entries = [
    ("game_icon_bouncy", "0x7f0800b2"),
    ("game_icon_astro", "0x7f0800b3"),
    ("game_icon_scummvm", "0x7f0800b4"),
    ("game_icon_spd", "0x7f0800b5"),
    ("game_icon_xeonjia", "0x7f0800b6"),
]
ins = []
for name, did in entries:
    if f'name="{name}"' not in text:
        ins.append(f'    <public type="drawable" name="{name}" id="{did}" />\n')
if ins:
    text = text.replace("</resources>", "".join(ins) + "</resources>", 1)
    public.write_text(text, encoding="utf-8")
    print("prepare-game-icons: public.xml +" + str(len(ins)))
PY
fi

echo "prepare-game-icons: 5 drawables × 4 densities"
