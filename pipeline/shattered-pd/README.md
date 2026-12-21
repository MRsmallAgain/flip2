# Shattered Pixel Dungeon — Flip 2 display patch

| | |
|---|---|
| **Package** | `com.shatteredpixel.shatteredpixeldungeon` |
| **F-Droid pin** | 4.0.3 / versionCode **932** |
| **Panel** | Logical **321×428** (`display_size_forced`) |

## Problem

SPD picks `defaultZoom` from how many tiles fit on screen. Portrait mode assumes a minimum viewport of **135×225** game pixels. On the Flip2 canvas that caps `maxDefaultZoom` at **2** (`min(321/135, 428/225)`), so tiles and UI look small even with the in-game zoom slider maxed for that cap.

## Patches

### Light (default): `shattered-pd-932-flip2-light.patch`

Recommended for stock-like play with **Settings → Interface → Scale** and **UI mode** visible on Flip2.

| Change | Purpose |
|--------|---------|
| Portrait mins **135×225 → 80×107** | `maxDefaultZoom` ~**4** on 321×428 (stock caps at ~**2**) |
| Force **Scale** slider visible | Stock hides Scale when `ceil(2×density) ≥ maxDefaultZoom` |
| UI mode gate **360×200 → 80×107** (settings UI only) | **UI mode** slider appears on Flip2 |
| Title **uiAlpha**, Enter **keyAction**, **DPAD_CENTER** hard bind, **`KeyEvent` click dispatch** | **OK** confirms menus without a screen tap; stock only forwards Enter click actions to `Button` listeners while rebinding |

**Does not** change full/large UI viewport constants or `SPDSettings.interfaceSize()` — switching to **large UI** can still zoom the dungeon out like stock unless you use **full** patch.

### Full: `shattered-pd-932-flip2-display.patch`

Lowers **portrait** and **full/large UI** minimum viewport sizes to **80×107**, and patches `SPDSettings.interfaceSize()` so large UI stays usable on Flip2.

| Constant | Stock | Flip2 full |
|----------|-------|------------|
| `MIN_WIDTH_P` / `MIN_WIDTH_FULL` | 135 / 360 | 80 |
| `MIN_HEIGHT_P` / `MIN_HEIGHT_FULL` | 225 / 200 | 107 |

## In-game settings (Flip2)

- **Interface → Scale**: visible on **light** and **full** builds. On the **light** APK the slider uses **zoom indices** from `ceil(2×density)` through `maxDefaultZoom` — the **low** tick is labeled **2X** and the matching pref is **`scale=2`**, not `0`. Pref **`scale=0`** is below the slider minimum and produced oversized / mismatched UI. Flip2 defaults to **`scale=2`** + **`zoom=0`**. The light patch skips the **`interfaceSize()` midpoint bump** when `scale==0` (legacy installs) and initializes the Scale slider from **`SPDSettings.scale()``.
- **Interface → UI mode**: visible on **light**; **large** is safest on **full** patch only.
- **Camera zoom**: in the dungeon, effective zoom is **`defaultZoom` (Interface Scale) + `zoom` pref**. Default **`zoom=0`** so 2X interface is not blown up; use **`--zoom 2`** if you want a wider field. Soft-left scroll adjusts camera zoom in-game.

## Commands

```bash
# Recommended one-shot: portrait cursor + light APK + scale pref 2 (low slider 2X) + zoom + launch
flip2 shattered-pd start

# Conf/prefs only (already have light APK)
flip2 shattered-pd start --skip-apk --zoom 3

# Light patch (default): build + adb install
flip2 shattered-pd patch --uninstall

# Full display patch
flip2 shattered-pd patch --uninstall --full

# Build only
flip2 shattered-pd patch --no-install

# Copy signed APK → pipeline/deploy/incoming/shattered-pixel-dungeon.apk
flip2 shattered-pd release
```

## Input (Flip2 keypad)

**Default (recommended):** `flip2 shattered-pd start` lists SPD under **`portrait_sdl_pointer_packages`** plus **`portrait_sdl_pointer_numpad_passthrough_packages`** (`manifest.json` policies). While SPD is foreground, flip2burnMouse uses **hybrid mode**: **D-pad** → virtual mouse (cursor); **numpad** → virtual gamepad (SPD’s **ControllerHandler**, not keyboard arrow inject).

| Control | Hybrid portrait cursor + gamepad |
|---------|-----------------------------------|
| **D-pad** | Move virtual pointer (menus / clicks) |
| **Numpad** 1–9 (8-way phone grid) | Left stick + hat → **movement** (controller path) |
| **Numpad 0** | **B** (`BTN_EAST`) — bind **Wait** in SPD **Settings → Bindings (controller)** |
| **Numpad 5** | **A** (`BTN_SOUTH`) — optional confirm in menus |
| **\*** | **Y** (`BTN_NORTH`) — bind **Inventory** (controller column) |
| **#** | **RT** (`BTN_TR2`) — bind **Examine** (controller column) |
| **OK** | Left click + light APK Enter/DPAD_CENTER |
| **Soft-left** | Scroll wheel → **camera zoom** (starts at **`zoom=0`** + interface scale) |
| **Soft-right** | Right click |
| **Back** | Android Back |

Light APK **keyboard** hard binds (0 / * / SPACE) still help menus; **dungeon movement** should come from controller bindings after first numpad press activates the pad.

ScummVM keeps SDL pointer only (no numpad→gamepad) — only SPD is on the numpad-passthrough list.

Do **not** put SPD on **`portrait_gamepad`** alone — that sends **physical D-pad** into the stick and removes the cursor. Hybrid keeps cursor on D-pad and gamepad on numpad only.

After changing `gamepad.conf`, flip2burnMouse reloads on poll (~1.5 s), or run `su -c killall mouse` (Magisk respawns it). `start` waits for SPD in foreground, then `killall mouse` so pointer mode applies immediately.

**Title screen:** Stock SPD disables **Enter** until a screen tap. The **light APK** forces title **uiAlpha**, **keyAction** → `LEFT_CLICK` on Play/Welcome, **KeyEvent** click dispatch, and narrow **`AndroidLauncher.dispatchKeyEvent`** (DPAD_CENTER / Enter only). With portrait cursor, **OK** also works as a pointer **click**; prefs `intro=false` skip the welcome gate.

**Alternative — D-pad purist:** For **one tile per key** without a cursor, use **`native_keypad_bypass`** instead of `portrait_sdl_pointer` (only one policy per package). See bake-off **S1** below for binding layout.

### Recommended layout (bake-off **S1 — D-pad purist**, bypass mode)

Ten bypass schemes were simulated (~160 actions). Score = 0.45·ease + 0.35·(lower travel) + 0.20·(lower clicks). **Bake-off complete** — full write-up: [control-bakeoff-results.md](control-bakeoff-results.md). **Phone graphic:** [flip2-spd-controls.html](flip2-spd-controls.html) (local) · [flip2burn.online/docs/spd-controls.html](https://flip2burn.online/docs/spd-controls.html) — default overlay **HYBRID** (shipped); dropdown includes S1–S10.

**Wizard / Arcade Apply** sets **Interface scale = 2** (low slider **2X**) and **zoom = 0** via `install.sh` (`apply_spd_prefs`). Same as `flip2 shattered-pd start` default.

| Role | Key | SPD Settings → Bindings |
|------|-----|---------------------------|
| Move | **D-pad** | default |
| Diagonal | Numpad **1 / 3 / 7 / 9** | default |
| Wait | **0** | Wait |
| Confirm | **OK** | activate / Enter |
| Inventory | **\*** | Inventory |
| Examine | **#** | Examine |
| Back | **Back** | default |

Re-run: `python3 -I control-bakeoff.py` in this directory.

**Logic gate:** In the **dungeon**, only movement + wait + bound actions; in **menus/dialogs**, D-pad changes focus and **OK** confirms; **Back** pops one layer. Do not alternate D-pad and numpad for every cardinal step (mixed **S10** baseline had highest thumb travel in the bake-off).

## Rebasing

When F-Droid bumps SPD, decode the new APK with `apktool d -f`, re-diff `PixelScene.smali` (static fields + portrait branch constants in `create()`), and rename the patch file if versionCode changes.
