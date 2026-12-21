#!/usr/bin/env bash
# Games folder: parallel games_titles labels + xyz.* package prefix for Xeonjia.
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: patch-games-titles.sh <decoded-dir>}"
GAMES="$WORK/smali/com/android/launcher3/allapps/GamesNewActivity.smali"
PUBLIC="$WORK/res/values/public.xml"

[[ -f "$GAMES" ]] || { echo "Missing $GAMES" >&2; exit 1; }

MARK="flip2: games_titles"
if grep -q "$MARK" "$GAMES" 2>/dev/null; then
  echo "patch-games-titles: already applied"
  exit 0
fi

GAMES_TITLES_ARR_ID="0x7f03000b"

python3 - "$GAMES" "$PUBLIC" "$MARK" "$GAMES_TITLES_ARR_ID" <<'PY'
import sys
from pathlib import Path

games = Path(sys.argv[1])
public = Path(sys.argv[2])
mark, arr_id = sys.argv[3], sys.argv[4]

t = games.read_text(encoding="utf-8")

if ".field private mGamesTitleList:[Ljava/lang/String;" not in t:
    t = t.replace(
        ".field private mToolsShouldShowList:[Ljava/lang/String;\n",
        ".field private mToolsShouldShowList:[Ljava/lang/String;\n\n"
        ".field private mGamesTitleList:[Ljava/lang/String;\n",
        1,
    )

xyz_anchor = """    const-string v7, "org"

    invoke-virtual {v6, v7}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v7

    if-nez v7, :cond_2

    .line 209"""

xyz_patch = """    const-string v7, "org"

    invoke-virtual {v6, v7}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v7

    if-nez v7, :cond_2

    const-string v7, "xyz"

    invoke-virtual {v6, v7}, Ljava/lang/String;->startsWith(Ljava/lang/String;)Z

    move-result v7

    if-nez v7, :cond_2

    .line 209"""

if xyz_anchor not in t:
    sys.exit("patch-games-titles: xyz prefix anchor missing")
t = t.replace(xyz_anchor, xyz_patch, 1)

_LAYOUT_TYPE = '    const-string v1, "all_app_layout_type"\n'

load_anchor = (
    "    .line 181\n"
    "    :goto_0\n"
    "    invoke-virtual {p0}, Landroid/app/Activity;->getContentResolver()Landroid/content/ContentResolver;\n"
    "\n"
    "    move-result-object v0\n"
    "\n"
    + _LAYOUT_TYPE
)

load_patch = (
    "    .line 181\n"
    "    :goto_0\n"
    f"    # {mark} load\n"
    "    invoke-virtual {p0}, Landroid/app/Activity;->getResources()Landroid/content/res/Resources;\n"
    "\n"
    "    move-result-object v2\n"
    "\n"
    f"    const v3, {arr_id}\n"
    "\n"
    "    invoke-virtual {v2, v3}, Landroid/content/res/Resources;->getStringArray(I)[Ljava/lang/String;\n"
    "\n"
    "    move-result-object v2\n"
    "\n"
    "    iput-object v2, p0, Lcom/android/launcher3/allapps/GamesNewActivity;->mGamesTitleList:[Ljava/lang/String;\n"
    "\n"
    "    invoke-virtual {p0}, Landroid/app/Activity;->getContentResolver()Landroid/content/ContentResolver;\n"
    "\n"
    "    move-result-object v0\n"
    "\n"
    + _LAYOUT_TYPE
)

if load_anchor not in t:
    sys.exit("patch-games-titles: setupDate load anchor missing")
t = t.replace(load_anchor, load_patch, 1)

label_anchor = """    .line 242
    invoke-virtual {v8}, Landroid/content/pm/LauncherActivityInfo;->getLabel()Ljava/lang/CharSequence;

    move-result-object v8

    invoke-interface {v8}, Ljava/lang/CharSequence;->toString()Ljava/lang/String;

    move-result-object v8

    iput-object v8, v9, Lcom/android/launcher3/ItemInfo;->title:Ljava/lang/CharSequence;

    .line 243
    iget-object v8, p0, Lcom/android/launcher3/allapps/GamesNewActivity;->mToolsIconMap:Ljava/util/HashMap;"""

label_patch = f"""    .line 242
    # {mark} label
    iget-object v10, p0, Lcom/android/launcher3/allapps/GamesNewActivity;->mGamesTitleList:[Ljava/lang/String;

    if-eqz v10, :cond_flip2_games_label_pm

    array-length v11, v10

    if-ge v5, v11, :cond_flip2_games_label_pm

    aget-object v8, v10, v5

    goto :cond_flip2_games_label_done

    :cond_flip2_games_label_pm
    invoke-virtual {{v8}}, Landroid/content/pm/LauncherActivityInfo;->getLabel()Ljava/lang/CharSequence;

    move-result-object v8

    invoke-interface {{v8}}, Ljava/lang/CharSequence;->toString()Ljava/lang/String;

    move-result-object v8

    :cond_flip2_games_label_done
    iput-object v8, v9, Lcom/android/launcher3/ItemInfo;->title:Ljava/lang/CharSequence;

    .line 243
    iget-object v8, p0, Lcom/android/launcher3/allapps/GamesNewActivity;->mToolsIconMap:Ljava/util/HashMap;"""

if label_anchor not in t:
    sys.exit("patch-games-titles: title anchor missing")
t = t.replace(label_anchor, label_patch, 1)

# setupAppsList used v10/v11 — bump .locals if needed
if ".method private setupAppsList()V" in t:
    t = t.replace(
        ".method private setupAppsList()V\n    .locals 13",
        ".method private setupAppsList()V\n    .locals 14",
        1,
    )

if ".method private setupDate()V" in t and f"# {mark} load" in t:
    t = t.replace(
        ".method private setupDate()V\n    .locals 5",
        ".method private setupDate()V\n    .locals 6",
        1,
    )

games.write_text(t, encoding="utf-8")

if public.is_file():
    text = public.read_text(encoding="utf-8")
    if 'name="games_titles"' not in text:
        ins = f'    <public type="array" name="games_titles" id="{arr_id}" />\n'
        text = text.replace("</resources>", ins + "</resources>", 1)
        public.write_text(text, encoding="utf-8")
        print("patch-games-titles: public.xml games_titles")

print("patch-games-titles: normalized labels + xyz.* packages")
PY
