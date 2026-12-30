#!/usr/bin/env python3
"""Measure viewmodel coverage by differencing a frame with and without the hands."""
from __future__ import annotations

import json
import sys
from pathlib import Path

from PIL import Image


def coverage(shown_path: Path, hidden_path: Path) -> dict[str, float | str]:
    shown = Image.open(shown_path).convert("RGB")
    hidden = Image.open(hidden_path).convert("RGB")
    if shown.size != hidden.size:
        raise SystemExit(f"size mismatch {shown.size} vs {hidden.size}")
    w, h = shown.size
    sp = shown.load()
    hp = hidden.load()
    cx0, cx1 = int(w * 0.15), int(w * 0.85)
    cy0, cy1 = int(h * 0.15), int(h * 0.85)
    occupied = 0
    center_occupied = 0
    center_total = max(1, (cx1 - cx0) * (cy1 - cy0))
    for y in range(h):
        for x in range(w):
            a = sp[x, y]
            b = hp[x, y]
            if abs(a[0] - b[0]) + abs(a[1] - b[1]) + abs(a[2] - b[2]) < 28:
                continue
            occupied += 1
            if cx0 <= x < cx1 and cy0 <= y < cy1:
                center_occupied += 1
    total = w * h
    return {
        "resolution": f"{w}x{h}",
        "coveragePct": round(occupied * 100 / total, 2),
        "centerClearPct": round(100 - center_occupied * 100 / center_total, 2),
    }


def main() -> None:
    shown, hidden = Path(sys.argv[1]), Path(sys.argv[2])
    print(json.dumps(coverage(shown, hidden)))


if __name__ == "__main__":
    main()
