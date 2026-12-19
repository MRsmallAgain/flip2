#!/usr/bin/env bash
# Copy signed Flip2 Shattered PD build into deploy/incoming pin for wizard/installer.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
FLIP2_ROOT="$(cd "$HERE/../.." && pwd)"

DEPLOY_APK="$FLIP2_ROOT/pipeline/deploy/incoming/shattered-pixel-dungeon.apk"
WORK="${WORK:-/tmp/shattered-pd-patch}"
VARIANT="${SPD_VARIANT:-light}"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

case "$VARIANT" in
  light) SIGNED="$WORK/com.shatteredpixel.shatteredpixeldungeon_932-flip2-light-signed.apk" ;;
  full)  SIGNED="$WORK/com.shatteredpixel.shatteredpixeldungeon_932-flip2-display-signed.apk" ;;
  *) die "unknown SPD_VARIANT: $VARIANT (light|full)" ;;
esac

if [ ! -f "$SIGNED" ]; then
  log "No signed build at $SIGNED — running patch --no-install (--$VARIANT)"
  "$HERE/patch-shattered-pd.sh" --no-install "--$VARIANT"
fi
[ -f "$SIGNED" ] || die "missing signed APK: $SIGNED"

sha="$(sha256sum "$SIGNED" | awk '{print $1}')"
size="$(stat -c '%s' "$SIGNED")"

mkdir -p "$(dirname "$DEPLOY_APK")"
cp -f "$SIGNED" "$DEPLOY_APK"
log "Deploy incoming: $DEPLOY_APK"
log "SHA-256: $sha"
log "Size: $size bytes"
log "Run pipeline/wizard/gen-pipeline-js.sh if manifest pins change."
