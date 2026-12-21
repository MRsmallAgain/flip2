#!/system/bin/sh
# flip2 web setup wizard — on-device installer.
#
# The wizard page (Chrome, WebUSB) verifies every SHA-256 in the browser, then
# pushes the checked files into a shell-writable staging directory and runs
# this script once as root. adbd's shell user cannot create files under
# /data/local/flip2 (SELinux: system_data_file), so this script ingests the
# staging directory first — see the INGEST block below.
#
# staged file names (fixed by the page):
#   flip2_nav_overlay-magisk.zip flip2_keypad_backspace-magisk.zip
#   flip2burnMouse.zip flip2_pixel_tag_drawer-magisk.zip flip2_launcher_overlay-magisk.zip
#     — extracted from the published full installer zip payload/modules/;
#       the page rebuilds the Tag Drawer zip so it embeds the fresh F-Droid APK
#   launcher4.apk nullkeyboard.apk — payload/apks/ from the same zip when built in
#   forkgram.apk materialfiles.apk … — installer zip when host prefetched sources/;
#     otherwise verified catalog downloads (catalog.json)
#   sherpa-onnx-streaming-zipformer-en-20M-2023-02-17-mobile.tar.bz2
#   sherpa-onnx-nemo-fast-conformer-transducer-be-de-en-es-fr-hr-it-pl-ru-uk-20k-int8.tar.bz2
#   headwind.apk — managed profile only, not part of a base push
#
# Install order follows pipeline/deploy/manifest.json (10→90). Stops on the
# first failed step with a "FAIL:" line — the page offers Retry. Idempotent:
# safe to re-run. Never flashes, never wipes, never clears keyshortcuts.
# No wget, no jq: the phone downloads nothing.
#
# /data/local/flip2/profile.list is one component id per line. A missing file
# means the full base install, and does not install Headwind. A listed
# component whose incoming file is missing is still FAIL. This script never
# calls dpm and never wipes the phone.

# BEGIN GENERATED PATHS
# --- on-device paths (generated from pipeline/wizard/device-paths.json) ------
PROFILE=/data/local/flip2/profile.list
WP_DEV=/data/system/users/0/wallpaper
IN=/data/local/flip2/incoming
STAGE=/data/local/flip2
INSTALL_SH=/data/local/flip2/install.sh
SHELL_STAGING=/data/local/tmp/flip2-staging
SHELL_STAGING_INCOMING=/data/local/tmp/flip2-staging/incoming
SHELL_STAGING_PROFILE_LIST=/data/local/tmp/flip2-staging/profile.list
SHELL_STAGING_INSTALL_SH=/data/local/tmp/flip2-staging/install.sh
# END GENERATED PATHS
BB=/data/adb/magisk/busybox
NULL_PKG=com.tim.flip2.nullkeyboard
NULL_IME=com.tim.flip2.nullkeyboard/.NullKeyboardService
HOME_ACT=com.tim.flip2.launcher4/com.android.launcher3.Launcher

fail() { echo "FAIL: $*"; exit 1; }
ok()   { echo "OK: $*"; }

[ "$(id -u)" = 0 ] || exec su -c "sh $0"

# BEGIN GENERATED INGEST
# --- ingest the browser's staging area --------------------------------------
# The page pushes into $SHELL_STAGING because adbd's shell user cannot create
# files under $STAGE. Nothing to ingest means the Companion pushed directly.
# The directory is consumed, not copied: a browser attempt that failed and
# left files behind must not overlay a later Companion push. The sum is only
# reported when something was actually ingested — a leftover verify.sh leaves
# the directory present with nothing to consume, and "ingested 0" reads like a
# failure on a Companion run that pushed straight into incoming/.
if [ -d "$SHELL_STAGING" ]; then
  n=0
  if [ -d "$SHELL_STAGING_INCOMING" ]; then
    mkdir -p "$IN"
    for f in "$SHELL_STAGING_INCOMING"/*; do
      [ -e "$f" ] || continue
      install -m 644 "$f" "$IN/$(basename "$f")" || fail "could not ingest $(basename "$f")"
      rm -f "$f"
      n=$((n + 1))
    done
  fi
  if [ -f "$SHELL_STAGING_PROFILE_LIST" ]; then
    install -m 644 "$SHELL_STAGING_PROFILE_LIST" "$PROFILE" \
      || fail "could not ingest profile.list"
    rm -f "$SHELL_STAGING_PROFILE_LIST"
    n=$((n + 1))
  fi
  if [ -f "$SHELL_STAGING_INSTALL_SH" ] && [ "$SHELL_STAGING_INSTALL_SH" != "$INSTALL_SH" ]; then
    install -m 755 "$SHELL_STAGING_INSTALL_SH" "$INSTALL_SH" \
      || fail "could not ingest install.sh"
    rm -f "$SHELL_STAGING_INSTALL_SH"
    n=$((n + 1))
  fi
  [ "$n" -gt 0 ] && ok "ingested $n staged file(s)"
fi
# END GENERATED INGEST

[ -d "$IN" ] || fail "incoming dir missing: $IN — nothing was pushed to the phone first"

unzip_any() {
  if unzip -o "$1" -d "$2/" >/dev/null 2>&1; then return 0; fi
  if [ -x "$BB" ]; then "$BB" unzip -o "$1" -d "$2/" >/dev/null 2>&1; return $?; fi
  return 1
}

# --- wait for pm (same loop as installer/service.sh) -----------------------
i=0
until pm list packages >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -ge 30 ] && fail "package manager not ready after 60s"
  sleep 2
done

# --- modules, manifest 10-50 (stop both mouse daemons first: Text file busy)
# Base and Arcade each ship a `mouse` process, and both supervisors restart it
# whenever `pidof mouse` is empty — so the old one must be dead, not just
# disabled, or it wins the race and the newly wanted daemon never starts.
pkill -f 'flip2burnMouse/service.sh' 2>/dev/null
pkill -f 'FlipMouseArcade/service.sh' 2>/dev/null
pkill -f 'FlipMouse/service.sh' 2>/dev/null
killall mouse 2>/dev/null
sleep 1

# Missing profile.list means the full base install. Headwind is not part of
# that default: an old push has no list and must not install it. An empty
# list matches nothing. Exact line match, CR stripped.
want() {
  local comp line
  comp=$1
  if [ ! -f "$PROFILE" ]; then
    case "$comp" in
      headwind|where|block_camera|enable_camera|block_browser|enable_browser) return 1 ;;
    esac
    return 0
  fi
  while IFS= read -r line || [ -n "$line" ]; do
    line=$(printf '%s' "$line" | tr -d '\r')
    [ -n "$line" ] || continue
    [ "$line" = "$comp" ] && return 0
  done < "$PROFILE"
  return 1
}

# BEGIN GENERATED
place_module() {
  mid=$1; zip=$2
  [ -f "$IN/$zip" ] || fail "module zip missing: $IN/$zip"
  T=/data/adb/modules/$mid
  mkdir -p "$T"
  # Re-placing a module undoes a previous disable/remove (profile switch).
  rm -f "$T/disable" "$T/remove" 2>/dev/null
  unzip_any "$IN/$zip" "$T" || fail "could not unpack module: $mid"
  ok "module placed: $mid"
}

if want navoverlay; then
  place_module flip2_nav_overlay              flip2_nav_overlay-magisk.zip
else
  echo "NOTE: skip navoverlay"
fi
if want keypad; then
  place_module flip2_keypad_backspace         flip2_keypad_backspace-magisk.zip
else
  echo "NOTE: skip keypad"
fi
if want flip2burn_mouse; then
  place_module flip2burnMouse                 flip2burnMouse.zip
else
  echo "NOTE: skip flip2burn_mouse"
fi
if want tagdrawer; then
  place_module flip2_pixel_tag_drawer         flip2_pixel_tag_drawer-magisk.zip
else
  echo "NOTE: skip tagdrawer"
fi
if want launcher_overlay; then
  place_module flip2_launcher_overlay         flip2_launcher_overlay-magisk.zip
else
  echo "NOTE: skip launcher_overlay"
fi
if want tagdrawer; then
  TD=/data/adb/modules/flip2_pixel_tag_drawer
  if [ -d "$TD" ]; then
    rm -f "$TD/disable" 2>/dev/null
    chmod 755 "$TD/service.sh" 2>/dev/null
    chmod 644 "$TD/module.prop" 2>/dev/null
    chmod 644 "$TD/system/app/PixelTagDrawer/PixelTagDrawer.apk" 2>/dev/null
  fi
fi


# --- flip2burnMouse (legacy FlipMouse / FlipMouseArcade disabled on start) ---
	FM=/data/adb/modules/flip2burnMouse
	if want flip2burn_mouse; then
	  for LEG in FlipMouse FlipMouseArcade; do
	    L=/data/adb/modules/$LEG
	    if [ -d "$L" ]; then
	      touch "$L/disable" || fail "could not disable $LEG"
	      rm -f "$L/update" 2>/dev/null
	      ok "disabled $LEG"
	    fi
	    pkill -f "$L/service.sh" 2>/dev/null
	    pkill -f "$L/mouse" 2>/dev/null
	  done
	  pkill -f "$FM/mouse" 2>/dev/null
	  sleep 1
	  [ -x "$FM/mouse" ] || fail "flip2burnMouse module has no mouse binary"
	  rm -f "$FM/update" "$FM/disable" 2>/dev/null
	  chmod 755 "$FM/mouse" "$FM/service.sh" 2>/dev/null
	  chmod 644 "$FM/module.prop" 2>/dev/null
	  nohup sh "$FM/service.sh" </dev/null >/dev/null 2>&1 &
	  ok "flip2burnMouse daemon started"
	else
	  echo "NOTE: skip mouse daemon"
	fi

# --- user APKs, manifest 60-80 plus the wizard's own downloads -------------
	# pm install from $IN directly — no copy to $STAGE (saves /data per APK; incoming/ kept for Retry).
	install_apk() {
	  f=$1; pkg=$2
	  [ -f "$IN/$f" ] || fail "APK missing: $IN/$f"
	  chmod 644 "$IN/$f" 2>/dev/null || true
	  _pm_out=
	  _pm_out=$(pm install -r -d "$IN/$f" 2>&1) && _pm_ok=1 || _pm_ok=
	  if [ -z "$_pm_ok" ]; then
	    case "$_pm_out" in
	      *SIGNATURE*|*signatures*|*INSTALL_FAILED_UPDATE_INCOMPATIBLE*)
	        if pm path "$pkg" >/dev/null 2>&1; then
	          pm uninstall "$pkg" >/dev/null 2>&1 || true
	          _pm_out=$(pm install -r -d "$IN/$f" 2>&1) && _pm_ok=1 || _pm_ok=
	        fi
	        ;;
	    esac
	  fi
	  if [ -z "$_pm_ok" ]; then
	    case "$_pm_out" in
	      *not*enough*space*|*INSUFFICIENT_STORAGE*)
	        df -h /data 2>/dev/null | head -5 >&2 || true
	        fail "pm install failed: $pkg ($f) — not enough internal storage. Free space in Settings → Storage, remove unused apps, or try Slim (no Sherpa bundles); then Retry."
	        ;;
	    esac
	    fail "pm install failed: $pkg ($f) — $(printf '%s' "$_pm_out" | tr '\n' ' ' | head -c 400)"
	  fi
	  ok "installed: $pkg"
	}

if want launcher4; then
  install_apk launcher4.apk          com.tim.flip2.launcher4
else
  echo "NOTE: skip launcher4"
fi
if want ime; then
  install_apk nullkeyboard.apk       com.tim.flip2.nullkeyboard
else
  echo "NOTE: skip ime"
fi
if want forkgram; then
  install_apk forkgram.apk           org.forkgram.classic
else
  echo "NOTE: skip forkgram"
fi
if want fluffychat; then
  install_apk fluffychat.apk         chat.fluffy.fluffychat
else
  echo "NOTE: skip fluffychat"
fi
if want materialfiles; then
  install_apk materialfiles.apk      me.zhanghai.android.files
else
  echo "NOTE: skip materialfiles"
fi
if want intertune; then
  install_apk intertune.apk          dev.skye.intertune
else
  echo "NOTE: skip intertune"
fi
if want bouncy; then
  install_apk bouncy.apk             com.dozingcatsoftware.bouncy
else
  echo "NOTE: skip bouncy"
fi
if want appshelf; then
  install_apk appshelf.apk           io.github.xtratter.appshelf
else
  echo "NOTE: skip appshelf"
fi
if want fdroid_basic; then
  install_apk fdroid-basic.apk       org.fdroid.basic
else
  echo "NOTE: skip fdroid_basic"
fi
if want newpipe; then
  install_apk newpipe.apk            org.schabi.newpipe
else
  echo "NOTE: skip newpipe"
fi
if want vlc; then
  install_apk vlc.apk                org.videolan.vlc
else
  echo "NOTE: skip vlc"
fi
if want astro_loop; then
  install_apk astro-loop.apk         com.astroloop.game
else
  echo "NOTE: skip astro_loop"
fi
if want scummvm; then
  install_apk scummvm.apk            org.scummvm.scummvm
else
  echo "NOTE: skip scummvm"
fi
if want shattered_pd; then
  install_apk shattered-pixel-dungeon.apk com.shatteredpixel.shatteredpixeldungeon
else
  echo "NOTE: skip shattered_pd"
fi

# --- ScummVM + Shattered PD post-install (manifest notes) -----------------------
apply_spd_prefs() {
  _pkg=com.shatteredpixel.shatteredpixeldungeon
  am force-stop "$_pkg" 2>/dev/null || true
  _prefs="/data/data/$_pkg/shared_prefs/settings.xml.xml"
  mkdir -p "$(dirname "$_prefs")"
  cat > "$STAGE/spd-settings.xml" <<'SPDXML'
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <int name="scale" value="2" />
    <int name="zoom" value="0" />
    <int name="version" value="932" />
    <boolean name="intro" value="false" />
</map>
SPDXML
  _uid="$(stat -c '%u:%g' "/data/data/$_pkg" 2>/dev/null || true)"
  cp "$STAGE/spd-settings.xml" "$_prefs" || fail "spd prefs"
  _sp="$(dirname "$_prefs")"
  if [ -n "$_uid" ]; then
    chown "$_uid" "$_sp" 2>/dev/null || true
    chown "$_uid" "$_prefs" 2>/dev/null || true
  fi
  chmod 770 "$_sp" 2>/dev/null || true
  chmod 660 "$_prefs" 2>/dev/null || true
  rm -f "$STAGE/spd-settings.xml"
  ok "SPD scale=2 zoom=0 (2X interface; dungeon camera = defaultZoom + zoom)"
}

apply_scummvm_post() {
  _pkg=org.scummvm.scummvm
  _f=/data/data/$_pkg/files/scummvm.ini
  mkdir -p "$(dirname "$_f")"
  if [ ! -f "$_f" ]; then
    if [ -f "$IN/scummvm.ini" ]; then
      cp "$IN/scummvm.ini" "$_f" || fail "scummvm.ini copy"
    else
      cat > "$_f" <<'INIHDR'
[scummvm]
music_driver=adlib
mute=false
lastselectedgame=sky
versioninfo=2026.3.0
onscreen_control=false
INIHDR
    fi
    _uid="$(stat -c '%u:%g' "/data/data/$_pkg" 2>/dev/null || true)"
    [ -n "$_uid" ] && chown "$_uid" "$_f" 2>/dev/null || true
    chmod 660 "$_f" 2>/dev/null || true
    ok "scummvm.ini seeded (BaSS default game)"
  else
    echo "NOTE: scummvm.ini already present"
  fi
  _g=/data/data/$_pkg/files/games/bass
  if [ -f "$IN/sky.dsk" ] && [ -f "$IN/sky.dnr" ] && [ -f "$IN/sky.cpt" ]; then
    mkdir -p "$_g"
    cp "$IN/sky.dsk" "$IN/sky.dnr" "$IN/sky.cpt" "$_g/" || fail "bass game data"
    _uid="$(stat -c '%u:%g' "/data/data/$_pkg" 2>/dev/null || true)"
    [ -n "$_uid" ] && chown -R "$_uid" "$_g" 2>/dev/null || true
    ok "Beneath a Steel Sky in files/games/bass/"
  else
    echo "NOTE: no BaSS in incoming/ (sky.dsk,.dnr,.cpt); run: flip2 scummvm push-bass"
  fi
}

if want shattered_pd; then
  apply_spd_prefs
else
  echo "NOTE: skip SPD prefs"
fi
if want scummvm; then
  apply_scummvm_post
else
  echo "NOTE: skip scummvm post-install"
fi


if want ime; then
# --- IME settings (manifest 70): values mirror payload data/settings.txt ---
settings put secure show_ime_with_hard_keyboard '1' \
  || fail "settings: show_ime_with_hard_keyboard"
settings put secure enabled_input_methods "$NULL_IME" \
  || fail "settings: enabled_input_methods"
settings put secure default_input_method "$NULL_IME" \
  || fail "settings: default_input_method"
settings put secure accessibility_soft_keyboard_mode '1' \
  || fail "settings: accessibility_soft_keyboard_mode"
settings put system dtmf_tone '0' \
  || fail "settings: dtmf_tone"
settings put system dtmf_tone_type '0' \
  || fail "settings: dtmf_tone_type"
appops set --user 0 $NULL_PKG WRITE_SETTINGS allow \
  || fail "appops: WRITE_SETTINGS for $NULL_PKG"
pm grant $NULL_PKG android.permission.RECORD_AUDIO \
  || fail "pm grant: RECORD_AUDIO for $NULL_PKG"
ok "IME settings applied"
else
  echo "NOTE: skip ime"
fi

if want home_keys; then
# --- home keys, manifest 90: values mirror launcher-overlay/home-keys.json -
# Quoted: & and $ inside Label-package-component break unquoted args.
settings put global 'keyshortcut_leftkey' 'Intertune-dev.skye.intertune-com.dd3boh.outertune.MainActivity' \
  || fail "keyshortcut_leftkey"
settings put global 'keyshortcut_rightkey' 'Messages-com.android.mms-com.android.mms.ui.ConversationList' \
  || fail "keyshortcut_rightkey"
settings put global 'keyshortcut_shortcutsbar' 'Bluetooth-com.android.settings-com.android.settings.Settings$ConnectedDeviceDashboardActivity' \
  || fail "keyshortcut_shortcutsbar"
settings put global 'keyshortcut_upkey' 'Tags-com.iwadjp.pixeltagdrawer-com.iwadjp.pixeltagdrawer.MainActivity' \
  || fail "keyshortcut_upkey"
settings put global 'keyshortcut_downkey' 'Recents-com.android.systemui-com.tcl.recents.RecentsListActivity' \
  || fail "keyshortcut_downkey"
ok "home keys applied"
else
  echo "NOTE: skip home_keys"
fi

if want display; then
# --- display size, manifest 95: logical 321x428 on the 240x320 panel --------
settings put global 'display_size_forced' '321,428' \
  || fail "settings: display_size_forced"
ok "display size 321x428 (takes effect after reboot)"
else
  echo "NOTE: skip display"
fi

if want wallpaper; then
# --- wallpaper: fill an empty slot, never replace a choice -------------------
# A wallpaper is a user preference, not a build artifact — see
# docs/WALLPAPER.md. Only write when there is nothing there yet; an existing
# file is its owner's (stock or their own image) and an install must leave it
# byte-for-byte alone. `flip2 wallpaper apply` is the deliberate override.
# Every branch here ends in ok or NOTE: a background that could not be written
# is not a broken install, and must never stop the steps after it. The order
# matters too — the idempotent "already the default" case is decided by the
# bytes, not by the stamp, so a re-run reports what is actually on the phone.
WP=$IN/flip2-wallpaper.png
WPDST=$WP_DEV
WPSTAMP=$STAGE/.wallpaper-applied
if [ ! -f "$WP" ]; then
  echo "NOTE: no flip2-wallpaper.png in this push; keeping the current wallpaper"
elif cmp -s "$WP" "$WPDST"; then
  touch "$WPSTAMP"
  ok "wallpaper is already the flip2 default"
elif [ -f "$WPSTAMP" ]; then
  echo "NOTE: wallpaper set by an earlier run; keeping whatever this phone has now"
elif [ -f "$WPDST" ]; then
  echo "NOTE: keeping this phone's own wallpaper; run 'flip2 wallpaper apply' for the default"
elif cp "$WP" "$WPDST"; then
  chown system:system "$WPDST" 2>/dev/null
  chmod 600 "$WPDST"
  restorecon "$WPDST" 2>/dev/null
  touch "$WPSTAMP"
  ok "wallpaper installed (shows after reboot)"
else
  echo "NOTE: could not set the default wallpaper; install unaffected — run 'flip2 wallpaper apply' later"
fi
else
  echo "NOTE: skip wallpaper"
fi

if want launcher4; then
cmd package set-home-activity $HOME_ACT >/dev/null 2>&1 \
  || fail "could not set HOME to launcher4"
ok "HOME set to launcher4"
else
  echo "NOTE: skip launcher4"
fi
# END GENERATED

# Headwind is managed-only and stays outside the generator on purpose.
# Installing the APK does not set device owner. Do not call dpm here.
if want headwind; then
  install_apk headwind.apk com.hmdm.launcher
else
  echo "NOTE: skip headwind"
fi

if want where; then
  install_apk where.apk net.af0.where
else
  echo "NOTE: skip where"
fi

# Managed flags. A missing line does nothing. block_* disables the user copy;
# enable_* turns it back on. Packages stay installed either way.
set_user_pkg() {
  pkg=$1; mode=$2
  if ! pm path "$pkg" >/dev/null 2>&1; then
    echo "NOTE: $pkg not installed"
    return 0
  fi
  if [ "$mode" = disable ]; then
    pm disable-user --user 0 "$pkg" >/dev/null 2>&1 || fail "could not disable $pkg"
    ok "disabled $pkg"
  else
    pm enable "$pkg" >/dev/null 2>&1 || fail "could not enable $pkg"
    ok "enabled $pkg"
  fi
}

if want block_camera; then
  set_user_pkg com.tcl.camera disable
elif want enable_camera; then
  set_user_pkg com.tcl.camera enable
else
  echo "NOTE: skip camera"
fi

if want block_browser; then
  set_user_pkg org.chromium.chrome disable
  set_user_pkg com.mediatek.op07.browser disable
elif want enable_browser; then
  set_user_pkg org.chromium.chrome enable
  set_user_pkg com.mediatek.op07.browser enable
else
  echo "NOTE: skip browser"
fi

# BEGIN GENERATED STANDARDS
# --- device standards (pipeline/wizard/device-standards.json) ---
# --- Sherpa-ONNX: tar.bz2 with inner dir containing tokens.txt ---------------
place_sherpa() {
  name=$1; tar=$2
  [ -f "$IN/$tar" ] || fail "sherpa tarball missing: $IN/$tar"
  TMP=$STAGE/.sherpa-$name
  rm -rf "$TMP"; mkdir -p "$TMP"
  tar -xjf "$IN/$tar" -C "$TMP" 2>/dev/null || { [ -x "$BB" ] && "$BB" tar -xjf "$IN/$tar" -C "$TMP"; } \
    || fail "could not unpack sherpa: $name"
  inner="$(find "$TMP" -name tokens.txt 2>/dev/null | head -n 1 | sed 's|/tokens.txt||')"
  [ -n "$inner" ] && [ -f "$inner/tokens.txt" ] || fail "sherpa $name: no tokens.txt after unpack"
  D=/data/data/$NULL_PKG/files/sherpa/$name
  rm -rf "$D"; mkdir -p "$(dirname "$D")"
  cp -a "$inner" "$D" || fail "sherpa copy: $name"
  rm -rf "$TMP"
  ok "sherpa placed: $name"
}

if want flip2burn_mouse; then
  mkdir -p /data/local/flip2
  if [ ! -f /data/local/flip2/flipmouse-speed ]; then
    echo "19" > /data/local/flip2/flipmouse-speed
    ok "flipmouse-speed=19"
  fi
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
  OWNER=$(stat -c %u:%g /data/data/$NULL_PKG 2>/dev/null)
  [ -n "$OWNER" ] || fail "could not stat /data/data/$NULL_PKG"
  if want sherpa-en || want sherpa-uk; then
    chown -R "$OWNER" /data/data/$NULL_PKG/files || fail "chown files"
    restorecon -RF /data/data/$NULL_PKG/files 2>/dev/null
    ok "models owned by $OWNER"
  fi
  if want ime; then
    SP=/data/data/$NULL_PKG/shared_prefs
    mkdir -p "$SP" || fail "mkdir $SP"
    cat > "$STAGE/flip2_null_ime.xml" <<XML
<?xml version='1.0' encoding='utf-8' standalone='yes' ?>
<map>
    <string name="stt_lang">en</string>
</map>
XML
    cp "$STAGE/flip2_null_ime.xml" "$SP/flip2_null_ime.xml" || fail "stt_lang copy"
    chown "$OWNER" "$SP" "$SP/flip2_null_ime.xml" 2>/dev/null
    chmod 771 "$SP"
    chmod 660 "$SP/flip2_null_ime.xml"
    rm -f "$STAGE/flip2_null_ime.xml"
    restorecon -RF "$SP" 2>/dev/null
    ok "stt_lang=en"
  else
    echo "NOTE: skip stt_lang"
  fi
else
  echo "NOTE: skip stt_lang"
fi

if want navoverlay; then
  cmd overlay enable com.tim.flip2.navoverlay 2>/dev/null && ok "nav overlay enabled" || echo "NOTE: could not enable nav overlay"
else
  echo "NOTE: skip nav overlay"
fi
# END GENERATED STANDARDS

# incoming/ stays — a Retry re-run needs it; the page cleans up on success.
echo "DONE: install complete"
