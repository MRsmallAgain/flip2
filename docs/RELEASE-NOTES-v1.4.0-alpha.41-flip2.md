# flip2 toolkit v1.4.0-alpha.41-flip2

## Highlights

- **flip2burnMouse** — Power (`mtk-kpd` `KEY_POWER`) → Home while SDL/gamepad modes have keypads grabbed; `input keyevent` + uinput HOME. In-game SDL cursor tune: `SDL_PTR_MOVE_DEN` 4 (tuned vs slower `/6`). **`gamepad.conf` CSV merge** on load so duplicate `portrait_sdl_pointer_packages=` lines keep ScummVM + SPD together.
- **`flip2 scummvm start`** — Pipeline to merge ScummVM into portrait SDL pointer without dropping SPD; `pipeline/lib/gamepad-conf-merge.sh` shared with SPD start.
- **SPD `start-phone.sh`** — Merges gamepad lists (preserves ScummVM on SDL pointer).
- **Installer `emit.sh`** — Merges manifest SDL pointer package lines into one `gamepad.conf` key.

## TCL Flip2 Manager

- Catalog/manifest **1.4.0-alpha.41-flip2**; repacked installers with updated flip2burnMouse.

## Verify downloads

```sh
cd pipeline/deploy/dist
sha256sum -c SHA256SUMS
```

Catalog pins: https://flip2burn.online/catalog.json
