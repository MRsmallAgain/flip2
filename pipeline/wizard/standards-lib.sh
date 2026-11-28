# shellcheck shell=bash
# Emit install/verify blocks from device-standards.json (sourced by render.sh).

gen_install_standards_block() {
  local stt legacy sp sl seed_pl nav nav_en
  stt="$(std sttLangDefault)"
  legacy="$(std_speed legacy)"
  sp="$(std_speed portrait)"
  sl="$(std_speed landscape)"
  seed_pl="$(jq -r '.flipmouseSpeed.seedPortraitLandscapeOnInstall' "$DEVICE_STANDARDS")"
  nav="$(std navOverlayPackage)"
  nav_en="$(jq -r '.navOverlayEnabled' "$DEVICE_STANDARDS")"

  cat <<STDBLK
# --- device standards (pipeline/wizard/device-standards.json) ---
# --- Sherpa-ONNX: tar.bz2 with inner dir containing tokens.txt ---------------
place_sherpa() {
  name=\$1; tar=\$2
  [ -f "\$IN/\$tar" ] || fail "sherpa tarball missing: \$IN/\$tar"
  TMP=\$STAGE/.sherpa-\$name
  rm -rf "\$TMP"; mkdir -p "\$TMP"
  tar -xjf "\$IN/\$tar" -C "\$TMP" 2>/dev/null || { [ -x "\$BB" ] && "\$BB" tar -xjf "\$IN/\$tar" -C "\$TMP"; } \\
    || fail "could not unpack sherpa: \$name"
  inner="\$(find "\$TMP" -name tokens.txt 2>/dev/null | head -n 1 | sed 's|/tokens.txt||')"
  [ -n "\$inner" ] && [ -f "\$inner/tokens.txt" ] || fail "sherpa \$name: no tokens.txt after unpack"
  D=/data/data/\$NULL_PKG/files/sherpa/\$name
  rm -rf "\$D"; mkdir -p "\$(dirname "\$D")"
  cp -a "\$inner" "\$D" || fail "sherpa copy: \$name"
  rm -rf "\$TMP"
  ok "sherpa placed: \$name"
}

if want flip2burn_mouse; then
  mkdir -p /data/local/flip2
  if [ ! -f /data/local/flip2/flipmouse-speed ]; then
    echo "$legacy" > /data/local/flip2/flipmouse-speed
    ok "flipmouse-speed=$legacy"
  fi
STDBLK

  if [[ "$seed_pl" == "true" ]]; then
    cat <<SEEDPL
  if [ ! -f /data/local/flip2/flipmouse-speed-portrait ]; then
    echo "$sp" > /data/local/flip2/flipmouse-speed-portrait
    ok "flipmouse-speed-portrait=$sp"
  fi
  if [ ! -f /data/local/flip2/flipmouse-speed-landscape ]; then
    echo "$sl" > /data/local/flip2/flipmouse-speed-landscape
    ok "flipmouse-speed-landscape=$sl"
  fi
SEEDPL
  fi

  cat <<STDBLK2
else
  echo "NOTE: skip flipmouse-speed defaults"
fi

if want sherpa-en; then
  place_sherpa en sherpa-onnx-nemo-fast-conformer-transducer-be-de-en-es-fr-hr-it-pl-ru-uk-20k-int8.tar.bz2
else
  echo "NOTE: skip sherpa-en"
fi
if want sherpa-uk; then
  place_sherpa uk sherpa-onnx-moonshine-base-uk-quantized-2026-02-27.tar.bz2
else
  echo "NOTE: skip sherpa-uk"
fi

# Model ownership and stt_lang follow device-standards.json.
if want sherpa-en || want sherpa-uk || want ime; then
  OWNER=\$(stat -c %u:%g /data/data/\$NULL_PKG 2>/dev/null)
  [ -n "\$OWNER" ] || fail "could not stat /data/data/\$NULL_PKG"
  if want sherpa-en || want sherpa-uk; then
    chown -R "\$OWNER" /data/data/\$NULL_PKG/files || fail "chown files"
    restorecon -RF /data/data/\$NULL_PKG/files 2>/dev/null
    ok "models owned by \$OWNER"
  fi
  if want ime; then
    SP=/data/data/\$NULL_PKG/shared_prefs
    mkdir -p "\$SP" || fail "mkdir \$SP"
    cat > "\$STAGE/flip2_null_ime.xml" <<XML
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="stt_lang">$stt</string>
</map>
XML
    cp "\$STAGE/flip2_null_ime.xml" "\$SP/flip2_null_ime.xml" || fail "stt_lang copy"
    chown "\$OWNER" "\$SP" "\$SP/flip2_null_ime.xml" 2>/dev/null
    chmod 771 "\$SP"
    chmod 660 "\$SP/flip2_null_ime.xml"
    rm -f "\$STAGE/flip2_null_ime.xml"
    restorecon -RF "\$SP" 2>/dev/null
    ok "stt_lang=$stt"
  else
    echo "NOTE: skip stt_lang"
  fi
else
  echo "NOTE: skip stt_lang"
fi
STDBLK2

  if [[ "$nav_en" == "true" ]]; then
    cat <<NAVBLK

if want navoverlay; then
  cmd overlay enable $nav 2>/dev/null && ok "nav overlay enabled" || echo "NOTE: could not enable nav overlay"
else
  echo "NOTE: skip nav overlay"
fi
NAVBLK
  fi
}

gen_verify_standards_block() {
  local stt legacy nav nav_en
  stt="$(std sttLangDefault)"
  legacy="$(std_speed legacy)"
  nav="$(std navOverlayPackage)"
  nav_en="$(jq -r '.navOverlayEnabled' "$DEVICE_STANDARDS")"

  cat <<VBLK
# --- Sherpa-ONNX models (tokens.txt per lang) ---------------------------------
if want sherpa-en; then
  check "sherpa en model" test -s "/data/data/\$NULL_PKG/files/sherpa/en/tokens.txt"
else
  echo "NOTE: skip sherpa-en"
fi
if want sherpa-uk; then
  check "sherpa uk model (Moonshine)" test -s "/data/data/\$NULL_PKG/files/sherpa/uk/encoder_model.ort"
else
  echo "NOTE: skip sherpa-uk"
fi

# --- stt_lang=$stt (device-standards.json) -------------------------------------
if want ime; then
  LANG_NOW=\$(grep stt_lang "/data/data/\$NULL_PKG/shared_prefs/flip2_null_ime.xml" 2>/dev/null \\
    | sed 's/.*>\([^<]*\)<.*/\1/')
  if [ "\$LANG_NOW" = "$stt" ]; then
    echo "PASS: stt_lang=$stt"
    PASS=\$((PASS + 1))
  else
    echo "FAIL: stt_lang='\$LANG_NOW' (expected $stt)"
    FAILS=\$((FAILS + 1))
  fi
else
  echo "NOTE: skip stt_lang"
fi

# --- IME-related settings ------------------------------------------------------
if want ime; then
  for entry in \\
    'show_ime_with_hard_keyboard secure 1' \\
    'dtmf_tone system 0' \\
    'dtmf_tone_type system 0'; do
    set -- \$entry
    key=\$1; ns=\$2; expected=\$3
    got=\$(settings get "\$ns" "\$key" 2>/dev/null)
    if [ "\$got" = "\$expected" ]; then
      echo "PASS: \$key=\$expected"
      PASS=\$((PASS + 1))
    else
      echo "FAIL: \$key is '\$got' (expected \$expected)"
      FAILS=\$((FAILS + 1))
    fi
  done
  SKB=\$(settings get secure accessibility_soft_keyboard_mode 2>/dev/null)
  echo "NOTE: accessibility_soft_keyboard_mode=\$SKB (TCL reverts this; harmless)"
else
  echo "NOTE: skip ime settings"
fi
VBLK

  if [[ "$nav_en" == "true" ]]; then
    cat <<VNAV

if want navoverlay; then
  if cmd overlay list 2>/dev/null | grep -q "\[x\] $nav"; then
    echo "PASS: nav overlay enabled"
    PASS=\$((PASS + 1))
  else
    echo "FAIL: nav overlay not enabled ($nav)"
    FAILS=\$((FAILS + 1))
  fi
else
  echo "NOTE: skip nav overlay"
fi
VNAV
  fi

  cat <<VSPD

if want flip2burn_mouse; then
  SPEED=\$(cat /data/local/flip2/flipmouse-speed 2>/dev/null | tr -d '[:space:]')
  if [ "\$SPEED" = "$legacy" ]; then
    echo "PASS: flipmouse-speed=$legacy"
    PASS=\$((PASS + 1))
  else
    echo "NOTE: flipmouse-speed is '\$SPEED' (standard is $legacy)"
  fi
else
  echo "NOTE: skip flipmouse-speed"
fi
VSPD
}
