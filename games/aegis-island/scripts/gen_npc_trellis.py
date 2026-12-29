#!/usr/bin/env python3
"""
Converts the 5 clean A-pose NPC concepts (okafor, rourke, moss, wick, sable) into native PBR
O-Voxel GLB meshes via local TRELLIS.2-4B (MIT) on RTX 4090 (foreground, one GPU job at a time).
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

if (GPU_ROOT / "src" / "trellis2").exists() and str(GPU_ROOT / "src" / "trellis2") not in sys.path:
    sys.path.insert(0, str(GPU_ROOT / "src" / "trellis2"))
ensure_trellis2_import_path()
prepare_trellis2_runtime()

import o_voxel  # noqa: E402
from PIL import Image  # noqa: E402
from trellis2.pipelines import Trellis2ImageTo3DPipeline  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS_DIR = ROOT / "artifacts" / "npc-hq" / "concepts"
RAW_GLB_DIR = ROOT / "artifacts" / "npc-hq" / "trellis_raw"
MODEL_DIR = GPU_ROOT / "models" / "trellis2" / "TRELLIS.2-4B"

TARGETS: list[tuple[str, int, int, int]] = [
    ("okafor", 22000, 1024, 5101),
    ("rourke", 22000, 1024, 5202),
    ("moss", 22000, 1024, 5303),
    ("wick", 22000, 1024, 5404),
    ("sable", 22000, 1024, 5505),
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

    for name, dec_target, tex_size, seed in TARGETS:
        if only and name not in only:
            continue
        img_path = CONCEPTS_DIR / f"{name}.png"
        out_glb = RAW_GLB_DIR / f"{name}.glb"
        if not img_path.exists():
            print(f"[trellis2] SKIP missing {img_path}", flush=True)
            continue
        t1 = time.time()
        print(f"[trellis2] Converting {name} (dec={dec_target}, tex={tex_size}, seed={seed}) ...", flush=True)
        image = Image.open(img_path).convert("RGBA")
        mesh = pipeline.run(image, seed=seed, pipeline_type="1024_cascade")[0]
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
            remesh=True,
            remesh_band=1,
            remesh_project=0,
            verbose=False,
        )
        glb.export(str(out_glb), extension_webp=True)
        sz_kb = out_glb.stat().st_size / 1024.0
        dt = time.time() - t1
        print(f"[trellis2] -> {out_glb.name}: {sz_kb:.0f} KB in {dt:.1f}s", flush=True)
        manifest["assets"][name] = {
            "concept_sha256": sha256_file(img_path),
            "glb_sha256": sha256_file(out_glb),
            "size_bytes": out_glb.stat().st_size,
            "decimation_target": dec_target,
            "texture_size": tex_size,
            "seed": seed,
            "seconds": round(dt, 1),
        }

    (RAW_GLB_DIR / "manifest.json").write_text(json.dumps(manifest, indent=2))
    print("[trellis2] All done!", flush=True)


if __name__ == "__main__":
    main()
