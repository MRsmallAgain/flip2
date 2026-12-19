# flip2burnMouse — gesture card

Shipped module: **`flip2burnMouse`** (`flip2 flip2burn-mouse build|install`). Config: `/data/local/flip2/gamepad.conf`.

Legacy **`FlipMouse`** / **`FlipMouseArcade`** are dropped from installers and wizard payloads; `flip2 flipmouse` and `flip2 flipmouse-arcade` forward to `flip2 flip2burn-mouse`.

## Rule of thumb

| Soft key | Role |
|----------|------|
| **Left (139)** | Hold ≥1 s, then release, to toggle input mode. Star exits manual mouse and landscape cursor; it does not enter them |
| **Right (48)** | Game **R1** in landscape gamepad (tap), or **Shortcuts** when passed through — **never** a cursor toggle |

Star (522) exits manual portrait mouse and landscape cursor. A portrait SDL pointer app stays in auto-mouse while it is the foreground package.

## Modes

| Mode | When | Left soft hold ≥1 s | Right soft |
|------|------|---------------------|------------|
| **Passive** | `landscape_auto=0` and `enabled=0`, or idle | Portrait **mouse** | Shortcuts |
| **Portrait mouse** | After passive toggle (`mouse_manual`) | Back to passive | Shortcuts |
| **Portrait SDL pointer** | Portrait + foreground package in `portrait_sdl_pointer_packages` | Not a toggle. Leaving the app returns the launcher to the D-pad | Shortcuts |
| **Landscape gamepad** | Landscape + `landscape_auto=1`, or portrait app in `portrait_gamepad_packages` | **Landscape cursor** (unless blocklisted) | Tap = R1 |
| **Landscape cursor** | After gamepad toggle (landscape) | Back to gamepad | Pass through |

Short left tap in **gamepad** mode: **L1** (`BTN_TL`) pulse, not a mode change. Short left tap in portrait mouse (homescreen or an SDL pointer app) scrolls up one wheel step.

`mode_wanted()` order: `mouse_manual`, then landscape-cursor override, then the portrait SDL pointer list, then manual gamepad or `landscape_auto` in landscape, then the portrait gamepad list, then passive. Portrait SDL auto-mouse does not set `mouse_manual`.

Passive returns mute. The key already reached the app on the real node; re-injecting it on the matrix clone double-fires.

## `gamepad.conf` keys

```ini
landscape_auto=1
enabled=0
# back_short=android   # default: short keypad Back -> Android KEY_BACK in gamepad
# back_short=start     # legacy: short Back -> BTN_START; hold 2s -> real Back
# Comma-separated package names (no spaces):
# block_cursor_toggle_packages=com.dozingcatsoftware.bouncy
# portrait_gamepad_packages=com.shatteredpixel.shatteredpixeldungeon
# portrait_sdl_pointer_packages=org.scummvm.scummvm
# ime_stt_packages=org.forkgram.classic
```

| Key | Effect |
|-----|--------|
| `landscape_auto=1` | Grab keypad in landscape → virtual gamepad |
| `enabled=1` | Force gamepad even in portrait (testing) |
| `block_cursor_toggle_packages` | In **landscape gamepad** only: left-soft hold does **not** switch to landscape cursor (pinball). **Portrait mouse** from passive always works |
| `portrait_gamepad_packages` | Virtual gamepad in **portrait** with standard Up/Down/Left/Right stick mapping (not 90° CCW) |
| `portrait_sdl_pointer_packages` | Portrait software-cursor apps. Auto mouse with the SDL step profile below while that package is foreground. Does not stick after you leave |
| `native_keypad_bypass_packages` | While that app is foreground, Arcade closes matrix-keypad and mtk-kpd so it stops reading physical keys, then reattaches when you leave. For apps that need the raw keypad. Keep portrait SDL pointer packages off this list. `sync_keypad_bypass()` also refuses to detach while one of them is foreground |
| `ime_stt_packages` | Chat/messaging apps using Null Keyboard dictation. While foreground, physical **\*** (PTT) and **\#** (STT EN↔UK while listening) pass through instead of gamepad RT / mouse scroll. Set `image_policy.ime_stt` on the component in `manifest.json`; emit/first-boot write this line |
| `back_short=android` | **Landscape gamepad:** short **Back** (key 158) sends real Android Back. Long hold ≥2 s then release → `BTN_START` pulse (pause / in-game Start). Default. |
| `back_short=start` | Legacy: short Back → `BTN_START`; real Back only after ≥2 s hold |

The Magisk `service.sh` seed writes `gamepad.conf` only when the file is missing. Installing Arcade does not rewrite a live conf.

`deploy/emit.sh` and the installer write the four package-list keys from `manifest.json` `image_policy`. `emit-first-boot.sh` does the same for image and full tiers, and strips any portrait-SDL package out of a stale bypass line.

## Cursor profiles

Two profiles. Homescreen left-soft mouse was verified on ONTK (`ONTKKB9L7PEUX4Z5`) on 2026-11-15 and stays the default. The SDL profile applies only to `portrait_sdl_pointer_packages`. Tuning one must leave the other alone.

### Homescreen / manual portrait mouse

| | |
|--|--|
| How it turns on | Left soft (139) hold ≥ 1 s from passive. Sets `mouse_manual` |
| Speed | **20** default; file `/data/local/flip2/flipmouse-speed-portrait` (falls back to legacy `/data/local/flip2/flipmouse-speed`) |
| First tap | full `mouse.speed` REL |
| Repeat | **200 ms** delay, then every **50 ms** |
| OK | **Launcher4** (`com.tim.flip2.launcher4`): `input tap` at tracked cursor (pointer open, not DPAD focus). **Else:** timed `BTN_LEFT` hold (~60 ms) on the virtual mouse |
| Hover | Manual portrait: virtual mouse emits **ABS_X/ABS_Y** (0–320 × 0–427) with each REL step so Launcher4 sees pointer position; BTN_LEFT released before moves (unless drag). OK still uses `input tap` on Launcher4 |
| Star | release exits manual mouse / landscape cursor |
| Vol (mouse) | pass through to the system |

Portrait speed comes from `/data/local/flip2/flipmouse-speed-portrait` (falls back to legacy `/data/local/flip2/flipmouse-speed`, default **20**). Landscape cursor speed uses `/data/local/flip2/flipmouse-speed-landscape`. Arcade reloads both on its poll when files change; Flip 2 Companion / Manager can write them (then `killall mouse`). There is no in-game Star+Vol adjustment.

Homescreen / manual portrait mouse uses **200 ms** delay and **50 ms** repeat (`REPEAT_DELAY_MS` / `REPEAT_INTERVAL_MS` in `pipeline/flip2burn-mouse/main.c`).

### Portrait SDL pointer

Active when wanted mode is mouse and the foreground app is in `portrait_sdl_pointer_packages` (portrait only). ONTK-verified 2026-11-15 on ScummVM.

| | |
|--|--|
| Repeat step | `max(1, speed / 3)`. Speed 20 → **6** |
| First tap | half of that step. Speed 20 → **3** |
| Repeat | **80 ms** delay, then every **32 ms** |
| OK | `BTN_LEFT` press and release on the virtual mouse, muted key, **280 ms** debounce |
| After you leave | `mouse_manual` stays clear, so the launcher is a D-pad again |
| Poll | **4000 ms** while that app is foreground, otherwise **1500 ms** |
| Held direction | Skip the dumpsys poll. `select()` does not wake for an overdue poll. With no repeat deadline, sleep **50 ms** |

A 1-pixel negative half step truncates to 0 in integer division. At speed 20 the half step is 3 either sign. Leave that truncation alone.

Star release calls `mouse_deactivate()`, which clears `mouse_manual`. While the package is still foreground, `mode_wanted()` returns mouse again, so the cursor stays. BACK is passed through on the matrix clone (ScummVM uses it to skip the opening movie).

Foreground cache, once per poll: the first `ResumedActivity` / `topResumedActivity` line. If that line is empty, a non-null `mCurrentFocus` line that names a portrait SDL pointer package is the fallback. The key path reads the cache and does not call `popen`.

## Add another portrait SDL app

1. On the component in `pipeline/deploy/manifest.json`, set `image_policy.portrait_sdl_pointer` to `true`. The tier has to be one the emitter includes (`full` or `wizard` for the installer; `image` or `full` for first-boot).
2. Leave `native_keypad_bypass` unset. Bypass detaches the keypad, so Arcade cannot inject REL.
3. A new package does not need an Arcade rebuild. Add it to `portrait_sdl_pointer_packages` (comma-separated, no spaces) and the next poll picks it up, or regenerate first-boot and flash.
4. If the app binds Flip2 Null Keyboard and still needs D-pad, OK, BACK, or Star delivered to the activity, add the same package to `SDL_POINTER_PACKAGES` in `NullKeyboardService.java` and reinstall the IME. The IME does not read `gamepad.conf`. Launcher DecorView and SystemUI are `TYPE_NULL` and stay off that list.
5. Rebuild when the step profile or mode rules change (`flip2 flip2burn-mouse build`, then `install`).

## ScummVM

`org.scummvm.scummvm` is the first portrait SDL pointer package. Its launcher is a software cursor, and injected REL moves it. The in-app Direct mouse control is a touch setting; Flip2 injects a REL mouse.

In SDL pointer mode while ScummVM is foreground (portrait or landscape — same **90° CCW** numpad/D-pad rotation in landscape):

| Key | Injected action |
|-----|-----------------|
| D-pad | Move cursor |
| **Numpad 2/4/6/8** | Same as D-pad Up/Left/Right/Down (phone layout: 2 = up row) |
| **Numpad 1/3/7/9** | Diagonal cursor steps (same geometry as landscape gamepad cross) |
| **5** | **Left click** — alternate to OK under the thumb |
| **0** | **Right click** — alternate to right soft |
| OK / Enter | **Left click** (Walk / Look / Talk / select verb on icon bar) |
| Right soft (48) | **Right click** (Use in BASS; verb change in classic point-and-click) |

Canonical `scummvm.ini`: [docs/templates/scummvm.ini](templates/scummvm.ini) (also `~/scummvm-flip2/scummvm.ini`). Push, audio (`music_driver=adlib`), game paths: [SCUMMVM.md](SCUMMVM.md).

Optional `onscreen_control=true` in ini for verb/menu touch overlays; the saved profile uses `onscreen_control=false` on `[sky]` (SDL pointer + right soft).

Game data and input scaling: memory `project-flip2-scummvm`.

Apps in `portrait_sdl_pointer_packages` keep SDL pointer mode in **landscape** as well (cursor + OK click + right-soft right click). Other landscape apps still use `landscape_auto` gamepad unless you toggle landscape cursor. The blocklist is for Bouncy-style pinball only.

`flip2 flip2burn-mouse build --debug` (or `#define DEBUG` in `main.c`) logs to `/cache/FlipMouse.log`.

## Shattered Pixel Dungeon (portrait)

Set `portrait_gamepad_packages=com.shatteredpixel.shatteredpixeldungeon`. D-pad / numpad cross map to `AXIS_X`/`AXIS_Y`; **5** = `BTN_SOUTH`. Expect `mode -> 1` and `portrait_gp=1` in `/cache/FlipMouse.log` when the app is foreground.

## Landscape stick rotation

In **landscape** gamepad, D-pad and numpad use **90° CCW** mapping (phone top to your left). In **portrait gamepad** profile, mapping is **standard** (Up = −Y, etc.). The same layout helpers drive the virtual stick/hat and **landscape cursor** REL steps (`layout_for_gamepad` / `layout_for_mouse_cursor` in `main.c`); orientation flips clear held directions so a cross held across rotate cannot stick the wrong axis. Details: [landscape-gamepad README](../pipeline/landscape-gamepad/README.md).

**flip2burnMouse supersedes** legacy FlipMouse, FlipMouseArcade, and standalone **Flip2Gamepad** — only one grab daemon.

## Commands

```bash
flip2 flip2burn-mouse build
flip2 flip2burn-mouse install   # authorized adb + Magisk; removes FlipMouse / FlipMouseArcade dirs
flip2 flip2burn-mouse status
flip2 flip2burn-mouse rollback
```

Log: `/cache/FlipMouse.log` (path kept for compatibility).

## Related

- [SHERPA-STT.md](SHERPA-STT.md) — `ime_stt_packages` chat apps and hold-* / # dictation
- [pipeline/flip2burn-mouse/main.c](../pipeline/flip2burn-mouse/main.c) — gesture implementation (vendored from TylerBoni/FlipMouse)
