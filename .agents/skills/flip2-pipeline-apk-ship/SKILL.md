---
name: flip2-pipeline-apk-ship
description: Ship a rebuilt Flip2-patched APK to catalog, mirror, and wizard without sha mismatches. Use whenever the user repins shattered-pd, bouncy, scummvm, forkgram, or any flip2burn.online package; says catalog sha mismatch, wizard verify failed, arcade profile download bad hash; asks mirror and site after a patch; or copies release.sh output to incoming. Also use before site deploy when a single APK changed — do not fetch stale bytes from the live URL.
---

# Flip2 patched APK → catalog → mirror → site

Repo: `~/.local/share/flip2`. Catalog source of truth: `wizard/catalog.json`. Browser merges `wizard/pins.json` (stale pins override good catalog — always regenerate pins before deploy).

```bash
export PATH="$HOME/.local/share/flip2/bin:$PATH"
cd ~/.local/share/flip2
```

## Six pipeline rules (from ops lessons)

### 1. Site sync reads `pipeline/deploy/incoming/` first for fresh builds

`pipeline/deploy/sync-site-packages.sh` resolves local bytes in order: `dist/`, `companion/dist/`, `sources/`, **`incoming/`** (catalog basename and manifest `incoming` basename via `wizard-apk-basename.sh`), then work cache. After `pipeline/<app>/release.sh`, sync uploads the new APK without curling the old mirror URL.

```bash
bash pipeline/deploy/sync-site-packages.sh --only shattered-pd   # one id
bash pipeline/deploy/sync-site-packages.sh --dry-run           # preview
```

### 2. APK repin checklist (do in order)

| Step | Action |
|------|--------|
| a | Build/patch; run domain `release.sh` → `pipeline/deploy/incoming/<wizard-basename>.apk` |
| b | `sha256sum` + `stat -c%s` on that file |
| c | Update **`wizard/catalog.json`** (`sha256`, `size`, `url` if basename changed, bump `pinned` / `versionCode` when cutting release) |
| d | If APK is inside **installer-full/slim**: repack (`flip2 installer pack`), update catalog installer pin |
| e | If component has **`manifest.json` → `external.sha256`** (e.g. bouncy): set to same hash as catalog |
| f | `./bin/flip2 wizard pins` (or `gen-pins.sh`) |
| g | `bash pipeline/ci/gates.sh` (manifest/catalog external gate + pins drift) |
| h | AWS: `aws login` (same-device OAuth; agent STS is separate) |
| i | `bash pipeline/deploy/sync-site-packages.sh` then `bash pipeline/deploy/deploy-site.sh` |

Optional: `pipeline/wizard/gen-pipeline-js.sh` if manifest component fields changed.

### 3. Manifest `external.sha256` must match catalog

CI gate: `pipeline/ci/gate-manifest-catalog-external.sh`. Bouncy verify failed once because catalog was patched but `manifest.json` still had F-Droid/stock hash — wizard pipeline JS and internal checks disagreed with the browser catalog pin.

Fix: align `components[].external.sha256` with `catalog.json` for the same `external.asset` basename.

### 4. Post-patch device install

| Artifact | Install path |
|----------|----------------|
| Patched APK (wizard Apply) | User downloads from catalog; or `adb install -r` from `incoming/` |
| Magisk module (flip2burnMouse, etc.) | `bash pipeline/flip2burn-mouse/install.sh` (or domain install script); restart service/module |
| Full profile | installer zip via wizard, not hand-scattered APKs |

After mouse/module change: confirm with `adb shell` / wizard verify, not “committed” alone.

### 5. SHA triage (which bytes are which)

```bash
bash pipeline/deploy/apk-sha-triage.sh              # flip2burn.online catalog ids
bash pipeline/deploy/apk-sha-triage.sh bouncy shattered-pd
```

Prints catalog pin vs `incoming/`, `dist/`, `sources/`, manifest external line. Use to separate **stock F-Droid**, **patched debug-signed**, and **stale S3** (size match + wrong sha256 metadata — sync re-uploads when metadata stamp differs).

### 6. Mirror + site one-liner (after catalog/pins/gates green)

```bash
aws login   # user desktop: complete OAuth when prompted
cd ~/.local/share/flip2
bash pipeline/deploy/sync-site-packages.sh
bash pipeline/deploy/deploy-site.sh
```

`deploy-site.sh` runs `gen-pipeline-js.sh`, `gen-pins.sh`, syncs `wizard/` to S3, invalidates CloudFront. Master release cycle still includes `flip2 release` / GitLab tag when versioning — see skill `flip2-release`.

For **APK-only** hotfix without version bump: steps 2a–2h + sync + site deploy; hard-refresh wizard in browser.

## Triggers (use this skill)

- “Repin shattered-pd / bouncy / …”
- “Sha mismatch on arcade profile” / wizard WebCrypto verify fail
- “Get us to mirror and site” after a pipeline patch
- `pipeline/deploy/incoming/` has new untracked APK
- sync-site fetched mirror and BAD sha256 (fix: local incoming + re-sync, do not lower catalog pin to match stale S3)

## Files

| Path | Role |
|------|------|
| `wizard/catalog.json` | Download pins |
| `wizard/pins.json` | Generated; must match catalog |
| `pipeline/deploy/manifest.json` | Components, `external.*`, installer emit |
| `pipeline/deploy/incoming/` | Staging from `*/release.sh` (gitignored payloads) |
| `pipeline/deploy/sync-site-packages.sh` | S3 `packages/` |
| `pipeline/deploy/deploy-site.sh` | Wizard static site |
| `pipeline/deploy/apk-sha-triage.sh` | Local vs catalog diff |
| `pipeline/ci/gate-manifest-catalog-external.sh` | CI alignment |
