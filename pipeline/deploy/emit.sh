#!/usr/bin/env bash
# Emit installer payload text files from manifest.json (+ home-keys.json for home_keys).
set -euo pipefail

usage() {
  cat <<EOF
Usage: emit.sh --flavor clean|base|full|slim|image-post --manifest PATH --home-keys PATH --root PATH --data DIR

Write payload/data settings.txt, wallpaper.txt, modules.txt, and apks.txt for the selected flavor.
EOF
}

FLAVOR=""
MANIFEST=""
HOME_KEYS=""
ROOT=""
DATA=""

while [ $# -gt 0 ]; do
  case "$1" in
    --flavor) FLAVOR="${2:-}"; shift 2 ;;
    --manifest) MANIFEST="${2:-}"; shift 2 ;;
    --home-keys) HOME_KEYS="${2:-}"; shift 2 ;;
    --root) ROOT="${2:-}"; shift 2 ;;
    --data) DATA="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 1 ;;
  esac
done

[[ -n "$FLAVOR" && -n "$MANIFEST" && -n "$HOME_KEYS" && -n "$ROOT" && -n "$DATA" ]] || {
  usage >&2; exit 1
}
EMIT_FLAVOR="$FLAVOR"
[[ "$FLAVOR" == slim ]] && EMIT_FLAVOR=full
case "$FLAVOR" in clean|base|full|slim|image-post) ;; *) echo "--flavor must be clean, base, full, slim, or image-post" >&2; exit 1 ;; esac

command -v jq >/dev/null || { echo "jq not found" >&2; exit 1; }

# shellcheck source=/dev/null
source "$ROOT/pipeline/deploy/wizard-apk-basename.sh"

mkdir -p "$DATA"
: > "$DATA/settings.txt"
: > "$DATA/wallpaper.txt"
: > "$DATA/modules.txt"
: > "$DATA/apks.txt"

DEVICE_STANDARDS_JSON="$ROOT/pipeline/wizard/device-standards.json"
if [[ -f "$DEVICE_STANDARDS_JSON" ]]; then
  : > "$DATA/gamepad.conf"
  jq -r '.gamepadConf | to_entries[] | "\(.key)=\(.value)"' "$DEVICE_STANDARDS_JSON" >> "$DATA/gamepad.conf"
fi

ROWS="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  .components[]
  | select([.tiers[]] | index($flavor))
  | [ .install_order, .name, .artifact, (.zip // ""), (.apk // ""),
      (.package // ""), (.module_id // ""), (.external.repo // ""),
      (.external.tag // ""), (.external.asset // ""), (.external.url // ""),
      (.asset // "") ] | join("|")
' "$MANIFEST" | tr -d '\r' | sort -n)"

declare -A HKMAP=(
  [left]=keyshortcut_leftkey
  [right]=keyshortcut_rightkey
  [up]=keyshortcut_upkey
  [down]=keyshortcut_downkey
  [shortcuts_bar]=keyshortcut_shortcutsbar
)

while IFS='|' read -r _order name artifact zip apk pkg mid _erepo _etag _easset _eurl wpasset; do
  [[ -n "$name" ]] || continue

  case "$artifact" in
    user-apk)
      if [[ -n "$apk" && -n "$pkg" ]]; then
        skip_apk=0
        if [[ "$FLAVOR" == "image-post" ]]; then
          if jq -e --arg n "$name" '.components[] | select(.name==$n) | .tiers | index("image")' "$MANIFEST" >/dev/null; then
            skip_apk=1
          fi
        fi
        if [[ "$skip_apk" -eq 0 ]]; then
          base="$(basename "$apk")"
          printf '%s %s\n' "$base" "$pkg" >> "$DATA/apks.txt"
        fi
      elif [[ -z "$apk" && -n "$pkg" && -n "$_easset" && -f "$ROOT/pipeline/deploy/sources/$_easset" ]]; then
        skip_apk=0
        if [[ "$FLAVOR" == "image-post" ]]; then
          if jq -e --arg n "$name" '.components[] | select(.name==$n) | .tiers | index("image")' "$MANIFEST" >/dev/null; then
            skip_apk=1
          fi
        fi
        if [[ "$skip_apk" -eq 0 ]]; then
          wb="$(wizard_apk_basename "$name" "$MANIFEST")"
          [[ -n "$wb" ]] || wb="$_easset"
          printf '%s %s\n' "$wb" "$pkg" >> "$DATA/apks.txt"
        fi
      fi
      ;;
    magisk-module)
      if [[ -n "$zip" && -n "$mid" ]]; then
        base="$(basename "$zip")"
        printf '%s %s\n' "$mid" "$base" >> "$DATA/modules.txt"
      fi
      ;;
    wallpaper)
      if [[ -n "$wpasset" ]]; then
        echo "flip2-wallpaper.png" >> "$DATA/wallpaper.txt"
      fi
      ;;
    settings-write)
      if [[ "$name" == "home_keys" ]]; then
        for k in left right shortcuts_bar up down; do
          v="$(jq -r --arg k "$k" '.[$k] // ""' "$HOME_KEYS")"
          printf "settings put global '%s' '%s'\n" "${HKMAP[$k]}" "$v" >> "$DATA/settings.txt"
        done
      elif [[ "$name" == "display" ]]; then
        jq -r '.components[] | select(.name=="display") | .settings[]? // empty' "$MANIFEST" \
          | while IFS=' ' read -r ns key val; do
              printf "settings put %s '%s' '%s'\n" "$ns" "$key" "$val"
            done >> "$DATA/settings.txt"
      fi
      ;;
  esac

  [[ -n "$pkg" ]] || continue
  jq -r --arg n "$name" '.components[] | select(.name==$n) | .settings[]? // empty' "$MANIFEST" \
    | while IFS=' ' read -r ns key val; do
        printf "settings put %s %s '%s'\n" "$ns" "$key" "${val:-}"
      done >> "$DATA/settings.txt"
done <<< "$ROWS"

PKGS="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.block_cursor_hold == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
if [[ -n "$PKGS" ]]; then
  echo "block_cursor_toggle_packages=$PKGS" >> "$DATA/gamepad.conf"
fi

PORTRAIT_GP="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.portrait_gamepad == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
if [[ -n "$PORTRAIT_GP" ]]; then
  echo "portrait_gamepad_packages=$PORTRAIT_GP" >> "$DATA/gamepad.conf"
fi

NATIVE_BYPASS="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.native_keypad_bypass == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
if [[ -n "$NATIVE_BYPASS" ]]; then
  if [[ -f "$DATA/gamepad.conf" ]]; then
    PGP_LINE="$(grep '^portrait_gamepad_packages=' "$DATA/gamepad.conf" 2>/dev/null | head -1 | sed 's/^portrait_gamepad_packages=//' || true)"
    if [[ -n "$PGP_LINE" ]]; then
      NEW_PGP=""
      IFS=',' read -ra P_ARR <<< "$PGP_LINE"
      IFS=',' read -ra B_ARR <<< "$NATIVE_BYPASS"
      for p in "${P_ARR[@]}"; do
        skip=0
        for b in "${B_ARR[@]}"; do [[ "$p" == "$b" ]] && skip=1; done
        [[ $skip -eq 0 ]] && NEW_PGP="${NEW_PGP:+$NEW_PGP,}$p"
      done
      sed -i '/^portrait_gamepad_packages=/d' "$DATA/gamepad.conf" 2>/dev/null || true
      [[ -n "$NEW_PGP" ]] && echo "portrait_gamepad_packages=$NEW_PGP" >> "$DATA/gamepad.conf"
    fi
  fi
  echo "native_keypad_bypass_packages=$NATIVE_BYPASS" >> "$DATA/gamepad.conf"
fi

# Append manifest packages to an existing gamepad.conf list key (dedupe, one line).
emit_merge_gamepad_csv() {
  local key="$1" add_csv="$2"
  [[ -n "$add_csv" ]] || return 0
  [[ -f "$DATA/gamepad.conf" ]] || touch "$DATA/gamepad.conf"
  local existing=""
  existing="$(grep "^${key}=" "$DATA/gamepad.conf" 2>/dev/null | head -1 | sed "s/^${key}=//" || true)"
  sed -i "/^${key}=/d" "$DATA/gamepad.conf" 2>/dev/null || true
  local merged="$existing" p
  IFS=',' read -ra ADD <<< "$add_csv"
  for p in "${ADD[@]}"; do
    [[ -z "$p" ]] && continue
    if [[ -z "$merged" ]]; then
      merged="$p"
      continue
    fi
    [[ ",$merged," == *",$p,"* ]] && continue
    merged="${merged},$p"
  done
  [[ -n "$merged" ]] && echo "${key}=${merged}" >> "$DATA/gamepad.conf"
}

SDL_PTR="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.portrait_sdl_pointer == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
emit_merge_gamepad_csv portrait_sdl_pointer_packages "$SDL_PTR"

SDL_NUMPAD="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.portrait_sdl_pointer_numpad_passthrough == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
emit_merge_gamepad_csv portrait_sdl_pointer_numpad_passthrough_packages "$SDL_NUMPAD"

IME_STT="$(jq -r --arg flavor "$EMIT_FLAVOR" '
  [.components[]
   | select([.tiers[]] | index($flavor))
   | select(.image_policy.ime_stt == true)
   | .package
   | select(. != null and . != "")] | unique | join(",")' "$MANIFEST")"
if [[ -n "$IME_STT" ]]; then
  echo "ime_stt_packages=$IME_STT" >> "$DATA/gamepad.conf"
fi
