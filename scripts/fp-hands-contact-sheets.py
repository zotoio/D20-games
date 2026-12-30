#!/usr/bin/env python3
"""Build before/after contact sheets for the first-person hands proof set."""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parents[1]

PAIRS = [
    ("aegis-island", "docs/qa/fp-hands", ["rifle-hip", "rifle-ads", "rifle-reload", "scatter-hip", "rail-hip", "arc-hip", "mobile-rifle-hip"]),
    ("quiet-hours", "docs/qa/fp-hands", ["desk-lantern-hip", "desk-lantern-idle", "desk-pencil-use", "mobile-lantern-hip"]),
    ("highland-fury", "docs/qa/fp-hands", ["desk-boar-hip", "desk-amber-hip", "desk-kelp-hip", "desk-boar-use", "mobile-boar-hip"]),
    ("helios-drift", "docs/qa/fp-hands", ["desk-cutter-hip", "desk-pulse-hip", "desk-cutter-use", "mobile-cutter-hip"]),
    ("beach-cows", "docs/qa/fp-hands", ["desk-brush-hip", "desk-brush-use", "mobile-brush-hip"]),
]


def load(path: Path, size: tuple[int, int]) -> Image.Image:
    if not path.exists():
        img = Image.new("RGB", size, (24, 24, 28))
        draw = ImageDraw.Draw(img)
        draw.text((16, 16), f"missing {path.name}", fill=(220, 220, 220))
        return img
    img = Image.open(path).convert("RGB")
    img.thumbnail(size, Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", size, (12, 12, 14))
    canvas.paste(img, ((size[0] - img.width) // 2, (size[1] - img.height) // 2))
    return canvas


def sheet_for(game: str, rel: str, names: list[str]) -> Path:
    root = REPO / "games" / game / rel
    cell = (640, 360)
    pad = 16
    label_h = 28
    cols = 2
    rows = len(names)
    width = pad + cols * (cell[0] + pad)
    height = pad + rows * (cell[1] + label_h + pad) + 36
    sheet = Image.new("RGB", (width, height), (18, 18, 22))
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    draw.text((pad, 10), f"{game}  before | after", fill=(230, 230, 230), font=font)
    y = 36
    for name in names:
        before = load(root / "before" / f"{name}.jpg", cell)
        after = load(root / "after" / f"{name}.jpg", cell)
        sheet.paste(before, (pad, y + label_h))
        sheet.paste(after, (pad + cell[0] + pad, y + label_h))
        draw.text((pad, y + 6), f"before  {name}", fill=(200, 200, 200), font=font)
        draw.text((pad + cell[0] + pad, y + 6), f"after  {name}", fill=(200, 200, 200), font=font)
        y += cell[1] + label_h + pad
    out = root / "contact-sheet.jpg"
    sheet.save(out, quality=88)
    return out


def main() -> None:
    written = []
    for game, rel, names in PAIRS:
        written.append(str(sheet_for(game, rel, names)))
    print("\n".join(written))


if __name__ == "__main__":
    main()
