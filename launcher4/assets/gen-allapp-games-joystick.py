#!/usr/bin/env python3
"""Generate allapp_games.png — joystick inside circular menu badge (stock theme)."""
from pathlib import Path
import struct
import zlib
import math


def write_png(path, w, h, pixels):
    rows = []
    for y in range(h):
        row = bytes([0])
        for x in range(w):
            r, g, b, a = pixels[y][x]
            row += bytes((r, g, b, a))
        rows.append(row)
    raw = b"".join(rows)

    def chunk(tag, data):
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    path.write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


W = H = 50
CX, CY = 24.5, 24.5
R_OUTER = 24.0
R_RING_IN = 21.0  # inner edge of colored ring (like stock allapp_* icons)

# Match launcher menu badge: colored ring + light inner (tools/contacts pattern)
RING = (233, 118, 38, 255)
RING_SOFT = (245, 145, 55, 255)
INNER = (255, 255, 255, 255)

base_dark = (150, 52, 20, 255)
base_mid = (210, 78, 26, 255)
stick_col = (88, 48, 30, 255)
ball_col = (235, 88, 32, 255)
ball_hi = (255, 170, 100, 255)


def dist(x, y):
    return math.hypot(x - CX, y - CY)


def in_round_rect(x, y, x0, y0, x1, y1, r):
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    corners = [(x0 + r, y0 + r), (x1 - r, y0 + r), (x0 + r, y1 - r), (x1 - r, y1 - r)]
    rad2 = r * r
    if x < x0 + r and y < y0 + r:
        return (x - corners[0][0]) ** 2 + (y - corners[0][1]) ** 2 <= rad2
    if x > x1 - r and y < y0 + r:
        return (x - corners[1][0]) ** 2 + (y - corners[1][1]) ** 2 <= rad2
    if x < x0 + r and y > y1 - r:
        return (x - corners[2][0]) ** 2 + (y - corners[2][1]) ** 2 <= rad2
    if x > x1 - r and y > y1 - r:
        return (x - corners[3][0]) ** 2 + (y - corners[3][1]) ** 2 <= rad2
    return True


def circle(x, y, cx, cy, r):
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def joystick_glyph(x, y):
    """Rect-base joystick, scaled/centered for inner circle."""
    gx = (x - CX) * 0.92 + CX
    gy = (y - CY) * 0.88 + CY + 2

    BX0, BX1, BY0, BY1 = 14, 35, 30, 41
    if in_round_rect(gx, gy, BX0, BY0, BX1, BY1, 2.5):
        if gy >= BY1 - 2 or gx <= BX0 + 1 or gx >= BX1 - 1:
            return base_dark
        return base_mid

    # Knob on top of shaft (evaluate knob before shaft so it is not covered)
    if circle(gx, gy, 24.5, 14.5, 6.5):
        if circle(gx, gy, 22.0, 12.0, 2.0):
            return ball_hi
        return ball_col

    sx, sy, bx, by = 24.5, 29.0, 24.5, 20.0
    dx, dy = bx - sx, by - sy
    len2 = dx * dx + dy * dy
    if len2 > 0:
        t = max(0, min(1, ((gx - sx) * dx + (gy - sy) * dy) / len2))
        px, py = sx + t * dx, sy + t * dy
        if math.hypot(gx - px, gy - py) <= 2.4 and 20 <= gy <= 30:
            return stick_col

    return None


def pixel(x, y):
    d = dist(x, y)
    if d > R_OUTER + 0.5:
        return (0, 0, 0, 0)
    if d > R_OUTER - 0.5:
        alpha = int(255 * max(0, R_OUTER + 0.5 - d))
        return (*RING[:3], alpha)
    if d > R_RING_IN:
        t = (d - R_RING_IN) / (R_OUTER - R_RING_IN)
        if t < 0.5:
            return RING_SOFT
        return RING
    glyph = joystick_glyph(x, y)
    if glyph is not None:
        return glyph
    return INNER


pixels = [[pixel(float(x), float(y)) for x in range(W)] for y in range(H)]
out = Path(__file__).resolve().parent / "allapp_games.png"
write_png(out, W, H, pixels)
print(f"wrote {out} ({out.stat().st_size} bytes)")
