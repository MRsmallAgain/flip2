#!/usr/bin/env python3 -I
import os, re, shutil, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PATCH = HERE / "shattered-pd-932-flip2-light.patch"
SRC = Path.home() / "shattered-pd-original-932.apk"
WORKDIR = Path("/tmp/spd-rebuild")
APKTOOL = os.environ.get("APKTOOL", str(Path.home() / ".local/bin/apktool.jar"))

def smi(patched, rel):
    return patched / "smali" / rel

def decode_stock():
    if WORKDIR.exists():
        shutil.rmtree(WORKDIR)
    stock = WORKDIR / "stock"
    jh = os.environ.get("JAVA_HOME", str(Path.home() / ".local/opt/jdk17"))
    subprocess.run([f"{jh}/bin/java", "-jar", APKTOOL, "d", "-f", "-o", str(stock), str(SRC)], check=True, capture_output=True)
    patched = WORKDIR / "patched"
    shutil.copytree(stock, patched)
    return stock, patched

def apply_edits(patched):
    ps = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/scenes/PixelScene.smali").read_text()
    ps = ps.replace("MIN_HEIGHT_P:F = 225.0f", "MIN_HEIGHT_P:F = 107.0f")
    ps = ps.replace("MIN_WIDTH_P:F = 135.0f", "MIN_WIDTH_P:F = 80.0f")
    ps = ps.replace("0x43070000    # 135.0f", "0x42a00000    # 80.0f flip2 portrait min width")
    ps = ps.replace("0x43610000    # 225.0f", "0x42d60000    # 107.0f flip2 portrait min height")
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/scenes/PixelScene.smali").write_text(ps)
    ut = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/windows/WndSettings$UITab.smali").read_text()
    ut = ut.replace("0x43b40000    # 360.0f", "0x42a00000    # 80.0f flip2 ui gate")
    ut = ut.replace("0x43480000    # 200.0f", "0x42d60000    # 107.0f flip2 ui gate")
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/windows/WndSettings$UITab.smali").write_text(ut)
    ts = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene.smali").read_text()
    needle = "    :cond_a\n    invoke-virtual {v1}, Lcom/shatteredpixel/shatteredpixeldungeon/scenes/PixelScene;->fadeIn()V"
    if "flip2 title uiAlpha" not in ts:
        repl = """    :cond_a
    const/high16 v0, 0x3f800000    # 1.0f flip2 title uiAlpha

    invoke-static {v1, v0}, Lcom/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene;->d(Lcom/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene;F)V

    invoke-virtual {v1}, Lcom/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene;->updateFade()V

    invoke-virtual {v1}, Lcom/shatteredpixel/shatteredpixeldungeon/scenes/PixelScene;->fadeIn()V"""
        ts = ts.replace(needle, repl, 1)
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene.smali").write_text(ts)
    ws = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/windows/WndStory.smali").read_text()
    if "appearDelay" in ws:
        ws = re.sub(r"\.method public onBackPressed\(\)V\n    \.locals 2\n\n(?:    \.line \d+\n(?:    \.line \d+\n)?(?:    iget|const/4|cmpg|if-gtz).+\n)+    invoke-super", ".method public onBackPressed()V\n    .locals 2\n\n    invoke-super", ws, count=1)
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/windows/WndStory.smali").write_text(ws)
    key_action_method = """.method public keyAction()Lcom/watabou/input/GameAction;
    .locals 1

    sget-object v0, Lcom/shatteredpixel/shatteredpixeldungeon/SPDAction;->LEFT_CLICK:Lcom/watabou/input/GameAction;

    return-object v0
.end method

"""
    for rel in ("com/shatteredpixel/shatteredpixeldungeon/scenes/TitleScene$2.smali", "com/shatteredpixel/shatteredpixeldungeon/scenes/WelcomeScene$3.smali"):
        t = smi(patched, rel).read_text()
        if "keyAction" not in t:
            t = t.replace(
                "# virtual methods\n.method public onClick()V",
                "# virtual methods\n" + key_action_method + ".method public onClick()V",
                1,
            )
        smi(patched, rel).write_text(t)
    sa = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/SPDAction.smali").read_text()
    flip2_binds = """
    const/16 v0, 0x17    # flip2 dpad center -> LEFT_CLICK

    invoke-static {v0, v2}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V

    sget-object v0, Lcom/shatteredpixel/shatteredpixeldungeon/SPDAction;->WAIT:Lcom/watabou/input/GameAction;

    const/16 v1, 0x7    # KEYCODE_0 -> wait

    invoke-static {v1, v0}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V

    const/16 v0, 0x11    # KEYCODE_STAR -> inventory

    invoke-static {v0, v13}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V

    sget-object v0, Lcom/shatteredpixel/shatteredpixeldungeon/SPDAction;->EXAMINE:Lcom/watabou/input/GameAction;

    const/16 v1, 0x3e    # KEYCODE_SPACE (mouse injects # as KEY_SPACE, not POUND)

    invoke-static {v1, v0}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V

"""
    if "KEYCODE_SPACE (mouse" not in sa:
        sa = sa.replace(
            "    const/16 v1, 0x12    # KEYCODE_POUND -> examine",
            "    const/16 v1, 0x3e    # KEYCODE_SPACE (mouse injects # as KEY_SPACE, not POUND)",
        )
    if "KEYCODE_SPACE (mouse" not in sa and "flip2 dpad center" not in sa:
        if "dpad center" in sa:
            sa = sa.replace(
                "    const/16 v0, 0x17    # flip2 dpad center -> LEFT_CLICK\n\n    invoke-static {v0, v2}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V\n\n    .line 737",
                flip2_binds + "\n    .line 737",
                1,
            )
        else:
            sa = sa.replace(
                "    invoke-static {v1, v2}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V\n\n    .line 737",
                "    invoke-static {v1, v2}, Lcom/watabou/input/KeyBindings;->addHardBinding(ILcom/watabou/input/GameAction;)V\n"
                + flip2_binds
                + "\n    .line 737",
                1,
            )
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/SPDAction.smali").write_text(sa)
    ke = smi(patched, "com/watabou/input/KeyEvent.smali").read_text()
    pat = r'    sget-boolean v6, Lcom/watabou/input/KeyBindings;->bindingKey:Z\n\n    \.line \d+\n    \.line \d+\n    if-eqz v6, :cond_1\n\n    \.line \d+\n    \.line \d+\n    sget-object v6, Lcom/watabou/input/KeyEvent;->keySignal:Lcom/watabou/utils/Signal;\n\n    \.line \d+\n    \.line \d+\n    invoke-virtual \{v6, v5\}, Lcom/watabou/utils/Signal;->dispatch\(Ljava/lang/Object;\)V'
    new = "    # flip2: always dispatch click keys to Button listeners (OK/Enter)\n    sget-object v6, Lcom/watabou/input/KeyEvent;->keySignal:Lcom/watabou/utils/Signal;\n\n    invoke-virtual {v6, v5}, Lcom/watabou/utils/Signal;->dispatch(Ljava/lang/Object;)V"
    ke, n = re.subn(pat, new, ke)
    if n != 3:
        sys.exit(f"KeyEvent blocks {n}")
    smi(patched, "com/watabou/input/KeyEvent.smali").write_text(ke)
    la = smi(patched, "com/shatteredpixel/shatteredpixeldungeon/android/AndroidLauncher.smali").read_text()
    # Do not intercept every isKeyBound() key — that swallowed D-pad and broke movement.
    inject_helper = """
.method private flip2InjectOkKey(ILandroid/view/KeyEvent;)Z
    .locals 2

    const/16 v0, 0x17

    if-ne p1, v0, :flip2_check_enter

    goto :cond_try

    :flip2_check_enter
    const/16 v0, 0x42

    if-eq p1, v0, :flip2_check_0

    goto :cond_try

    :flip2_check_0
    const/16 v0, 0x7

    if-eq p1, v0, :flip2_check_star

    goto :cond_try

    :flip2_check_star
    const/16 v0, 0x11

    if-eq p1, v0, :flip2_check_pound

    goto :cond_try

    :flip2_check_pound
    const/16 v0, 0x12

    if-ne p1, v0, :cond_no

    :cond_try
    new-instance v0, Lcom/watabou/input/KeyEvent;

    invoke-virtual {p2}, Landroid/view/KeyEvent;->getAction()I

    move-result v1

    if-nez v1, :cond_up

    const/4 v1, 0x1

    goto :cond_mk

    :cond_up

    const/4 v1, 0x0

    :cond_mk
    invoke-direct {v0, p1, v1}, Lcom/watabou/input/KeyEvent;-><init>(IZ)V

    invoke-static {v0}, Lcom/watabou/input/KeyEvent;->addKeyEvent(Lcom/watabou/input/KeyEvent;)V

    const/4 p1, 0x1

    return p1

    :cond_no
    const/4 p1, 0x0

    return p1
.end method

"""
    key_methods = """
.method public dispatchKeyEvent(Landroid/view/KeyEvent;)Z
    .locals 2

    invoke-virtual {p1}, Landroid/view/KeyEvent;->getKeyCode()I

    move-result v0

    invoke-direct {p0, v0, p1}, Lcom/shatteredpixel/shatteredpixeldungeon/android/AndroidLauncher;->flip2InjectOkKey(ILandroid/view/KeyEvent;)Z

    move-result v1

    if-eqz v1, :cond_super

    const/4 v0, 0x1

    return v0

    :cond_super
    invoke-super {p0, p1}, Lp;->dispatchKeyEvent(Landroid/view/KeyEvent;)Z

    move-result v0

    return v0
.end method

"""
    anchor = ".method public onBackPressed()V\n    .locals 0\n\n    .line 1\n    return-void\n.end method\n\n"
    insert = inject_helper + key_methods
    la = re.sub(
        r"\n\.method (?:public |private )?flip2Inject(?:Bound|Ok)Key.*?>\n\.end method\n",
        "",
        la,
        flags=re.DOTALL,
    )
    la = re.sub(
        r"\n\.method public onKeyDown\(ILandroid/view/KeyEvent;\)Z\n.*?\n\.end method\n",
        "",
        la,
        count=1,
        flags=re.DOTALL,
    )
    la = re.sub(
        r"\n\.method public onKeyUp\(ILandroid/view/KeyEvent;\)Z\n.*?\n\.end method\n",
        "",
        la,
        count=1,
        flags=re.DOTALL,
    )
    la = re.sub(
        r"\n\.method public dispatchKeyEvent\(Landroid/view/KeyEvent;\)Z\n.*?\n\.end method\n",
        "",
        la,
        count=1,
        flags=re.DOTALL,
    )
    if "flip2InjectOkKey" not in la:
        la = la.replace(anchor, anchor + insert)
    smi(patched, "com/shatteredpixel/shatteredpixeldungeon/android/AndroidLauncher.smali").write_text(la)

def write_patch(stock, patched):
    parts = []
    smali_root = stock / "smali"
    for root, _, files in os.walk(smali_root):
        for f in files:
            if not f.endswith(".smali"):
                continue
            rel = os.path.relpath(os.path.join(root, f), smali_root)
            r = subprocess.run(["diff", "-u", str(smali_root / rel), str(patched / "smali" / rel)], capture_output=True, text=True)
            if r.returncode != 1:
                continue
            lines = []
            for line in r.stdout.splitlines():
                if line.startswith("--- "):
                    lines.append("--- smali/" + rel)
                elif line.startswith("+++ "):
                    lines.append("+++ smali/" + rel)
                else:
                    lines.append(line)
            parts.append("\n".join(lines) + "\n")
    PATCH.write_text("".join(parts))
    print(f"wrote {len(parts)} files {PATCH.stat().st_size} bytes")

def verify(stock):
    verify = WORKDIR / "verify"
    shutil.rmtree(verify, ignore_errors=True)
    shutil.copytree(stock, verify)
    r = subprocess.run(["patch", "-p0", "--batch", "--forward"], cwd=verify, input=PATCH.read_text(), text=True, capture_output=True)
    if r.returncode:
        print(r.stdout, r.stderr)
        sys.exit(1)
    print("verify OK")

if __name__ == "__main__":
    if not SRC.is_file():
        sys.exit("no apk")
    stock, patched = decode_stock()
    apply_edits(patched)
    write_patch(stock, patched)
    verify(stock)
