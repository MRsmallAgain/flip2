#!/usr/bin/env bash
# manifest.json external.sha256 must match wizard/catalog.json when the asset basename aligns.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CATALOG="$ROOT/wizard/catalog.json"
MANIFEST="$ROOT/pipeline/deploy/manifest.json"

[[ -f "$CATALOG" && -f "$MANIFEST" ]] || { echo "missing catalog or manifest" >&2; exit 1; }

fail=0
while IFS=$'\t' read -r name asset man_sha; do
  [[ -n "$asset" && -n "$man_sha" ]] || continue
  cat_sha="$(jq -r --arg f "$asset" '.files[] | select(.file == $f) | .sha256 // empty' "$CATALOG")"
  [[ -z "$cat_sha" ]] && continue
  if [[ "$man_sha" != "$cat_sha" ]]; then
    echo "FAIL  $name: manifest external.sha256 != catalog ($asset)" >&2
    echo "      manifest=$man_sha" >&2
    echo "      catalog= $cat_sha" >&2
    fail=1
  fi
done < <(jq -r '.components[]
  | select(.external.sha256 // "" | length > 0)
  | select(.external.asset // "" | length > 0)
  | [.name, .external.asset, .external.sha256] | @tsv' "$MANIFEST")

exit "$fail"
