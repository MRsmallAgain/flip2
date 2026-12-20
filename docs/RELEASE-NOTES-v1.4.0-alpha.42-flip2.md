# flip2 toolkit v1.4.0-alpha.42-flip2

## Highlights

- **Xeonjia hybrid controls** — `flip2 xeonjia start`: `portrait_sdl_pointer` + `portrait_sdl_pointer_dpad_passthrough_packages`. **D-pad** = virtual cursor (menus, launch taps); **numpad 2/4/6/8** = arrow keys on ice; **numpad 5** = virtual gamepad **A** (inspect); **OK** = tap. Pipeline: `pipeline/xeonjia/`.
- **flip2burnMouse** — New `portrait_sdl_pointer_dpad_passthrough_packages` policy (SPD hybrid unchanged); SDL pointer step **+33%** (`SDL_PTR_MOVE_DEN` 4 → **3**). Ships in all installer flavors.
- **`bin/flip2 xeonjia`** — Subcommand wired to `start-phone.sh`; coexists with SPD/ScummVM via `gamepad.conf` merge.

## TCL Flip2 Manager

- Catalog/manifest **1.4.0-alpha.42-flip2**; repacked installers + companion AppImage with updated flip2burnMouse.

## Verify downloads

```sh
cd pipeline/deploy/dist
sha256sum -c SHA256SUMS
```

Catalog pins: https://flip2burn.online/catalog.json
