#!/usr/bin/env bash
# Close SPD, cold open, enter a run, demo S1 keypad (native bypass — no mode switch).
set -euo pipefail
PKG=com.shatteredpixel.shatteredpixeldungeon
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Android KeyEvent (adb input keyevent) — same events Flip2 matrix sends in bypass mode
K_UP=19 K_DOWN=20 K_LEFT=21 K_RIGHT=22
K_CENTER=23
K_NP0=144 K_NP3=151

log() { echo "==> $*"; }
sleep_k() { sleep "${1:-0.4}"; }
key() { adb shell input keyevent "$1" 2>/dev/null; sleep_k "${2:-0.45}"; }
tap() { adb shell input tap "$1" "$2" 2>/dev/null; sleep_k "${3:-0.8}"; }
ok() { key "$K_CENTER" "${1:-1.0}"; sleep_k "${1:-0.6}"; }

adb get-state >/dev/null 2>&1 || { echo "error: adb not ready" >&2; exit 1; }

log "Reload native_keypad_bypass (killall mouse)"
adb shell "su -c 'killall mouse 2>/dev/null; true'" || true
sleep_k 2

log "Close SPD"
adb shell am force-stop "$PKG"
sleep_k 1

log "Open SPD (cold start, am start -S)"
adb shell am start -S -n "$PKG/.android.AndroidLauncher" >/dev/null
sleep_k 8

cap() {
  local tag="$1"
  adb shell screencap -p "/sdcard/spd-demo-${tag}.png" 2>/dev/null
  adb pull "/sdcard/spd-demo-${tag}.png" "/tmp/spd-demo-${tag}.png" 2>/dev/null || true
}

cap "01-title"

log "Title → Play: D-pad down, OK"
for _ in 1 2 3 4; do key "$K_DOWN" 0.2; done
ok 1.2
cap "02-after-play"

log "Intro: tap Enter the Dungeon (logical ~321×428)"
tap 160 380 1.2
ok 1.0
ok 1.0
cap "03-after-intro"

log "Hero: tap Warrior (left icon), OK through any prompts"
tap 55 400 0.8
ok 1.2
ok 1.0
ok 1.0
sleep_k 5
cap "04-dungeon"

log "In-run demo — D-pad, numpad 3, numpad 0 (no input mode change)"
for k in "$K_RIGHT" "$K_RIGHT" "$K_DOWN" "$K_LEFT" "$K_UP"; do key "$k" 0.55; done
key "$K_NP3" 0.55
key "$K_NP0" 0.55
ok 0.4
cap "05-after-moves"

[[ -f "$HERE/flip2-spd-start.html" ]] && adb push "$HERE/flip2-spd-start.html" /sdcard/Download/flip2-spd-controls.html >/dev/null 2>&1 || true

log "native_keypad_bypass:"
adb shell "su -c 'grep native_keypad_bypass /data/local/flip2/gamepad.conf'" 2>/dev/null | tr -d '\r' || true
adb shell dumpsys activity activities 2>/dev/null | grep ResumedActivity | head -1 | tr -d '\r'
log "Screenshots: /tmp/spd-demo-01-title.png … /tmp/spd-demo-05-after-moves.png"
