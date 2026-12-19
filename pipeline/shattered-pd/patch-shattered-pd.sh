#!/usr/bin/env bash
# Patch Shattered Pixel Dungeon for TCL Flip 2 (321×428 logical).
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PKG="com.shatteredpixel.shatteredpixeldungeon"
EXPECTED_VERSION="4.0.3"
PATCH_LIGHT="$HERE/shattered-pd-932-flip2-light.patch"
PATCH_FULL="$HERE/shattered-pd-932-flip2-display.patch"

WORK="${WORK:-/tmp/shattered-pd-patch}"
SRC_APK=""
DO_INSTALL=1
UNINSTALL=0
FORCE=0
VARIANT="light"

die() { echo "error: $*" >&2; exit 1; }
log() { echo "==> $*"; }

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Applies Flip 2 patch to F-Droid Shattered Pixel Dungeon 4.0.3 (versionCode 932).

Options:
  --light        Portrait mins + Interface Scale/UI mode visible (default)
  --full         Full display patch (portrait + full UI mins + interfaceSize gate)
  --apk PATH     Source APK (default: download F-Droid pin or cached backup)
  --work DIR     Work directory (default: $WORK)
  --no-install   Build and sign only
  --uninstall    Uninstall $PKG first (needed for F-Droid → debug-signed patch)
  --force        Skip version check
  -h, --help     Show this help

Output: \$WORK/com.shatteredpixel.shatteredpixeldungeon_932-flip2-*-signed.apk
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --light) VARIANT="light"; shift ;;
    --full) VARIANT="full"; shift ;;
    --apk) SRC_APK="${2:-}"; [ -n "$SRC_APK" ] || die "--apk needs a path"; shift 2 ;;
    --work) WORK="${2:-}"; [ -n "$WORK" ] || die "--work needs a path"; shift 2 ;;
    --no-install) DO_INSTALL=0; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown argument: $1 (try --help)" ;;
  esac
done

case "$VARIANT" in
  light) PATCH_FILE="$PATCH_LIGHT"; APK_SUFFIX="flip2-light" ;;
  full)  PATCH_FILE="$PATCH_FULL"; APK_SUFFIX="flip2-display" ;;
  *) die "unknown variant: $VARIANT" ;;
esac

if [ -z "${JAVA_HOME:-}" ] || [ ! -x "$JAVA_HOME/bin/java" ]; then
  for cand in "$HOME/.local/opt/jdk17" /usr/lib/jvm/java-17-openjdk-amd64; do
    [ -x "$cand/bin/java" ] && JAVA_HOME="$cand" && break
  done
fi
[ -n "${JAVA_HOME:-}" ] && [ -x "$JAVA_HOME/bin/java" ] || die "Java 17 not found"
export PATH="$JAVA_HOME/bin:$PATH"

APKTOOL="${APKTOOL:-$HOME/.local/bin/apktool.jar}"
[ -f "$APKTOOL" ] || die "apktool not found at $APKTOOL"

find_build_tool() {
  local name="$1" d ver
  for d in "${ANDROID_HOME:-}/build-tools" "$HOME/.local/share/android-sdk/build-tools" "$HOME/Android/Sdk/build-tools"; do
    [ -d "$d" ] || continue
    for ver in $(ls -1 "$d" 2>/dev/null | sort -Vr); do
      [ -x "$d/$ver/$name" ] && echo "$d/$ver/$name" && return 0
    done
  done
  return 1
}
ZIPALIGN="$(find_build_tool zipalign || true)"
[ -n "$ZIPALIGN" ] || die "zipalign not found"

BACKUP="$HOME/shattered-pd-original-932.apk"
FDROID_URL="https://f-droid.org/repo/com.shatteredpixel.shatteredpixeldungeon_932.apk"

if [ -z "$SRC_APK" ]; then
  if [ -f "$BACKUP" ]; then
    SRC_APK="$BACKUP"
  else
    log "Downloading F-Droid vc 932"
    mkdir -p "$(dirname "$BACKUP")"
    curl -fsSL "$FDROID_URL" -o "$BACKUP" || die "download failed"
    SRC_APK="$BACKUP"
  fi
fi
[ -f "$SRC_APK" ] || die "APK not found: $SRC_APK"
[ -f "$PATCH_FILE" ] || die "patch not found: $PATCH_FILE"

mkdir -p "$WORK"
DEC="$WORK/dec"
rm -rf "$DEC"
log "Decoding $(basename "$SRC_APK")"
java -jar "$APKTOOL" d -f -o "$DEC" "$SRC_APK" >"$WORK/decode.log" 2>&1 \
  || die "apktool decode failed (see $WORK/decode.log)"

log "Applying Flip 2 patch ($VARIANT)"
if ! ( cd "$DEC" && patch -p0 --batch --forward < "$PATCH_FILE" ); then
  die "patch did not apply — wrong SPD version? (expected $EXPECTED_VERSION / vc 932)"
fi

log "Building"
UNSIGNED="$WORK/com.shatteredpixel.shatteredpixeldungeon_932-${APK_SUFFIX}-unsigned.apk"
java -jar "$APKTOOL" b -o "$UNSIGNED" "$DEC" >"$WORK/build.log" 2>&1 \
  || die "apktool build failed (see $WORK/build.log)"

ALIGNED="$WORK/com.shatteredpixel.shatteredpixeldungeon_932-${APK_SUFFIX}-aligned.apk"
SIGNED="$WORK/com.shatteredpixel.shatteredpixeldungeon_932-${APK_SUFFIX}-signed.apk"
"$ZIPALIGN" -p -f 4 "$UNSIGNED" "$ALIGNED"

KS="${KEYSTORE:-$HOME/.android/debug.keystore}"
KS_PASS="${KEYSTORE_PASS:-android}"
KS_ALIAS="${KEYSTORE_ALIAS:-androiddebugkey}"
if [ ! -f "$KS" ]; then
  keytool -genkeypair -keystore "$KS" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -alias "$KS_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi

APKSIGNER="$(find_build_tool apksigner || true)"
if [ -n "$APKSIGNER" ]; then
  "$APKSIGNER" sign --ks "$KS" --ks-pass "pass:$KS_PASS" --key-pass "pass:$KS_PASS" \
    --ks-key-alias "$KS_ALIAS" --out "$SIGNED" "$ALIGNED"
  "$APKSIGNER" verify "$SIGNED" >/dev/null
else
  jarsigner -keystore "$KS" -storepass "$KS_PASS" -keypass "$KS_PASS" \
    -signedjar "$SIGNED" "$ALIGNED" "$KS_ALIAS"
fi

log "Signed APK: $SIGNED"

if [ "$DO_INSTALL" -eq 1 ]; then
  adb get-state >/dev/null 2>&1 || die "no adb device (use --no-install)"
  if [ "$UNINSTALL" -eq 1 ]; then
    log "Uninstalling $PKG (app data will be lost)"
    adb uninstall "$PKG" >/dev/null 2>&1 || true
  fi
  if ! adb install -r "$SIGNED"; then
    if adb shell pm path "$PKG" >/dev/null 2>&1; then
      log "Install failed — uninstalling existing build and retrying"
      adb uninstall "$PKG" >/dev/null 2>&1 || true
      adb install -r "$SIGNED" || die "install failed after uninstall"
    else
      die "install failed"
    fi
  fi
  if [ "$VARIANT" = light ]; then
    log "Installed light patch: Interface → Scale visible; larger default zoom in mobile UI."
  else
    log "Installed full display patch. Larger default zoom + full UI on Flip2 logical 321×428."
  fi
fi
