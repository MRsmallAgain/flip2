#!/usr/bin/env bash
# Menu slot icon for the Games folder (allapp_games), distinct from allapp_tools.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: prepare-allapp-games-icon.sh <decoded-dir>}"
SRC="$FLIP2_ROOT/launcher4/assets/allapp_games.png"
RES="$WORK/res"
ALLAPP_GAMES_ID="0x7f0800b7"

[[ -f "$SRC" ]] || { echo "Missing $SRC" >&2; exit 1; }
[[ -d "$RES" ]] || { echo "No res in $WORK" >&2; exit 1; }

for dpi in mdpi hdpi xhdpi xxhdpi; do
  d="$RES/drawable-$dpi"
  mkdir -p "$d"
  cp "$SRC" "$d/allapp_games.png"
done

PUBLIC="$RES/values/public.xml"
if [[ -f "$PUBLIC" ]] && ! grep -q 'name="allapp_games"' "$PUBLIC"; then
  python3 -I - "$PUBLIC" "$ALLAPP_GAMES_ID" <<'PY'
import sys
from pathlib import Path

public = Path(sys.argv[1])
arr_id = sys.argv[2]
text = public.read_text(encoding="utf-8")
ins = f'    <public type="drawable" name="allapp_games" id="{arr_id}" />\n'
text = text.replace("</resources>", ins + "</resources>", 1)
public.write_text(text, encoding="utf-8")
print("prepare-allapp-games-icon: public.xml allapp_games")
PY
fi

echo "prepare-allapp-games-icon: 4 densities"
