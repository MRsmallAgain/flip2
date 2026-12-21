#!/usr/bin/env bash
# Games folder: map games_list packages to game_icon_* drawables in initGamesAppIconList.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: patch-games-icons.sh <decoded-dir>}"
GAMES="$WORK/smali/com/android/launcher3/allapps/GamesNewActivity.smali"
[[ -f "$GAMES" ]] || { echo "Missing $GAMES" >&2; exit 1; }

MARK="flip2: games icon map"
if grep -q "$MARK" "$GAMES" 2>/dev/null; then
  echo "patch-games-icons: already applied"
  exit 0
fi

python3 - "$GAMES" "$MARK" <<'PY'
import sys
from pathlib import Path

p = Path(sys.argv[1])
mark = sys.argv[2]
t = p.read_text(encoding="utf-8")

start = t.find(".method public initGamesAppIconList()V")
if start < 0:
    sys.exit("initGamesAppIconList missing")
end = t.find(".method public onAttachedToWindow()V", start)
if end < 0:
    sys.exit("onAttachedToWindow anchor missing after initGamesAppIconList")

def map_puts() -> str:
    pairs = (
        ("com.dozingcatsoftware.bouncy", "0x7f0800b2"),
        ("com.astroloop.game", "0x7f0800b3"),
        ("org.scummvm.scummvm", "0x7f0800b4"),
        ("com.shatteredpixel.shatteredpixeldungeon", "0x7f0800b5"),
        ("xyz.deepdaikon.xeonjia", "0x7f0800b6"),
    )
    blocks = []
    for pkg, did in pairs:
        blocks.append(f"""
    iget-object v0, p0, Lcom/android/launcher3/allapps/GamesNewActivity;->mToolsIconMap:Ljava/util/HashMap;

    invoke-virtual {{p0}}, Landroid/app/Activity;->getResources()Landroid/content/res/Resources;

    move-result-object v1

    const v2, {did}

    invoke-virtual {{v1, v2}}, Landroid/content/res/Resources;->getDrawable(I)Landroid/graphics/drawable/Drawable;

    move-result-object v1

    const-string v2, "{pkg}"

    invoke-virtual {{v0, v2, v1}}, Ljava/util/HashMap;->put(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;""")
    return "\n".join(blocks)

new_method = f""".method public initGamesAppIconList()V
    .locals 4

    # {mark}
{map_puts()}
    return-void
.end method

"""

t = t[:start] + new_method + t[end:]
p.write_text(t, encoding="utf-8")
print("patch-games-icons: initGamesAppIconList (5 arcade packages)")
PY
