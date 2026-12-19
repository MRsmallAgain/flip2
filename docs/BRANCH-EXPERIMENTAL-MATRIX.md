# feature/experimental-matrix-bridges

**Do not merge to `master` until** bridge UX, FluffyChat pin, and Companion Matrix flows are reviewed and release assets are repacked intentionally.

## What lives here (not on master)

- Wizard: unified messaging panel, `bridge-defaults.js`, desktop Matrix registration + WhatsApp QR (Phase C/D)
- Catalog: FluffyChat F-Droid pin, `flip2 catalog verify`
- Version string: `1.4.0-alpha.39-experimental-bridge` (catalog + manifest; companion pins may still reference alpha.38 until republish)

## Profiles (parity)

| Profile    | FluffyChat | Notes                                      |
|-----------|------------|--------------------------------------------|
| base      | opt-in     | Bundled Apps row; **Apply off** by default (`componentDefaults`) |
| slim      | opt-in     | Same as base (no Sherpa)                     |
| managed   | opt-in     | extends base                               |
| arcade    | opt-in     | experimental flip2burnMouse                |
| **messaging** | on       | `extends` base; **Apply pre-enabled** + bridges panel; **experimental** |
| secure    | —          | disabled                                   |

`wizard/profiles.json` and `pipeline/deploy/profiles.json` must stay **byte-identical** (enforced in `pipeline/ci/gate-profile-ids.sh`).

## Pipeline discipline (required before push)

On this branch, run and fix failures locally:

```bash
flip2 ci
flip2 catalog verify    # network; skips local-only pins
flip2 wizard pins --check
```

After **any** `wizard/catalog.json` change:

```bash
flip2 wizard pins
flip2 catalog verify --id <changed-id>   # optional spot check
```

Agents: follow [AGENT-OPERATING-DOCTRINE.md](AGENT-OPERATING-DOCTRINE.md) — promote scripts to `pipeline/`, gate with `flip2 ci`, do not ship one-off catalog edits without pins regen.

## Default homeserver

`https://bridge.flip2burn.online` — tier 2 VPS stack. See [BRIDGES-FLIP2.md](BRIDGES-FLIP2.md), [BRIDGE-FLIP2BURN-ONLINE.md](BRIDGE-FLIP2BURN-ONLINE.md).

## Merge checklist (when ready)

1. `flip2 ci` green on MR pipeline
2. `flip2 catalog verify` green (or documented skips)
3. Version on master may drop `-experimental-bridge` suffix per release policy
4. `flip2 release` / site deploy **only** after user requests — not automatic on merge
