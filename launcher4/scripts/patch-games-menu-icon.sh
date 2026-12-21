#!/usr/bin/env bash
# Point Games menu slot at allapp_games drawable (post patch-games-folder).
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: patch-games-menu-icon.sh <decoded-dir>}"
LAUNCHER="$WORK/smali/com/android/launcher3/Launcher.smali"
ALLAPP_GAMES_ID="0x7f0800b7"
TOOLS_ICON_ID="0x7f080023"

[[ -f "$LAUNCHER" ]] || { echo "Missing $LAUNCHER" >&2; exit 1; }

MARK="flip2: games menu icon"
if grep -q "$MARK" "$LAUNCHER" 2>/dev/null; then
  echo "patch-games-menu-icon: already applied"
  exit 0
fi

python3 -I - "$LAUNCHER" "$TOOLS_ICON_ID" "$ALLAPP_GAMES_ID" "$MARK" <<'PY'
import sys
from pathlib import Path

launcher = Path(sys.argv[1])
tools_id, games_id, mark = sys.argv[2], sys.argv[3], sys.argv[4]
t = launcher.read_text(encoding="utf-8")

anchor = f'''    const-string v2, "Games"

    invoke-virtual {{p0}}, Landroid/app/Activity;->getResources()Landroid/content/res/Resources;

    move-result-object v4

    const v5, {tools_id}

    invoke-virtual {{v4, v5}}, Landroid/content/res/Resources;->getDrawable(I)Landroid/graphics/drawable/Drawable;'''

if anchor not in t:
    sys.exit("patch-games-menu-icon: Games icon anchor missing")

patch = f'''    const-string v2, "Games"

    invoke-virtual {{p0}}, Landroid/app/Activity;->getResources()Landroid/content/res/Resources;

    move-result-object v4

    # {mark}
    const v5, {games_id}

    invoke-virtual {{v4, v5}}, Landroid/content/res/Resources;->getDrawable(I)Landroid/graphics/drawable/Drawable;'''

t = t.replace(anchor, patch, 1)
launcher.write_text(t, encoding="utf-8")
print("patch-games-menu-icon: Games slot → allapp_games")
PY
