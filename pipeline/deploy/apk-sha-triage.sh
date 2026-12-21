#!/usr/bin/env bash
# Compare catalog pins against local trees (incoming, sources, dist) for mirror/catalog mismatches.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CATALOG="$ROOT/wizard/catalog.json"
INCOMING="$ROOT/pipeline/deploy/incoming"
SOURCES="$ROOT/pipeline/deploy/sources"
DIST="$ROOT/pipeline/deploy/dist"
MANIFEST="$ROOT/pipeline/deploy/manifest.json"

usage() {
  cat <<EOF
Usage: $(basename "$0") [CATALOG_ID ...]

Print sha256/size for catalog ids (default: patched mirror APKs with flip2burn.online url).

Helps distinguish stock F-Droid bytes vs patched vs stale S3 cache.
EOF
}

command -v jq >/dev/null || { echo "jq not found" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum not found" >&2; exit 1; }

# shellcheck source=pipeline/deploy/wizard-apk-basename.sh
source "$ROOT/pipeline/deploy/wizard-apk-basename.sh"

pin_row() {
  local p="$1" s z
  [[ -f "$p" ]] || return 1
  s="$(sha256sum "$p" | awk '{print $1}')"
  z="$(stat -c '%s' "$p")"
  printf '%s\t%s\n' "$s" "$z"
}

catalog_ids() {
  if [[ $# -gt 0 ]]; then
    printf '%s\n' "$@"
    return
  fi
  jq -r '.files[]
    | select(.url // "" | test("flip2burn\\.online/packages/"))
    | .id' "$CATALOG"
}

for id in $(catalog_ids "$@"); do
  file="$(jq -r --arg id "$id" '.files[] | select(.id==$id) | .file' "$CATALOG")"
  exp_sha="$(jq -r --arg id "$id" '.files[] | select(.id==$id) | .sha256' "$CATALOG")"
  exp_size="$(jq -r --arg id "$id" '.files[] | select(.id==$id) | .size' "$CATALOG")"
  [[ -n "$file" && "$file" != null ]] || continue

  echo "=== $id ($file)"
  echo "catalog  $exp_sha  $exp_size"

  if [[ -f "$INCOMING/$file" ]]; then
    IFS=$'\t' read -r got_sha got_size < <(pin_row "$INCOMING/$file")
    if [[ "$got_sha" == "$exp_sha" && "$got_size" == "$exp_size" ]]; then
      echo "MATCH    pipeline/deploy/incoming/$file"
    else
      echo "incoming pipeline/deploy/incoming/$file  $got_sha  $got_size"
    fi
  fi
  if [[ -f "$DIST/$file" ]]; then
    IFS=$'\t' read -r got_sha got_size < <(pin_row "$DIST/$file")
    [[ "$got_sha" == "$exp_sha" ]] && echo "MATCH    pipeline/deploy/dist/$file" || \
      echo "dist     pipeline/deploy/dist/$file  $got_sha  $got_size"
  fi
  if [[ -f "$SOURCES/$file" ]]; then
    IFS=$'\t' read -r got_sha got_size < <(pin_row "$SOURCES/$file")
    echo "sources  pipeline/deploy/sources/$file  $got_sha  $got_size"
  fi

  if [[ -f "$MANIFEST" ]]; then
    while IFS= read -r name; do
      [[ -n "$name" ]] || continue
      inc="$(wizard_apk_basename "$name" "$MANIFEST")"
      [[ -n "$inc" && -f "$INCOMING/$inc" ]] || continue
      IFS=$'\t' read -r got_sha got_size < <(pin_row "$INCOMING/$inc")
      if [[ "$got_sha" == "$exp_sha" && "$got_size" == "$exp_size" ]]; then
        echo "MATCH    pipeline/deploy/incoming/$inc (manifest component $name)"
      fi
    done < <(jq -r --arg f "$file" \
      '.components[] | select(.external.asset == $f) | .name' "$MANIFEST")
    man_sha="$(jq -r --arg f "$file" \
      '.components[] | select(.external.asset == $f) | .external.sha256 // empty' \
      "$MANIFEST" | head -1)"
    [[ -n "$man_sha" ]] && echo "manifest $man_sha"
  fi
  echo
done
