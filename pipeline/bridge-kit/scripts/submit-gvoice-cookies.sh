#!/usr/bin/env bash
# Submit Google Voice session cookies to bridge.flip2burn.online (broker → mautrix-gvoice bot).
# Never logs cookie values.
set -euo pipefail

API_BASE="${FLIP2_BRIDGE_API:-https://bridge.flip2burn.online}/_flip2"

usage() {
  cat <<'EOF'
Usage: flip2 bridges gvoice-submit COOKIES_FILE|-

  COOKIES_FILE — JSON { "SID": "...", "HSID": "...", ... } or a DevTools cURL paste.
  Use - to read from stdin (e.g. wl-paste | flip2 bridges gvoice-submit -)

Credentials:
  FLIP2_MATRIX_USER=@you:bridge.flip2burn.online
  FLIP2_MATRIX_PASSWORD=...
  or: --user ID --password PASS

EOF
}

COOKIES_FILE=""
USER_ID="${FLIP2_MATRIX_USER:-}"
PASSWORD="${FLIP2_MATRIX_PASSWORD:-}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -h|--help) usage; exit 0 ;;
    --user) USER_ID="$2"; shift 2 ;;
    --password) PASSWORD="$2"; shift 2 ;;
    -*) echo "Unknown option: $1" >&2; usage; exit 1 ;;
    *)
      if [[ -z "$COOKIES_FILE" ]]; then COOKIES_FILE="$1"; else echo "Extra arg: $1" >&2; exit 1; fi
      shift
      ;;
  esac
done

TMP_COOKIES=""
cleanup() { [[ -n "$TMP_COOKIES" && -f "$TMP_COOKIES" ]] && rm -f "$TMP_COOKIES"; }
trap cleanup EXIT

if [[ -z "$COOKIES_FILE" ]]; then
  echo "Missing COOKIES_FILE or - for stdin." >&2
  usage
  exit 1
fi
if [[ "$COOKIES_FILE" == "-" ]]; then
  TMP_COOKIES="$(mktemp)"
  COOKIES_FILE="$TMP_COOKIES"
  cat >"$COOKIES_FILE"
elif [[ ! -f "$COOKIES_FILE" ]]; then
  echo "Missing or unreadable cookies file: $COOKIES_FILE" >&2
  usage
  exit 1
fi

if [[ -z "$USER_ID" ]]; then
  USER_ID="@flip2lab:bridge.flip2burn.online"
fi
if [[ -z "$PASSWORD" ]]; then
  echo "Set FLIP2_MATRIX_PASSWORD or pass --password (wizard step 2 password)." >&2
  exit 1
fi

if [[ -z "$(tr -d '[:space:]' <"$COOKIES_FILE")" ]]; then
  echo "Cookies file is empty." >&2
  exit 1
fi

json_post() {
  local path="$1"
  local body="$2"
  curl -sS -X POST -H 'Content-Type: application/json' -d "$body" "${API_BASE}${path}"
}

echo "==> Preparing Google Voice bot session…"
PREP_BODY="$(python3 -c "import json,sys; print(json.dumps({'userId':sys.argv[1],'password':sys.argv[2]}))" "$USER_ID" "$PASSWORD")"
PREP="$(json_post '/v1/pair/gvoice-prepare' "$PREP_BODY")"
if ! python3 -c "import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get('ok') else 1)" <<<"$PREP" 2>/dev/null; then
  echo "$PREP" | python3 -m json.tool 2>/dev/null || echo "$PREP"
  exit 1
fi
echo "    Bot ready for cookies."

echo "==> Submitting cookies to bridge (up to ~90s)…"
SUBMIT_BODY="$(python3 -c "
import json, sys
cookies = open(sys.argv[1], encoding='utf-8').read()
print(json.dumps({'userId': sys.argv[2], 'password': sys.argv[3], 'cookies': cookies}))
" "$COOKIES_FILE" "$USER_ID" "$PASSWORD")"

RESULT="$(json_post '/v1/pair/gvoice-cookies' "$SUBMIT_BODY")"
echo "$RESULT" | python3 -m json.tool 2>/dev/null || echo "$RESULT"

if python3 -c "import json,sys; d=json.load(sys.stdin); sys.exit(0 if d.get('ok') else 1)" <<<"$RESULT" 2>/dev/null; then
  echo "==> Google Voice link finished."
  exit 0
fi
exit 1
