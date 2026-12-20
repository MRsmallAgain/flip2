# Xeonjia — Flip 2 portrait SDL pointer + numpad move

| | |
|---|---|
| **Package** | `xyz.deepdaikon.xeonjia` |
| **Engine** | Flutter / Flame (touch + `keyboardHandler`) |
| **Policy** | `portrait_sdl_pointer` + `portrait_sdl_pointer_dpad_passthrough` |

## Hybrid layout (shipped default)

Xeonjia needs **taps** at launch and **arrow keys** on the ice field. **`flip2 xeonjia start`** enables:

- **`portrait_sdl_pointer_packages`** — auto mouse while Xeonjia is foreground.
- **`portrait_sdl_pointer_dpad_passthrough_packages`** — **D-pad** moves the **virtual cursor**; **numpad 2/4/6/8** pass **arrow keys** to Flutter (`movePlayer`). **OK** = tap.

Diagonals are **not** in the game OSD — only four cardinal slides (use 2/4/6/8, not 1/3/7/9).

## Flip2 keypad

| Control | Action |
|---------|--------|
| **D-pad** | Move virtual pointer (menus, launch taps) |
| **Numpad 2/4/6/8** | Move on ice (arrow keys) |
| **Numpad 5** | **A** (virtual gamepad — inspect in world) |
| **OK** | Left click (menus, launch taps) |
| **Numpad 0** | Right click |
| **Soft-left / soft-right** | Scroll wheel |
| **Back** | Android Back / pause |

Use **D-pad + OK** through story and tap UI; use **numpad 2/4/6/8** on the frozen map.

Upstream keyboard map: [input_controller.dart](https://gitlab.com/smit-ai/Xeonjia/-/blob/master/lib/game/utils/input_controller.dart).

## Commands

```bash
flip2 xeonjia start
flip2 xeonjia start --apk ~/Downloads/xyz.deepdaikon.xeonjia_19.apk
flip2 xeonjia start --skip-launch
```

Requires flip2burnMouse with `portrait_sdl_pointer_dpad_passthrough_packages` support.

## Coexistence with SPD / ScummVM

`start-phone.sh` merges Xeonjia into SDL pointer + dpad passthrough only. SPD hybrid and ScummVM policies stay intact.

## Related

- [pipeline/shattered-pd/README.md](../shattered-pd/README.md)
- [pipeline/scummvm/README.md](../scummvm/README.md)
