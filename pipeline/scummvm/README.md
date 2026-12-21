# ScummVM — Flip 2 portrait SDL pointer

| | |
|---|---|
| **Package** | `org.scummvm.scummvm` |
| **Policy** | `portrait_sdl_pointer` only (not numpad→gamepad) |

## What went wrong (lesson from SPD)

`flip2 shattered-pd start` used to **replace** `portrait_sdl_pointer_packages=` with SPD alone. flip2burnMouse reads `gamepad.conf` last-wins per key but only one line should exist; the broken script left ScummVM off the list, so ScummVM lost auto mouse while SPD kept hybrid mode.

**Fix:** `pipeline/lib/gamepad-conf-merge.sh` on device — `merge_pkg` / `strip_pkg`. SPD and ScummVM start scripts both merge into comma-separated lists.

## Cursor behavior (same engine path as SPD D-pad)

While ScummVM is foreground and listed on `portrait_sdl_pointer_packages`:

| Control | Action |
|---------|--------|
| **D-pad** | Move virtual pointer (SDL_REL, smoothed steps) |
| **Numpad 2/4/6/8 + diagonals** | Same — cursor (not gamepad) |
| **OK** / **numpad 5** | Left click (debounced) |
| **Numpad 0** | Right click |
| **Soft-left / soft-right** | Scroll wheel (zoom in launcher / cutscenes) |

SPD hybrid uses **numpad→gamepad** only when on `portrait_sdl_pointer_numpad_passthrough_packages`. ScummVM must **not** be on that list.

## Commands

```bash
# After SPD start or anytime cursor feels dead in ScummVM
flip2 scummvm start

# gamepad.conf only (no launch)
flip2 scummvm start --skip-launch

# Also push repo template scummvm.ini
flip2 scummvm start --push-ini

# Beneath a Steel Sky talkie → files/games/bass/ (default in template scummvm.ini)
flip2 scummvm push-bass
```

Reloads `mouse` via `killall mouse` (Magisk respawns) after conf write.

Wizard **Apply** with ScummVM: if `sky.dsk`, `sky.dnr`, and `sky.cpt` are in the push bundle as `incoming/`, install seeds **BaSS** and `scummvm.ini` when missing. Otherwise run **`flip2 scummvm push-bass`** after install.

## Installer defaults

`device-standards.json` seeds `portrait_sdl_pointer_packages=org.scummvm.scummvm`. Full installer `emit.sh` may append manifest lines (ScummVM + SPD). One merged line per key on device is ideal; use **start** scripts to repair drift.

## Related docs

- [docs/SCUMMVM.md](../../docs/SCUMMVM.md) — game data, `scummvm.ini`, audio
- [docs/FLIPMOUSE-ARCADE.md](../../docs/FLIPMOUSE-ARCADE.md) — SDL pointer internals
