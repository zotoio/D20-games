#!/usr/bin/env python3
"""
Pass-2 TRELLIS.2-4B (MIT) image-to-3D converter — one asset per invocation so VRAM
is freed cleanly between pipeline inference and o_voxel.postprocess.to_glb().
"""
from __future__ import annotations

import gc
import hashlib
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
for _p in (str(D20_SKILL), str(GPU_ROOT / "src" / "trellis2")):
    if _p not in sys.path:
        sys.path.insert(0, _p)

from local_gpu.upstream.trellis2_runtime import (  # noqa: E402
    ensure_trellis2_import_path,
    prepare_trellis2_runtime,
)

ensure_trellis2_import_path()
prepare_trellis2_runtime()

import torch  # noqa: E402
from PIL import Image  # noqa: E402
from trellis2.pipelines import Trellis2ImageTo3DPipeline  # noqa: E402
import o_voxel  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
CONCEPTS = ROOT / "artifacts" / "comfy-hq" / "concepts"
OUT_RAW = ROOT / "artifacts" / "comfy-hq" / "trellis_raw"
MODEL_DIR = GPU_ROOT / "models" / "trellis2" / "TRELLIS.2-4B"

TARGETS: dict[str, tuple[int, int, int, bool]] = {
    "camp_shelter": (24000, 2048, 2301, True),
    "aegis_tower": (24000, 2048, 2302, True),
    "mule_rover": (28000, 2048, 2304, True),
}


def main() -> None:
    OUT_RAW.mkdir(parents=True, exist_ok=True)
    name = sys.argv[1]
    dec_target, tex_size, seed, remesh = TARGETS[name]
    src = CONCEPTS / f"{name}.png"
    dst = OUT_RAW / f"{name}.glb"
    ts = time.time()
    print(f"[trellis-p2] Loading pipeline for {name} ...", flush=True)
    pipe = Trellis2ImageTo3DPipeline.from_pretrained(str(MODEL_DIR))
    pipe.cuda()
    image = Image.open(src).convert("RGB")
    torch.manual_seed(seed)
    mesh = pipe.run(image, seed=seed)[0]
    mesh.simplify(16777216)

    # Free all diffusion weights from VRAM before CuMesh remesh + 2K O-Voxel texture baking!
    del pipe
    gc.collect()
    torch.cuda.empty_cache()

    print(f"[trellis-p2] Baking {name} (decim={dec_target}, tex={tex_size}) ...", flush=True)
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
    glb.export(str(dst), extension_webp=True)
    dt = time.time() - ts
    sz = dst.stat().st_size
    h = hashlib.sha256(dst.read_bytes()).hexdigest()[:12]
    print(f"[trellis-p2] -> {dst.name}: {sz/1e6:.2f} MB in {dt:.1f}s (sha={h})", flush=True)


if __name__ == "__main__":
    main()
