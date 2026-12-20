#!/usr/bin/env bash
# Games menu folder: GamesNewActivity + Launcher routes for games_key / "Games".
set -euo pipefail
FLIP2_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
# shellcheck source=/dev/null
source "$FLIP2_ROOT/lib/bootstrap.sh"

WORK="${1:?Usage: patch-games-folder.sh <decoded-dir>}"
ALLAPPS="$WORK/smali/com/android/launcher3/allapps"
LAUNCHER="$WORK/smali/com/android/launcher3/Launcher.smali"
MANIFEST="$WORK/AndroidManifest.xml"
PUBLIC="$WORK/res/values/public.xml"

[[ -f "$ALLAPPS/ToolsNewActivity.smali" ]] || { echo "Missing ToolsNewActivity" >&2; exit 1; }
[[ -f "$LAUNCHER" ]] || { echo "Missing Launcher.smali" >&2; exit 1; }

MARK="flip2: games folder"
if grep -q "$MARK" "$LAUNCHER" 2>/dev/null; then
  echo "patch-games-folder: already applied"
  exit 0
fi

GAMES_LIST_ID="0x7f03000a"
GAMES_KEY_ID="0x7f1000c0"
GAMES_TITLE_ID="0x7f1000c1"

python3 - "$ALLAPPS" "$LAUNCHER" "$MANIFEST" "$PUBLIC" \
  "$GAMES_LIST_ID" "$GAMES_KEY_ID" "$GAMES_TITLE_ID" "$MARK" <<'PY'
import re
import sys
from pathlib import Path

allapps = Path(sys.argv[1])
launcher = Path(sys.argv[2])
manifest = Path(sys.argv[3])
public = Path(sys.argv[4])
games_list_id, games_key_id, games_title_id, mark = sys.argv[5:9]

def sub_class_names(t: str) -> str:
    for a, b in (
        ("ToolsNewActivity", "GamesNewActivity"),
        ("ToolsRecycleAdapter", "GamesRecycleAdapter"),
    ):
        t = t.replace(a, b)
    return t

# public.xml
if public.is_file():
    text = public.read_text(encoding="utf-8")
    if 'name="games_list"' not in text:
        ins = (
            f'    <public type="array" name="games_list" id="{games_list_id}" />\n'
            f'    <public type="string" name="games_key" id="{games_key_id}" />\n'
            f'    <public type="string" name="games_title" id="{games_title_id}" />\n'
        )
        public.write_text(text.replace("</resources>", ins + "</resources>", 1), encoding="utf-8")
        print("patch-games-folder: public.xml")

for src_name in ("ToolsNewActivity.smali", "ToolsNewActivity$1.smali", "ToolsNewActivity$2.smali"):
    src = allapps / src_name
    if not src.is_file():
        continue
    dst = allapps / src_name.replace("ToolsNewActivity", "GamesNewActivity")
    t = sub_class_names(src.read_text(encoding="utf-8"))
    if src_name == "ToolsNewActivity.smali":
        t = t.replace("0x7f030005", games_list_id).replace("0x7f030006", games_list_id)
        t = re.sub(r"const v0, 0x7f1000a0", f"const v0, {games_title_id}", t, count=1)
        t = re.sub(r"const v0, 0x7f10007f", f"const v0, {games_title_id}", t, count=1)
        t = t.replace("initToolsAppIconList", "initGamesAppIconList")
    dst.write_text(t, encoding="utf-8")
    print(f"patch-games-folder: {dst.name}")

for src in sorted(allapps.glob("ToolsRecycleAdapter*.smali")):
    dst = allapps / src.name.replace("ToolsRecycleAdapter", "GamesRecycleAdapter", 1)
    if dst.is_file():
        continue
    dst.write_text(sub_class_names(src.read_text(encoding="utf-8")), encoding="utf-8")
    print(f"patch-games-folder: {dst.name}")

if manifest.is_file():
    m = manifest.read_text(encoding="utf-8")
    if "GamesNewActivity" not in m:
        act = (
            '        <activity android:exported="true" android:label="@string/games_title" '
            'android:name="com.android.launcher3.allapps.GamesNewActivity" '
            'android:theme="@style/LauncherTheme"/>\n'
        )
        tools_act = re.search(
            r"<activity\b[^>]*android:name=\"com\.android\.launcher3\.allapps\.ToolsNewActivity\"[^>]*/>",
            m,
            re.DOTALL,
        )
        if not tools_act:
            sys.exit("ToolsNewActivity manifest anchor missing")
        insert_at = tools_act.end()
        m = m[:insert_at] + "\n" + act + m[insert_at:]
        manifest.write_text(m, encoding="utf-8")
        print("patch-games-folder: manifest")

t = launcher.read_text(encoding="utf-8")

title_anchor = """    if-eqz v10, :cond_4

    .line 4545
    new-instance v10, Lcom/android/launcher3/AppInfo;

    const v12, 0x7f100034"""

title_patch = f"""    if-eqz v10, :cond_4

    # {mark} title (claro branch)
    .line 4545
    new-instance v10, Lcom/android/launcher3/AppInfo;

    const v12, 0x7f100034"""

if title_anchor not in t:
    sys.exit("Launcher title anchor missing")
t = t.replace(title_anchor, title_patch, 1)

tools_default = """    .line 4547
    :cond_4
    new-instance v10, Lcom/android/launcher3/AppInfo;

    const v12, 0x7f1000ac

    invoke-virtual {p0, v12}, Landroid/app/Activity;->getString(I)Ljava/lang/String;

    move-result-object v12

    invoke-direct {v10, v6, v12, v1}, Lcom/android/launcher3/AppInfo;-><init>(Ljava/lang/String;Ljava/lang/String;I)V"""

tools_default_patch = f"""    .line 4547
    :cond_4
    # {mark} title (literal keys; bindAllApplications is 16 regs — v14+ is p0/p1)
    const-string v10, "Games"

    invoke-virtual {{v10, v6}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v10

    if-nez v10, :cond_games_title

    const-string v10, "Tools"

    invoke-virtual {{v10, v6}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v10

    if-nez v10, :cond_tools_title

    new-instance v10, Lcom/android/launcher3/AppInfo;

    invoke-direct {{v10, v6, v6, v1}}, Lcom/android/launcher3/AppInfo;-><init>(Ljava/lang/String;Ljava/lang/String;I)V

    goto :goto_1

    :cond_games_title
    new-instance v10, Lcom/android/launcher3/AppInfo;

    const v12, {games_title_id}

    invoke-virtual {{p0, v12}}, Landroid/app/Activity;->getString(I)Ljava/lang/String;

    move-result-object v12

    invoke-direct {{v10, v6, v12, v1}}, Lcom/android/launcher3/AppInfo;-><init>(Ljava/lang/String;Ljava/lang/String;I)V

    goto :goto_1

    :cond_tools_title
    new-instance v10, Lcom/android/launcher3/AppInfo;

    const v12, 0x7f1000ac

    invoke-virtual {{p0, v12}}, Landroid/app/Activity;->getString(I)Ljava/lang/String;

    move-result-object v12

    invoke-direct {{v10, v6, v12, v1}}, Lcom/android/launcher3/AppInfo;-><init>(Ljava/lang/String;Ljava/lang/String;I)V"""

if tools_default in t:
    t = t.replace(tools_default, tools_default_patch, 1)

intent_tools = """    .line 4570
    :cond_8
    new-instance v7, Landroid/content/Intent;

    const-class v8, Lcom/android/launcher3/allapps/ToolsNewActivity;

    invoke-direct {v7, p0, v8}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V

    .line 4571
    invoke-virtual {v7, v13, v12}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    :goto_3"""

intent_patch = f"""    .line 4570
    :cond_8
    # {mark} intent
    const-string v7, "Games"

    invoke-virtual {{v7, v6}}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v7

    if-nez v7, :cond_games_intent

    new-instance v7, Landroid/content/Intent;

    const-class v8, Lcom/android/launcher3/allapps/ToolsNewActivity;

    invoke-direct {{v7, p0, v8}}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V

    .line 4571
    invoke-virtual {{v7, v13, v12}}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    goto :goto_3

    :cond_games_intent
    new-instance v7, Landroid/content/Intent;

    const-class v8, Lcom/android/launcher3/allapps/GamesNewActivity;

    invoke-direct {{v7, p0, v8}}, Landroid/content/Intent;-><init>(Landroid/content/Context;Ljava/lang/Class;)V

    invoke-virtual {{v7, v13, v12}}, Landroid/content/Intent;->putExtra(Ljava/lang/String;Ljava/lang/String;)Landroid/content/Intent;

    :goto_3"""

if intent_tools not in t:
    sys.exit("Launcher intent anchor missing")
t = t.replace(intent_tools, intent_patch, 1)

icon_anchor = """    .line 5136
    :goto_8
    iget v1, p0, Lcom/android/launcher3/Launcher;->simpleMode:I

    const v2, 0x7f1000ab"""

icon_patch = f"""    .line 5136
    :goto_8
    # {mark} icon — match stock v1/v4; leave v0=0x7f080023 for :cond_d Tools branch
    iget-object v1, p0, Lcom/android/launcher3/Launcher;->mAllAppIconMap:Ljava/util/HashMap;

    const-string v2, "Games"

    invoke-virtual {{p0}}, Landroid/app/Activity;->getResources()Landroid/content/res/Resources;

    move-result-object v4

    const v5, 0x7f080023

    invoke-virtual {{v4, v5}}, Landroid/content/res/Resources;->getDrawable(I)Landroid/graphics/drawable/Drawable;

    move-result-object v4

    invoke-virtual {{v1, v2, v4}}, Ljava/util/HashMap;->put(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;

    iget v1, p0, Lcom/android/launcher3/Launcher;->simpleMode:I

    const v2, 0x7f1000ab"""

if icon_anchor in t:
    t = t.replace(icon_anchor, icon_patch, 1)

launcher.write_text(t, encoding="utf-8")
print("patch-games-folder: Launcher.smali")
PY
