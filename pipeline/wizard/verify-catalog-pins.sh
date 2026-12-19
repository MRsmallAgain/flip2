#!/usr/bin/env bash
# Verify wizard/catalog.json sha256/size against live URLs.
# Use after upstream bumps; on drift run flip2 catalog refresh (manual per id) + flip2 wizard pins.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CATALOG="$ROOT/wizard/catalog.json"
WORK="${FLIP2_CATALOG_VERIFY_WORK:-/tmp/flip2-catalog-verify}"
SKIP_IDS="${FLIP2_CATALOG_VERIFY_SKIP:-headwind-launcher where-app}"

command -v jq >/dev/null || { echo "jq not found" >&2; exit 1; }
command -v curl >/dev/null || { echo "curl not found" >&2; exit 1; }
command -v sha256sum >/dev/null || { echo "sha256sum not found" >&2; exit 1; }
[[ -f "$CATALOG" ]] || { echo "missing $CATALOG" >&2; exit 1; }

usage() {
  cat <<EOF
Usage: flip2 catalog verify [--id ID] [--fix-hint]

Fetch each catalog file with a url, compare sha256/size to catalog.json.
IDs without url (local pins) are skipped. Also skips: $SKIP_IDS

  --id ID       Only this catalog id
  --fix-hint    On drift, print jq-sized fields to paste (no auto-write)

Exit 1 if any drift.
EOF
}

ONLY_ID=""
FIX_HINT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --id) ONLY_ID="${2:-}"; shift 2 ;;
    --fix-hint) FIX_HINT=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown: $1" >&2; usage >&2; exit 1 ;;
  esac
done

should_skip() {
  local id="$1" s
  for s in $SKIP_IDS; do
    [[ "$s" == "$id" ]] && return 0
  done
  return 1
}

mkdir -p "$WORK"
drift=0
ok=0
skip=0

while read -r row; do
  id="$(jq -r '.id // empty' <<<"$row")"
  url="$(jq -r 'if (.url // "") | length > 0 then .url else empty end' <<<"$row")"
  exp_sha="$(jq -r '.sha256 // empty' <<<"$row")"
  exp_size="$(jq -r '.size // empty' <<<"$row")"
  [[ -n "$id" ]] || continue
  [[ -n "$ONLY_ID" && "$id" != "$ONLY_ID" ]] && continue
  if should_skip "$id"; then
    echo "skip (local): $id"
    skip=$((skip + 1))
    continue
  fi
  if [[ -z "$url" ]]; then
    echo "skip (no url): $id"
    skip=$((skip + 1))
    continue
  fi
  if [[ ! "$url" =~ ^https?:// ]]; then
    echo "skip (bad url): $id"
    skip=$((skip + 1))
    continue
  fi
  out="$WORK/$id.bin"
  echo "==> $id"
  if ! curl -fsSL --max-time 600 "$url" -o "$out"; then
    echo "FAIL fetch: $id" >&2
    drift=$((drift + 1))
    continue
  fi
  got_sha="$(sha256sum "$out" | awk '{print $1}')"
  got_size="$(stat -c%s "$out")"
  if [[ "$got_sha" == "$exp_sha" && "$got_size" == "$exp_size" ]]; then
    echo "OK $id"
    ok=$((ok + 1))
  else
    echo "DRIFT $id (sha or size mismatch)" >&2
    drift=$((drift + 1))
    if [[ "$FIX_HINT" -eq 1 ]]; then
      echo "  url: $url"
      echo "  size: $got_size"
      echo "  sha256: $got_sha"
    fi
  fi
done < <(jq -c '.files[]' "$CATALOG")

echo ""
echo "summary: ok=$ok skip=$skip drift=$drift"
[[ "$drift" -eq 0 ]]
