# shellcheck shell=sh
# Device-side helpers for /data/local/flip2/gamepad.conf (sourced from adb-pushed scripts).
# merge_pkg: ensure PKG is in a comma-separated list key (preserve other packages).
# strip_pkg: remove PKG from a key; delete the key if the list becomes empty.

merge_pkg() {
  KEY="$1"
  PKG="$2"
  GP="${GP:-/data/local/flip2/gamepad.conf}"
  [ -n "$KEY" ] && [ -n "$PKG" ] || return 1
  mkdir -p "$(dirname "$GP")"
  touch "$GP"
  VAL=""
  if grep -q "^${KEY}=" "$GP" 2>/dev/null; then
    VAL=$(sed -n "s/^${KEY}=//p" "$GP" | head -1)
    sed -i "/^${KEY}=/d" "$GP"
  fi
  NEW="$VAL"
  OLDIFS=$IFS
  IFS=,
  found=0
  for p in $VAL; do
    [ "$p" = "$PKG" ] && found=1
  done
  IFS=$OLDIFS
  if [ "$found" = 0 ]; then
    NEW="${NEW:+$NEW,}$PKG"
  fi
  echo "${KEY}=${NEW}" >> "$GP"
}

strip_pkg() {
  KEY="$1"
  PKG="$2"
  GP="${GP:-/data/local/flip2/gamepad.conf}"
  [ -n "$KEY" ] && [ -n "$PKG" ] || return 0
  grep -q "^${KEY}=" "$GP" 2>/dev/null || return 0
  VAL=$(sed -n "s/^${KEY}=//p" "$GP" | head -1)
  sed -i "/^${KEY}=/d" "$GP"
  NEW=""
  OLDIFS=$IFS
  IFS=,
  for p in $VAL; do
    [ "$p" = "$PKG" ] && continue
    [ -z "$p" ] && continue
    NEW="${NEW:+$NEW,}$p"
  done
  IFS=$OLDIFS
  [ -n "$NEW" ] && echo "${KEY}=${NEW}" >> "$GP"
}

ensure_flip2_gamepad_owner() {
  GP="${GP:-/data/local/flip2/gamepad.conf}"
  mkdir -p /data/local/flip2
  id flip2 >/dev/null 2>&1 || adduser --shell /system/bin/sh --disabled-password --gecos flip2 flip2 2>/dev/null \
    || useradd -M -r -s /bin/false flip2 2>/dev/null || true
  chown flip2:flip2 "$GP" 2>/dev/null || true
  chown flip2:flip2 /data/local/flip2 2>/dev/null || true
}
