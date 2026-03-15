from __future__ import annotations

import math
import os
import struct
import zlib
from pathlib import Path


def clamp(value: float) -> int:
    return max(0, min(255, int(round(value))))


def blend(a: tuple[int, int, int], b: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(clamp(a[i] + (b[i] - a[i]) * t) for i in range(3))


def draw_circle(pixels, width, height, cx, cy, radius, color):
    x0 = max(0, int(cx - radius - 1))
    x1 = min(width - 1, int(cx + radius + 1))
    y0 = max(0, int(cy - radius - 1))
    y1 = min(height - 1, int(cy + radius + 1))

    radius_sq = radius * radius
    edge = max(1.0, radius * 0.06)
    for y in range(y0, y1 + 1):
      for x in range(x0, x1 + 1):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            dist_sq = dx * dx + dy * dy
            if dist_sq > (radius + edge) * (radius + edge):
                continue
            if dist_sq <= radius_sq:
                alpha = 1.0
            else:
                dist = math.sqrt(dist_sq)
                alpha = max(0.0, min(1.0, 1.0 - (dist - radius) / edge))

            base = pixels[y][x]
            pixels[y][x] = tuple(
                clamp(base[i] * (1.0 - alpha) + color[i] * alpha) for i in range(3)
            )


def draw_ring(pixels, width, height, cx, cy, outer_radius, inner_radius, color):
    x0 = max(0, int(cx - outer_radius - 1))
    x1 = min(width - 1, int(cx + outer_radius + 1))
    y0 = max(0, int(cy - outer_radius - 1))
    y1 = min(height - 1, int(cy + outer_radius + 1))

    outer_sq = outer_radius * outer_radius
    inner_sq = inner_radius * inner_radius
    feather = max(1.0, outer_radius * 0.05)
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            dx = x + 0.5 - cx
            dy = y + 0.5 - cy
            dist_sq = dx * dx + dy * dy
            if dist_sq > (outer_radius + feather) * (outer_radius + feather):
                continue
            if dist_sq < (inner_radius - feather) * (inner_radius - feather):
                continue

            dist = math.sqrt(dist_sq)
            if inner_radius <= dist <= outer_radius:
                alpha = 1.0
            elif dist < inner_radius:
                alpha = max(0.0, min(1.0, 1.0 - (inner_radius - dist) / feather))
            else:
                alpha = max(0.0, min(1.0, 1.0 - (dist - outer_radius) / feather))

            base = pixels[y][x]
            pixels[y][x] = tuple(
                clamp(base[i] * (1.0 - alpha) + color[i] * alpha) for i in range(3)
            )


def write_png(path: Path, width: int, height: int, pixels):
    raw = bytearray()
    for row in pixels:
        raw.append(0)
        for r, g, b in row:
            raw.extend((r, g, b, 255))

    compressed = zlib.compress(bytes(raw), 9)

    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", compressed) + chunk(b"IEND", b"")
    path.write_bytes(png)


def make_canvas(width: int, height: int, top_color, bottom_color):
    pixels = []
    for y in range(height):
        t = y / max(1, height - 1)
        row_color = blend(top_color, bottom_color, t)
        row = []
        for x in range(width):
            horizontal = 0.08 * math.sin((x / max(1, width - 1)) * math.pi)
            color = blend(row_color, (255, 250, 240), horizontal)
            row.append(color)
        pixels.append(row)
    return pixels


def make_icon(path: Path):
    width = height = 1024
    pixels = make_canvas(width, height, (244, 239, 228), (255, 223, 196))
    draw_circle(pixels, width, height, 512, 512, 320, (216, 92, 61))
    draw_ring(pixels, width, height, 512, 512, 320, 244, (255, 221, 197))
    draw_circle(pixels, width, height, 512, 512, 152, (255, 248, 238))
    draw_circle(pixels, width, height, 350, 280, 84, (247, 214, 167))
    draw_circle(pixels, width, height, 735, 765, 72, (255, 208, 194))
    write_png(path, width, height, pixels)


def make_splash(path: Path):
    width, height = 1242, 2436
    pixels = make_canvas(width, height, (244, 239, 228), (250, 225, 203))
    draw_circle(pixels, width, height, 950, 380, 210, (247, 214, 167))
    draw_circle(pixels, width, height, 270, 1900, 180, (255, 208, 194))
    draw_circle(pixels, width, height, width / 2, height / 2 - 120, 210, (216, 92, 61))
    draw_ring(pixels, width, height, width / 2, height / 2 - 120, 210, 156, (255, 221, 197))
    draw_circle(pixels, width, height, width / 2, height / 2 - 120, 94, (255, 248, 238))
    write_png(path, width, height, pixels)


def make_adaptive_icon(path: Path):
    width = height = 1024
    pixels = make_canvas(width, height, (244, 239, 228), (244, 239, 228))
    draw_circle(pixels, width, height, 512, 512, 270, (216, 92, 61))
    draw_ring(pixels, width, height, 512, 512, 270, 205, (255, 221, 197))
    draw_circle(pixels, width, height, 512, 512, 126, (255, 248, 238))
    write_png(path, width, height, pixels)


def main():
    root = Path(__file__).resolve().parents[1]
    assets = root / "assets"
    os.makedirs(assets, exist_ok=True)
    make_icon(assets / "icon.png")
    make_splash(assets / "splash.png")
    make_adaptive_icon(assets / "adaptive-icon.png")


if __name__ == "__main__":
    main()
