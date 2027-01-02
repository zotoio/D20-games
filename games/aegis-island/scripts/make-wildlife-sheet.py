#!/usr/bin/env python3
"""Compose a turntable contact sheet from docs/qa/wildlife/turntable/*-0..3.png."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "docs" / "qa" / "wildlife" / "turntable"
OUT = ROOT / "docs" / "qa" / "wildlife" / "turntable-contact.jpg"

SPECIES = [
    "strand-crab", "sailwing", "reef-darter", "shellback", "tide-stalker", "brine-lantern",
    "wire-rat", "slate-dove", "alley-hound", "duct-roach", "stilt-fox", "lamp-moth",
    "moss-tapir", "thornback", "plume-glider", "pond-leaper", "jade-mantis", "vine-serpent", "fernstrider",
    "ridge-ram", "hollow-bat", "blind-newt", "shard-crawler", "pale-weaver", "drift-lantern",
    "ember-skink", "ash-vulture", "magma-beetle", "basalt-ox", "cinder-wyrm", "soot-hopper",
]

CELL = 280
COLS = 4
ROWS = len(SPECIES)
PAD = 12
LABEL = 28
sheet = Image.new("RGB", (COLS * CELL + PAD * 2, ROWS * (CELL + LABEL) + PAD * 2), (28, 34, 30))
draw = ImageDraw.Draw(sheet)
font = ImageFont.load_default()


def crop_subject(im: Image.Image) -> Image.Image:
    px = im.load()
    w, h = im.size
    br, bg, bb = px[2, 2]
    xs, ys = [], []
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            if abs(r - br) + abs(g - bg) + abs(b - bb) > 28:
                xs.append(x)
                ys.append(y)
    if not xs:
        return im
    pad = 12
    box = (max(0, min(xs) - pad), max(0, min(ys) - pad), min(w, max(xs) + pad), min(h, max(ys) + pad))
    return im.crop(box)


for row, sid in enumerate(SPECIES):
    y = PAD + row * (CELL + LABEL)
    draw.text((PAD, y), sid, fill=(210, 220, 200), font=font)
    for col in range(COLS):
        path = SRC / f"{sid}-{col}.png"
        tile = Image.new("RGB", (CELL, CELL), (107, 117, 102))
        if path.exists():
            im = crop_subject(Image.open(path).convert("RGB"))
            im.thumbnail((CELL - 8, CELL - 8))
            tile.paste(im, ((CELL - im.width) // 2, (CELL - im.height) // 2))
        sheet.paste(tile, (PAD + col * CELL, y + LABEL))

sheet.save(OUT, quality=86)
print(OUT, sheet.size)
