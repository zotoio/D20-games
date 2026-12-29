#!/usr/bin/env python3
"""
Converts ComfyUI studio concept renders into native PBR O-Voxel GLB meshes via local
TRELLIS.2-4B (microsoft/TRELLIS.2-4B @ af44b45f2e35a493886929c6d786e563ec68364d, MIT)
using ~/.local/share/ogs-local-gpu/venvs/trellis2/bin/python.

Note: Runs 100% locally on RTX 4090, foreground, one GPU job at a time.
"""
from __future__ import annotations

import hashlib
import json
import os
import sys
import time
from pathlib import Path

GPU_ROOT = Path.home() / ".local" / "share" / "ogs-local-gpu"
os.environ.setdefault("OPENCV_IO_ENABLE_OPENEXR", "1")
os.environ.setdefault("PYTORCH_CUDA_ALLOC_CONF", "expandable_segments:True")
os.environ.setdefault("HF_HOME", str(GPU_ROOT / "models" / "hf_hub"))
os.environ.setdefault("HUGGINGFACE_HUB_CACHE", str(GPU_ROOT / "models" / "hf_hub"))
os.environ.setdefault("ATTN_BACKEND", "sdpa")

D20_SKILL = Path("/home/andrewv/git/D20/skills/ai-asset-pipeline")
if str(D20_SKILL) not in sys.path:
    sys.path.insert(0, str(D20_SKILL))

from local_gpu.upstream.trellis2_runtime import (  # noqa: E402
    ensure_trellis2_import_path,
    prepare_trellis2_runtime,
)

ensure_trellis2_import_path()
prepare_trellis2_runtime()

import torch
from PIL import Image
from trellis2.pipelines import Trellis2ImageTo3DPipeline
import o_voxel

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS_DIR = ROOT / "artifacts" / "comfy-hq" / "concepts"
RAW_GLB_DIR = ROOT / "artifacts" / "comfy-hq" / "trellis_raw"
MODEL_DIR = GPU_ROOT / "models" / "trellis2" / "TRELLIS.2-4B"

# (concept_name, decimation_target, texture_size, seed, remesh)
TARGETS: list[tuple[str, int, int, int, bool]] = [
    ("boulder_volcanic", 6000, 1024, 42, True),
    ("cave_crystal", 9000, 1024, 43, True),
    ("aegis_drone", 16000, 1024, 44, True),
    ("aegis_crate", 10000, 1024, 45, True),
    ("aegis_relay", 16000, 1024, 46, True),
    ("resistance_commander", 24000, 1024, 47, True),
]


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def main() -> None:
    only = set(sys.argv[1:]) if len(sys.argv) > 1 else None
    RAW_GLB_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[trellis2] Loading TRELLIS.2-4B from {MODEL_DIR} ...", flush=True)
    t0 = time.time()
    pipeline = Trellis2ImageTo3DPipeline.from_pretrained(str(MODEL_DIR))
    pipeline.cuda()
    print(f"[trellis2] Pipeline ready in {time.time() - t0:.1f}s", flush=True)

    manifest = {
        "model": "microsoft/TRELLIS.2-4B",
        "revision": "af44b45f2e35a493886929c6d786e563ec68364d",
        "license": "MIT (sub-deps nvdiffrast/nvdiffrec carry NVIDIA research terms)",
        "assets": {},
    }

    for name, dec_target, tex_size, seed, remesh in TARGETS:
        if only and name not in only:
            continue
        img_path = CONCEPTS_DIR / f"{name}.png"
        out_glb = RAW_GLB_DIR / f"{name}.glb"
        if not img_path.exists():
            print(f"[trellis2] SKIP missing concept {img_path}", flush=True)
            continue
        if out_glb.exists() and os.environ.get("REGEN") != "1":
            print(f"[trellis2] Reusing cached {out_glb.name}", flush=True)
            continue

        print(f"[trellis2] Generating {name} (decim={dec_target}, tex={tex_size}, seed={seed}) ...", flush=True)
        ts = time.time()
        image = Image.open(img_path).convert("RGB")
        torch.manual_seed(seed)
        mesh = pipeline.run(image, seed=seed)[0]
        mesh.simplify(16777216)

        glb = o_voxel.postprocess.to_glb(
            vertices=mesh.vertices,
            faces=mesh.faces,
            attr_volume=mesh.attrs,
            coords=mesh.coords,
            attr_layout=mesh.layout,
            voxel_size=mesh.voxel_size,
            aabb=[[-0.5, -0.5, -0.5], [0.5, 0.5, 0.5]],
            decimation_target=dec_target,
            texture_size=tex_size,
            remesh=remesh,
            remesh_band=1,
            remesh_project=0,
            verbose=False,
        )
        glb.export(str(out_glb), extension_webp=True)
        dt = time.time() - ts
        sz = out_glb.stat().st_size
        manifest["assets"][name] = {
            "concept": str(img_path.relative_to(ROOT)),
            "raw_glb": str(out_glb.relative_to(ROOT)),
            "bytes": sz,
            "seconds": round(dt, 1),
            "decimation_target": dec_target,
            "texture_size": tex_size,
            "seed": seed,
            "sha256": sha256_file(out_glb),
        }
        print(f"[trellis2] -> {out_glb.name}: {sz/1024/1024:.2f}MB in {dt:.1f}s", flush=True)
        torch.cuda.empty_cache()

    (RAW_GLB_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print("[trellis2] DONE.", flush=True)


if __name__ == "__main__":
    main()
