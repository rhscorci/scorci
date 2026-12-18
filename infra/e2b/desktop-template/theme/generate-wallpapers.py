#!/usr/bin/env python3
"""Generate Scorci Paper and Ink blueprint-grid wallpapers (1440x900)."""

from __future__ import annotations

import math
import os
import sys
from pathlib import Path
from PIL import Image, ImageDraw

WIDTH = 1440
HEIGHT = 900
GRID_STEP = 28

THEMES = {
    "paper": {
        "bg": (250, 249, 245, 255),          # #faf9f5 (--bg-paper)
        "glow": (255, 255, 255),             # rgba(255, 255, 255, 0.72)
        "glow_alpha": 0.72,
        "grid": (75, 156, 211, 38),          # rgba(75, 156, 211, 0.15)
        "halftone": (22, 27, 34, 20),        # rgba(22, 27, 34, 0.08)
    },
    "ink": {
        "bg": (18, 21, 27, 255),             # #12151b (--bg-paper)
        "glow": (33, 39, 51),                # rgba(33, 39, 51, 0.55)
        "glow_alpha": 0.55,
        "grid": (107, 182, 232, 28),         # rgba(107, 182, 232, 0.11)
        "halftone": (242, 241, 236, 23),     # rgba(242, 241, 236, 0.09)
    },
}


def render_wallpaper(spec: dict, output_path: Path) -> None:
    base = Image.new("RGBA", (WIDTH, HEIGHT), spec["bg"])

    # Soft radial glow centered at (50%, 18%) fading out at 65% radius
    cx = WIDTH * 0.5
    cy = HEIGHT * 0.18
    max_r = math.hypot(WIDTH, HEIGHT) * 0.45
    glow_layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    px = glow_layer.load()
    gr, gg, gb = spec["glow"]
    max_alpha = spec["glow_alpha"] * 255.0

    for y in range(HEIGHT):
        dy = y - cy
        dy2 = dy * dy
        for x in range(WIDTH):
            dx = x - cx
            dist = math.sqrt(dx * dx + dy2)
            if dist < max_r:
                t = 1.0 - (dist / max_r)
                # Smooth ease-out curve
                alpha = int(max_alpha * (t * t))
                if alpha > 0:
                    px[x, y] = (gr, gg, gb, alpha)

    composed = Image.alpha_composite(base, glow_layer)

    # 28px cyan blueprint grid
    overlay = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    grid_color = spec["grid"]

    for x in range(0, WIDTH, GRID_STEP):
        draw.line([(x, 0), (x, HEIGHT - 1)], fill=grid_color, width=1)
    for y in range(0, HEIGHT, GRID_STEP):
        draw.line([(0, y), (WIDTH - 1, y)], fill=grid_color, width=1)

    # Faint halftone dot accent block in bottom-right corner
    dot_color = spec["halftone"]
    step = 8
    zone_w = 240
    zone_h = 160
    start_x = WIDTH - zone_w
    start_y = HEIGHT - zone_h
    for y in range(start_y, HEIGHT, step):
        for x in range(start_x, WIDTH, step):
            fx = (x - start_x) / zone_w
            fy = (y - start_y) / zone_h
            # Fade in gently toward bottom-right corner
            if fx * fy > 0.18:
                draw.ellipse([x - 1, y - 1, x + 1, y + 1], fill=dot_color)

    final_img = Image.alpha_composite(composed, overlay).convert("RGB")
    final_img.save(output_path, format="PNG", optimize=True)


def main() -> int:
    out_dir = Path(sys.argv[1] if len(sys.argv) > 1 else "/usr/share/scorci/wallpapers")
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, spec in THEMES.items():
        target = out_dir / f"{name}.png"
        render_wallpaper(spec, target)
        print(f"Generated {target} ({WIDTH}x{HEIGHT})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
