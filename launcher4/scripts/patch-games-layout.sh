#!/usr/bin/env bash
# Games folder: games_title layouts + GamesNewActivity setContentView → new_all_app_games.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: patch-games-layout.sh <decoded-dir>}"
GAMES="$WORK/smali/com/android/launcher3/allapps/GamesNewActivity.smali"
PUBLIC="$WORK/res/values/public.xml"
OVERLAY_LAYOUT="$FLIP2_OVERLAY/res/layout"

NEW_GAMES_LAYOUT_ID="0x7f0d0055"
ALL_GAMES_LAYOUT_ID="0x7f0d0056"
OLD_TOOLS_NEW_LAYOUT="0x7f0d001f"

[[ -f "$GAMES" ]] || { echo "Missing $GAMES" >&2; exit 1; }

for name in new_all_app_games.xml all_app_games.xml; do
  [[ -f "$OVERLAY_LAYOUT/$name" ]] || { echo "Missing overlay layout $name" >&2; exit 1; }
  cp "$OVERLAY_LAYOUT/$name" "$WORK/res/layout/$name"
done

if [[ -f "$PUBLIC" ]]; then
  python3 -I - "$PUBLIC" "$NEW_GAMES_LAYOUT_ID" "$ALL_GAMES_LAYOUT_ID" <<'PY'
import sys
from pathlib import Path

public = Path(sys.argv[1])
new_id, all_id = sys.argv[2], sys.argv[3]
text = public.read_text(encoding="utf-8")
for name, lid in (("new_all_app_games", new_id), ("all_app_games", all_id)):
    if f'name="{name}"' not in text:
        text = text.replace(
            "</resources>",
            f'    <public type="layout" name="{name}" id="{lid}" />\n</resources>',
            1,
        )
public.write_text(text, encoding="utf-8")
print("patch-games-layout: public.xml layouts")
PY
fi

python3 -I - "$GAMES" "$OLD_TOOLS_NEW_LAYOUT" "$NEW_GAMES_LAYOUT_ID" <<'PY'
import sys
from pathlib import Path

games = Path(sys.argv[1])
old_id, new_id = sys.argv[2], sys.argv[3]
t = games.read_text(encoding="utf-8")
mark = "flip2: games layout"
if mark in t:
    print("patch-games-layout: GamesNewActivity already retargeted")
    sys.exit(0)
needle = f"    const p1, {old_id}\n\n    .line 67\n    invoke-virtual {{p0, p1}}, Landroid/app/Activity;->setContentView(I)V"
if needle not in t:
    sys.exit("patch-games-layout: setContentView anchor missing")
patch = f"""    # {mark}
    const p1, {new_id}

    .line 67
    invoke-virtual {{p0, p1}}, Landroid/app/Activity;->setContentView(I)V"""
t = t.replace(needle, patch, 1)
games.write_text(t, encoding="utf-8")
print("patch-games-layout: GamesNewActivity → new_all_app_games")
PY
