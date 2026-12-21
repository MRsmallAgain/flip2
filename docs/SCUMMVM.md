# ScummVM on Flip 2

Optional APK (`org.scummvm.scummvm`, 2026.3.0). Flip2 installs the package and configures **flip2burnMouse** SDL pointer mode. **Beneath a Steel Sky** is the default bundled game when talkie files are in the wizard push or via `flip2 scummvm push-bass`; other game trees remain manual.

## Canonical config

| File | Purpose |
|------|---------|
| [docs/templates/scummvm.ini](templates/scummvm.ini) | Versioned copy synced from device (2026-12-10, ONTK) |
| `~/scummvm-flip2/scummvm.ini` | Same content; working copy next to game zips / APK |

Device path:

`/data/data/org.scummvm.scummvm/files/scummvm.ini`

### Push from host

```bash
adb push docs/templates/scummvm.ini /sdcard/scummvm.ini
adb shell su -c "cp /sdcard/scummvm.ini /data/data/org.scummvm.scummvm/files/scummvm.ini"
```

## Game data

Copy flat (not nested `bass-cd-1.2/`) into app private storage:

| Folder | Game | Staged from |
|--------|------|-------------|
| `files/games/bass/` | Beneath a Steel Sky CD talkie (`sky.dsk`, `sky.dnr`, `sky.cpt`) | `~/scummvm-flip2/games/build/bass/` |
| `files/games/fotaq/` | Flight of the Amazon Queen | `games/build/fotaq/` |
| `files/games/drascula/` | Drascula (+ MP3 pack if used) | `games/build/drascula/` |

## Audio (Android)

**Symptom:** speech works, **music silent** → Music device was `<default>` (GM/FluidSynth without soundfont).

**Fix:** `music_driver=adlib` in `[scummvm]` and `[sky]` (verified on ONTK 2026-12-10).

Volumes in the saved template: global music/sfx/speech **192**; `[sky]` game-specific **154** for music/sfx/speech.

## Input

**One-shot on device** (restores cursor if `flip2 shattered-pd start` dropped ScummVM from `gamepad.conf`):

```bash
flip2 scummvm start
```

See [pipeline/scummvm/README.md](../pipeline/scummvm/README.md) for controls. [FLIPMOUSE-ARCADE.md](FLIPMOUSE-ARCADE.md) § ScummVM — D-pad moves cursor, OK / numpad 5 left click, numpad 0 right click.

Saved template sets `[sky] onscreen_control=false` (physical right soft + SDL pointer sufficient). Global launcher `onscreen_control=false`; enable per-game if you want verb overlays.

## Graphics (saved profile)

- Global: `scaler=supereagle`, `shader=eagle/super-eagle.glslp`, `renderer=opengl_shaders`, `scale_factor=2`, `gui_scale=133`
- `[sky]`: `orientation_games=landscape`, `touch_mode_2d_games=mouse`, per-game scaler/shader defaults

## Related

- Memory: `project-flip2-scummvm`
