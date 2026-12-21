# SPD Flip2 control bake-off results

Score = 0.45·ease + 0.35·(100−travel_norm) + 0.20·(100−click_norm).

## Logic gate

| State | Move | Confirm | Wait | Inventory | Back |
|-------|------|---------|------|-----------|------|
| Dungeon | D-pad / numpad | scheme | bound | bound | Back |
| Menu | D-pad | OK | — | — | Back |

```mermaid
stateDiagram-v2
  [*] --> Dungeon
  Dungeon --> Menu
  Menu --> Dungeon: Back
  Dungeon --> Dialog
  Dialog --> Dungeon: OK
```

## Rankings

| Rank | ID | Scheme | Score | Ease | Clicks | Travel |
|------|-----|--------|-------|------|--------|--------|
| 1 | **S1** | D-pad purist | 97.75 | 95 | 160 | 238.0 |
| 2 | **S4** | SPD keyboard mirror | 97.75 | 95 | 160 | 238.0 |
| 3 | **S6** | Five-hub | 96.4 | 92 | 160 | 238.0 |
| 4 | **S3** | Dual-cluster | 94.17 | 92 | 160 | 250.0 |
| 5 | **S7** | Diagonal fighter | 92.82 | 89 | 160 | 250.0 |
| 6 | **S8** | Menu-first | 92.0 | 86 | 162 | 242.0 |
| 7 | **S5** | OK-centric | 83.19 | 94 | 174 | 278.0 |
| 8 | **S9** | Minimal travel hub | 70.87 | 92 | 180 | 324.0 |
| 9 | **S2** | Numpad purist | 61.74 | 95 | 202 | 324.0 |
| 10 | **S10** | Native bypass baseline | 57.72 | 87 | 163 | 426.0 |

## Winner: **S1 — D-pad purist**

SPD Settings → Bindings: Inventory→* (Star), Examine→# (Pound).

Runner-up: **S4** (97.75).

**Bake-off complete** (2026-12-20). Shipped hybrid default (alpha.40+); S1 for bypass-only.

Graphic: [flip2-spd-controls.html](flip2-spd-controls.html) · hosted: [flip2burn.online/docs/spd-controls.html](https://flip2burn.online/docs/spd-controls.html) (after site deploy)

