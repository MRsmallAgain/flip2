#!/usr/bin/env python3
"""SPD Flip2 control scheme bake-off: clicks, thumb travel, ease score."""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable

HERE = Path(__file__).resolve().parent

KEY_POS: dict[str, tuple[float, float]] = {
    "DPAD_UP": (2, 5),
    "DPAD_DOWN": (2, 7),
    "DPAD_LEFT": (1, 6),
    "DPAD_RIGHT": (3, 6),
    "OK": (3, 8),
    "BACK": (1, 8),
    "0": (4, 8),
    "1": (4, 4),
    "2": (5, 4),
    "3": (6, 4),
    "4": (4, 5),
    "5": (5, 5),
    "6": (6, 5),
    "7": (4, 6),
    "8": (5, 6),
    "9": (6, 6),
    "STAR": (2, 8),
    "POUND": (4, 9),
}

MOVE_CARD_KEYS = ["DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT"]
MOVE_DIAG_KEYS = ["1", "3", "7", "9"]

WORKLOAD_COUNTS: dict[str, int] = {
    "move_card": 70,
    "move_diag": 10,
    "wait": 12,
    "menu_nav": 24,
    "confirm": 20,
    "open_inv": 6,
    "close_inv": 6,
    "examine": 4,
    "back_sub": 8,
}


def manhattan(a: tuple[float, float], b: tuple[float, float]) -> float:
    return abs(a[0] - b[0]) + abs(a[1] - b[1])


def pos(key: str) -> tuple[float, float]:
    return KEY_POS[key]


def cycle(keys: list[str], n: int) -> str:
    return keys[n % len(keys)]


@dataclass
class Scheme:
    sid: str
    name: str
    notes: str
    resolve: Callable[[str, int], list[str]]
    ease_base: int = 100
    ease_penalties: list[tuple[str, int]] = field(default_factory=list)
    extra_clicks: int = 0
    extra_travel_keys: list[str] = field(default_factory=list)
    bindings_note: str = ""


def sim_scheme(scheme: Scheme) -> tuple[int, float, int]:
    keys_pressed: list[str] = []
    idx = {"move_card": 0, "move_diag": 0, "menu_nav": 0}

    for action, count in WORKLOAD_COUNTS.items():
        for i in range(count):
            if action in idx:
                keys_pressed.extend(scheme.resolve(action, idx[action]))
                idx[action] += 1
            else:
                keys_pressed.extend(scheme.resolve(action, i))

    keys_pressed.extend(scheme.extra_travel_keys)
    clicks = len(keys_pressed) + scheme.extra_clicks

    travel = 0.0
    for a, b in zip(keys_pressed, keys_pressed[1:]):
        travel += manhattan(pos(a), pos(b))

    ease = scheme.ease_base
    for _, pen in scheme.ease_penalties:
        ease -= pen
    ease = max(0, min(100, ease))

    return clicks, travel, ease


def scheme_s1() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["STAR"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["POUND"]
        return ["OK"]

    return Scheme(
        "S1",
        "D-pad purist",
        "D-pad move; wait 0; OK confirm; * inv # examine",
        resolve,
        ease_penalties=[("star_pound_bind", 5)],
        bindings_note="SPD Settings → Bindings: Inventory→* (Star), Examine→# (Pound).",
    )


def scheme_s2() -> Scheme:
    num_card = ["2", "4", "6", "8"]

    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(num_card, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["8", "2"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return []
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["7"]
        return ["OK"]

    return Scheme(
        "S2",
        "Numpad purist",
        "Numpad 2/4/6/8; inventory via hero menu",
        resolve,
        ease_penalties=[("inv_menu", 5)],
        extra_clicks=6 * 4,
        extra_travel_keys=["5", "OK", "DPAD_DOWN", "OK"] * 6,
        bindings_note="Open inventory from hero panel (extra taps).",
    )


def scheme_s3() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["5"]
        if action == "open_inv":
            return ["STAR"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["6"]
        return ["5"]

    return Scheme(
        "S3",
        "Dual-cluster",
        "D-pad move; 5 confirm; 0 wait; * inv",
        resolve,
        ease_penalties=[("star_bind", 5), ("diag_numpad", 3)],
        bindings_note="Bind Inventory→*. Confirm with numpad 5; menus still OK-friendly.",
    )


def scheme_s4() -> Scheme:
    s = scheme_s1()
    return Scheme("S4", "SPD keyboard mirror", "Same layout as S1; desktop labels", s.resolve, ease_penalties=s.ease_penalties.copy(), bindings_note=s.bindings_note)


def scheme_s5() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["DPAD_DOWN", "OK", "DPAD_DOWN", "OK"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return []
        return ["OK"]

    return Scheme(
        "S5",
        "OK-centric",
        "OK everywhere; pause-menu inventory",
        resolve,
        ease_penalties=[("no_examine", 2), ("inv_path", 4)],
        bindings_note="Inventory via in-game pause/hero menu.",
    )


def scheme_s6() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["5"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["0"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["POUND"]
        return ["OK"]

    return Scheme(
        "S6",
        "Five-hub",
        "Wait 5; confirm OK; inv 0",
        resolve,
        ease_penalties=[("pound_bind", 5), ("inv_on_0", 3)],
        bindings_note="Wait on 5; bind Inventory to 0.",
    )


def scheme_s7() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["9"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["7"]
        return ["OK"]

    return Scheme(
        "S7",
        "Diagonal fighter",
        "Diags heavy; inv 9",
        resolve,
        ease_penalties=[("inv_far", 8), ("diag_travel", 3)],
        bindings_note="Bind Inventory to 9; high travel.",
    )


def scheme_s8() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS, i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["2", "2"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return []
        return ["OK"]

    return Scheme(
        "S8",
        "Menu-first",
        "Double-tap 2 inventory",
        resolve,
        ease_penalties=[("double_tap", 12), ("no_examine", 2)],
        bindings_note="Not recommended (double-tap unreliable).",
    )


def scheme_s9() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(["2", "4", "6", "8"], i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["8", "2"], i)]
        if action == "confirm":
            return ["OK"]
        if action == "open_inv":
            return ["5", "DPAD_DOWN", "OK", "DPAD_DOWN", "OK"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return []
        return ["OK"]

    return Scheme(
        "S9",
        "Minimal travel hub",
        "Numpad-only move; menu inv",
        resolve,
        ease_penalties=[("inv_menu", 6), ("no_examine", 2)],
        bindings_note="All movement on numpad; inventory via menu.",
    )


def scheme_s10() -> Scheme:
    def resolve(action: str, i: int) -> list[str]:
        if action == "move_card":
            return [cycle(MOVE_CARD_KEYS + ["2", "4", "6", "8"], i)]
        if action == "move_diag":
            return [cycle(MOVE_DIAG_KEYS, i)]
        if action == "wait":
            return ["0"]
        if action == "menu_nav":
            return [cycle(["DPAD_DOWN", "DPAD_UP"], i)]
        if action == "confirm":
            return [cycle(["OK", "5"], i)]
        if action == "open_inv":
            return ["STAR"] if i % 2 == 0 else ["5", "OK"]
        if action == "close_inv" or action == "back_sub":
            return ["BACK"]
        if action == "examine":
            return ["POUND"] if i % 2 == 0 else ["6"]
        return ["OK"]

    return Scheme(
        "S10",
        "Native bypass baseline",
        "Mixed dpad+numpad habits",
        resolve,
        ease_penalties=[("mode_mix", 8), ("star_pound", 5)],
        bindings_note="Baseline comparison only.",
    )


def normalize(vals: list[float]) -> list[float]:
    lo, hi = min(vals), max(vals)
    if hi == lo:
        return [50.0] * len(vals)
    return [(v - lo) / (hi - lo) * 100.0 for v in vals]


KEY_LAYOUT: dict[str, tuple[float, float, float, float]] = {
    "DPAD_UP": (40, 30, 36, 28),
    "DPAD_LEFT": (8, 62, 36, 28),
    "DPAD_RIGHT": (72, 62, 36, 28),
    "DPAD_DOWN": (40, 94, 36, 28),
    "1": (130, 24, 32, 26),
    "2": (168, 24, 32, 26),
    "3": (206, 24, 32, 26),
    "4": (130, 56, 32, 26),
    "5": (168, 56, 32, 26),
    "6": (206, 56, 32, 26),
    "7": (130, 88, 32, 26),
    "8": (168, 88, 32, 26),
    "9": (206, 88, 32, 26),
    "0": (168, 120, 32, 26),
    "STAR": (130, 120, 32, 26),
    "POUND": (206, 120, 32, 26),
    "BACK": (8, 150, 48, 28),
    "OK": (72, 150, 48, 28),
}

KEY_DIGIT: dict[str, str] = {
    "DPAD_UP": "↑", "DPAD_DOWN": "↓", "DPAD_LEFT": "←", "DPAD_RIGHT": "→",
    "BACK": "Bk", "OK": "OK", "STAR": "*", "POUND": "#",
}

ALL_VIS_KEYS = list(KEY_LAYOUT.keys())


def build_scheme_visuals() -> dict[str, dict[str, str]]:
    arr = {k: v for k, v in [
        ("DPAD_UP", "↑"), ("DPAD_DOWN", "↓"), ("DPAD_LEFT", "←"), ("DPAD_RIGHT", "→")]}
    empty_pad = {str(n): "" for n in range(10)}
    diag_only = {str(n): ("Diag" if str(n) in "1379" else "") for n in range(10)}

    schemes: dict[str, dict[str, str]] = {}
    schemes["S1"] = {**arr, **diag_only, "0": "Wait", "STAR": "Inv", "POUND": "Ex", "OK": "OK", "BACK": "Back"}
    schemes["S2"] = {
        "1": "Diag", "2": "↑", "3": "Diag", "4": "←", "5": "", "6": "→", "7": "Ex", "8": "↓", "9": "Diag",
        "0": "Wait", "OK": "OK", "BACK": "Back", "DPAD_UP": "", "DPAD_DOWN": "", "DPAD_LEFT": "", "DPAD_RIGHT": "",
        "STAR": "", "POUND": "",
    }
    schemes["S3"] = {**arr, **diag_only, "5": "OK", "6": "Ex", "0": "Wait", "STAR": "Inv", "OK": "Menu", "BACK": "Back", "POUND": ""}
    schemes["S4"] = dict(schemes["S1"])
    schemes["S5"] = {**arr, **diag_only, "0": "Wait", "OK": "OK", "BACK": "Back", "STAR": "", "POUND": ""}
    schemes["S6"] = {**arr, "1": "Diag", "2": "", "3": "Diag", "4": "", "5": "Wait", "6": "", "7": "", "8": "",
                     "9": "", "0": "Inv", "OK": "OK", "POUND": "Ex", "BACK": "Back", "STAR": ""}
    schemes["S7"] = {**arr, **diag_only, "9": "Inv", "7": "Ex", "0": "Wait", "OK": "OK", "BACK": "Back", "STAR": "", "POUND": ""}
    schemes["S8"] = {**arr, **diag_only, "2": "Inv×2", "0": "Wait", "OK": "OK", "BACK": "Back", "STAR": "", "POUND": ""}
    schemes["S9"] = {
        "DPAD_UP": "Menu", "DPAD_DOWN": "Menu", "DPAD_LEFT": "Menu", "DPAD_RIGHT": "Menu",
        "1": "Diag", "2": "↑", "3": "Diag", "4": "←", "5": "Menu", "6": "→", "7": "Diag", "8": "↓", "9": "Diag",
        "0": "Wait", "OK": "OK", "BACK": "Back", "STAR": "", "POUND": "",
    }
    schemes["S10"] = {
        **arr, "1": "Diag", "2": "↑", "3": "Diag", "4": "←", "5": "OK", "6": "Ex", "7": "Diag", "8": "↓", "9": "Diag",
        "0": "Wait", "OK": "OK", "STAR": "Inv", "POUND": "Ex", "BACK": "Back",
    }
    # Shipped default (alpha.40+): D-pad cursor, numpad→virtual gamepad — not in bake-off rankings.
    pad_move = {str(n): "Move" for n in range(10)}
    schemes["HYBRID"] = {
        "DPAD_UP": "Cur↑", "DPAD_DOWN": "Cur↓", "DPAD_LEFT": "Cur←", "DPAD_RIGHT": "Cur→",
        **pad_move,
        "0": "B Wait", "5": "A", "STAR": "Y Inv", "POUND": "RT Ex",
        "OK": "Click", "BACK": "Back",
    }
    for sid in schemes:
        for k in ALL_VIS_KEYS:
            schemes[sid].setdefault(k, "")
    return schemes


def write_html(path: Path, rows: list[dict], winner: dict) -> None:
    scheme_visuals = build_scheme_visuals()
    scheme_labels = {r["id"]: r["name"] for r in rows}
    scheme_labels["HYBRID"] = "Hybrid portrait cursor + gamepad (shipped default)"
    schemes_js = json.dumps(scheme_labels)
    visuals_json = json.dumps(scheme_visuals)
    key_digit_json = json.dumps(KEY_DIGIT)
    win_id = winner["id"]
    top_rows = "".join(f'<tr><td>{r["id"]}</td><td>{r["score"]}</td><td>{r["clicks"]}</td><td>{r["travel"]}</td></tr>' for r in rows[:5])

    key_svg_parts: list[str] = []
    for kid, (x, y, w, h) in KEY_LAYOUT.items():
        cx, cy = x + w / 2, y + h / 2
        fs = "9" if kid in ("BACK", "STAR", "POUND") else "10"
        digit = KEY_DIGIT.get(kid, kid if len(kid) == 1 else "")
        key_svg_parts.append(
            f'<rect class="key" data-key="{kid}" x="{x}" y="{y}" width="{w}" height="{h}" rx="4" fill="#4a5568"/>'
            f'<text class="lbl" data-key="{kid}" x="{cx}" y="{cy + 3}" text-anchor="middle" fill="#fff" font-size="{fs}">{digit}</text>'
        )
    keys_svg = "\n      ".join(key_svg_parts)

    html = f'''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Flip2 — Shattered PD controls ({win_id})</title>
<style>
  :root {{ --move:#3d9a5c; --confirm:#3a7bd5; --wait:#d4a72c; --ui:#9b59b6; --back:#7f8c8d; --other:#4a5568; --phone:#1a1a2e; --screen:#0f3460; }}
  body {{ font-family: system-ui, sans-serif; background:#12121a; color:#e8e8f0; margin:0; padding:1rem; }}
  h1 {{ font-size:1.25rem; }}
  .meta {{ color:#aaa; font-size:0.9rem; }}
  .wrap {{ display:flex; flex-wrap:wrap; gap:1.5rem; }}
  .phone {{ width:321px; max-width:100%; background:var(--phone); border-radius:12px; padding:12px; }}
  .screen {{ height:200px; background:var(--screen); border-radius:6px; margin-bottom:10px; display:flex; align-items:center; justify-content:center; font-size:0.75rem; color:#8899aa; text-align:center; }}
  svg {{ width:100%; }}
  .legend span {{ display:inline-block; width:12px; height:12px; border-radius:2px; margin-right:4px; }}
  select {{ margin:0.5rem 0; padding:0.35rem; background:#222; color:#eee; }}
  table {{ border-collapse:collapse; font-size:0.85rem; }}
  th, td {{ border:1px solid #333; padding:0.35rem 0.6rem; }}
</style>
</head>
<body>
<h1>Shattered Pixel Dungeon — Flip2 keypad</h1>
	<p class="meta" id="schemeDesc">Default overlay: <strong>HYBRID</strong> (flip2burnMouse shipped in alpha.40+). Bake-off winner among bypass schemes: <strong>{win_id}</strong> (score {winner["score"]}).</p>
<label>Overlay scheme: <select id="scheme"></select></label>
<div class="wrap">
  <div class="phone">
    <div class="screen">SPD · 321×428 logical<br>D-pad + numpad (portrait)</div>
    <svg id="keypad" viewBox="0 0 320 280" xmlns="http://www.w3.org/2000/svg">
      <rect width="320" height="280" rx="8" fill="#16213e"/>
      {keys_svg}
    </svg>
  </div>
  <div>
    <p class="legend"><span style="background:var(--move)"></span>Move <span style="background:var(--confirm)"></span>Confirm <span style="background:var(--wait)"></span>Wait <span style="background:var(--ui)"></span>Inv/Ex <span style="background:var(--back)"></span>Back</p>
    <h2>Top schemes</h2><table><tr><th>ID</th><th>Score</th><th>Clicks</th><th>Travel</th></tr>{top_rows}</table>
    <p><a href="control-bakeoff-results.md" style="color:#7af">Full results</a></p>
  </div>
</div>
<script>
const schemes = {schemes_js};
const schemeVisuals = {visuals_json};
const keyDigit = {key_digit_json};
const COLORS = {{ move:"#3d9a5c", confirm:"#3a7bd5", wait:"#d4a72c", ui:"#9b59b6", back:"#7f8c8d", other:"#4a5568" }};
	function roleFromTag(tag) {{
	  if (!tag) return "other";
	  const t = String(tag).toLowerCase();
	  if (t === "bk" || t === "back") return "back";
	  if (t.startsWith("cur")) return "confirm";
	  if (t === "move" || /^[↑↓←→]/.test(tag) || t === "diag") return "move";
	  if (t === "wait" || t.includes("wait")) return "wait";
	  if (t === "ok" || t === "click" || t === "menu" || t === "a") return "confirm";
	  if (t.includes("inv") || t.includes("ex") || t.startsWith("y ") || t.startsWith("rt ")) return "ui";
	  return "other";
	}}
function digitFor(k) {{
  if (keyDigit[k] !== undefined) return keyDigit[k];
  return k.length === 1 ? k : "";
}}
	function applyScheme(id) {{
	  const map = schemeVisuals[id] || schemeVisuals["HYBRID"] || schemeVisuals["{win_id}"];
  document.querySelectorAll("rect.key").forEach(rect => {{
    const k = rect.getAttribute("data-key");
    const tag = map[k] || "";
    rect.setAttribute("fill", COLORS[roleFromTag(tag)]);
  }});
  document.querySelectorAll("text.lbl").forEach(el => {{
    const k = el.getAttribute("data-key");
    const tag = map[k] || "";
    const d = digitFor(k);
    el.textContent = tag || d;
    el.setAttribute("font-size", tag && tag.length > 3 ? "8" : "10");
  }});
}}
const sel = document.getElementById("scheme");
const desc = document.getElementById("schemeDesc");
Object.entries(schemes).forEach(([id, name]) => {{
  const o = document.createElement("option");
  o.value = id;
  o.textContent = id + " — " + name;
  if (id === "HYBRID") o.selected = true;
  sel.appendChild(o);
}});
function onSchemeChange() {{
  applyScheme(sel.value);
  desc.innerHTML = "Showing: <strong>" + sel.value + " — " + (schemes[sel.value] || "") + "</strong>. Colors = role; text = action or key.";
}}
sel.addEventListener("change", onSchemeChange);
onSchemeChange();
</script>
</body>
</html>'''
    path.write_text(html, encoding="utf-8")


def main() -> None:
    schemes = [scheme_s1(), scheme_s2(), scheme_s3(), scheme_s4(), scheme_s5(), scheme_s6(), scheme_s7(), scheme_s8(), scheme_s9(), scheme_s10()]
    rows = []
    for s in schemes:
        c, t, e = sim_scheme(s)
        rows.append({"id": s.sid, "name": s.name, "notes": s.notes, "bindings_note": s.bindings_note, "clicks": c, "travel": round(t, 2), "ease": e})
    clicks = [r["clicks"] for r in rows]
    travels = [r["travel"] for r in rows]
    eases = [r["ease"] for r in rows]
    c_norm = normalize(clicks)
    t_norm = normalize(travels)
    for i, r in enumerate(rows):
        r["score"] = round(0.45 * eases[i] + 0.35 * (100.0 - t_norm[i]) + 0.20 * (100.0 - c_norm[i]), 2)
    rows.sort(key=lambda x: x["score"], reverse=True)
    winner = rows[0]
    out_json = HERE / "control-bakeoff-results.json"
    out_md = HERE / "control-bakeoff-results.md"
    out_html = HERE / "flip2-spd-controls.html"
    payload = {"workload": WORKLOAD_COUNTS, "weights": {"ease": 0.45, "travel": 0.35, "clicks": 0.20}, "ranked": rows, "winner_id": winner["id"]}
    out_json.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    md_lines = ["# SPD Flip2 control bake-off results", "", "Score = 0.45·ease + 0.35·(100−travel_norm) + 0.20·(100−click_norm).", "", "## Logic gate", "", "| State | Move | Confirm | Wait | Inventory | Back |", "|-------|------|---------|------|-----------|------|", "| Dungeon | D-pad / numpad | scheme | bound | bound | Back |", "| Menu | D-pad | OK | — | — | Back |", "", "```mermaid", "stateDiagram-v2", "  [*] --> Dungeon", "  Dungeon --> Menu", "  Menu --> Dungeon: Back", "  Dungeon --> Dialog", "  Dialog --> Dungeon: OK", "```", "", "## Rankings", "", "| Rank | ID | Scheme | Score | Ease | Clicks | Travel |", "|------|-----|--------|-------|------|--------|--------|"]
    for rank, r in enumerate(rows, 1):
        md_lines.append(f'| {rank} | **{r["id"]}** | {r["name"]} | {r["score"]} | {r["ease"]} | {r["clicks"]} | {r["travel"]} |')
    md_lines.extend(["", f"## Winner: **{winner['id']} — {winner['name']}**", "", winner["bindings_note"], "", f"Runner-up: **{rows[1]['id']}** ({rows[1]['score']}).", "", "Graphic: [flip2-spd-controls.html](flip2-spd-controls.html)", ""])
    out_md.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    write_html(out_html, rows, winner)
    print(f"Winner: {winner['id']} ({winner['name']}) score={winner['score']}")


if __name__ == "__main__":
    main()
