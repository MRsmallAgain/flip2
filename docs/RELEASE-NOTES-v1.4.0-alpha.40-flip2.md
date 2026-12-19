# flip2 toolkit v1.4.0-alpha.40-flip2

## Highlights

- **Shattered PD hybrid input** — Portrait SDL pointer unchanged (D-pad = cursor). Numpad routes to the virtual gamepad (`ControllerHandler`); no matrix keyboard arrow inject. Bind Wait / Inventory / Examine on the **controller** column: **0** = B, **\*** = Y, **#** = RT.
- **`pipeline/shattered-pd/`** — Light/display patches, `flip2 shattered-pd start|patch|release`, control bake-off docs.
- **Experimental Matrix bridges** — Wizard + Companion onboarding paths; see `docs/BRANCH-EXPERIMENTAL-MATRIX.md`.
- **flip2burnMouse** — Repacked in Magisk installers with hybrid SPD numpad→gamepad support.

## TCL Flip2 Manager

- **Companion v1.4.0-alpha.40** — Linux AppImage on the package mirror; catalog/pins aligned with this release.

## Verify downloads

```sh
cd pipeline/deploy/dist
sha256sum -c SHA256SUMS
```

Catalog pins: https://flip2burn.online/catalog.json
