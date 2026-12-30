#!/usr/bin/env python3
"""TRELLIS-image-large mesh extraction for Aegis weapon concepts.

Weights: microsoft/TRELLIS-image-large (MIT), local snapshot
JeffreyXiang/TRELLIS-image-large @ 25e0d31ffbebe4b5a97464dd851910efc3002d96.
Image encoder: DINOv2 ViT-L/14 registers (Apache-2.0).
Mesh decode uses FlexiCubes (Apache-2.0). Texture baking via nvdiffrast is skipped.
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

os.environ.setdefault("ATTN_BACKEND", "xformers")
os.environ.setdefault("SPCONV_ALGO", "native")
os.environ.setdefault("HF_HOME", "/home/andrewv/.cache/huggingface")

ROOT = Path("/home/andrewv/git/splat-explode/third_party/TRELLIS")
sys.path.insert(0, str(ROOT))

import numpy as np
import torch
import trimesh
from PIL import Image
from trellis.pipelines import TrellisImageTo3DPipeline

SNAP = Path(
    "/home/andrewv/.cache/huggingface/hub/models--JeffreyXiang--TRELLIS-image-large/"
    "snapshots/25e0d31ffbebe4b5a97464dd851910efc3002d96"
)
CONCEPTS = Path("/var/tmp/fps-viewmodel-comfyui/concepts")
OUT = Path("/var/tmp/fps-viewmodel-comfyui/meshes")
OUT.mkdir(parents=True, exist_ok=True)

WEAPONS = ("rifle", "scatter", "rail", "arc")


def mesh_to_glb(mesh, dest: Path) -> int:
    verts = mesh.vertices.detach().float().cpu().numpy()
    faces = mesh.faces.detach().cpu().numpy()
    tm = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
    tm.remove_unreferenced_vertices()
    dest.parent.mkdir(parents=True, exist_ok=True)
    tm.export(dest)
    return int(len(tm.faces))


def main() -> None:
    names = sys.argv[1:] or list(WEAPONS)
    print(f"loading TRELLIS from {SNAP}", flush=True)
    pipe = TrellisImageTo3DPipeline.from_pretrained(str(SNAP))
    pipe.cuda()
    for name in names:
        src = CONCEPTS / f"{name}.png"
        image = Image.open(src).convert("RGB")
        print(f"running {name} ...", flush=True)
        with torch.inference_mode():
            out = pipe.run(image, seed=17, formats=["mesh"])
        mesh = out["mesh"][0]
        dest = OUT / f"{name}-raw.glb"
        tris = mesh_to_glb(mesh, dest)
        print(f"{name}: {tris} tris -> {dest}", flush=True)
        torch.cuda.empty_cache()


if __name__ == "__main__":
    main()
