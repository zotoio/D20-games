#!/usr/bin/env python3
"""Encode a 10 s proof clip from numbered JPEG frames as an animated WebP."""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image


def main() -> None:
    frames_dir = Path(sys.argv[1])
    out = Path(sys.argv[2])
    frames = sorted(frames_dir.glob("f_*.jpg"))
    if not frames:
        raise SystemExit(f"no frames in {frames_dir}")
    images = [Image.open(p).convert("RGB") for p in frames]
    duration_ms = int(round(10000 / len(images)))
    images[0].save(
        out,
        save_all=True,
        append_images=images[1:],
        duration=duration_ms,
        loop=0,
        quality=72,
        method=4,
    )
    print(out)


if __name__ == "__main__":
    main()
