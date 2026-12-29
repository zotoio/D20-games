#!/usr/bin/env python3
"""
Generates 4 clean studio full-body A-pose NPC concepts using local ComfyUI Z-Image-Turbo
(Apache-2.0) for Isle of Aegis hero characters: Okafor, Rourke, Moss, Wick.
Enforces strict A-pose with wide arm-to-hip clearance so TRELLIS.2 3D meshes rig cleanly
with zero fused glove-to-thigh geometry.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "artifacts" / "npc-hq" / "concepts"
GPU_ROOT = Path.home() / ".local" / "share" / "ogs-local-gpu"
COMFY_DIR = GPU_ROOT / "src" / "comfyui"
COMFY_PY = GPU_ROOT / "venvs" / "comfyui" / "bin" / "python"
COMFY_OUT = COMFY_DIR / "output"
COMFY_URL = "http://127.0.0.1:8188"

STYLE_SUFFIX = (
    "full body front view standing straight facing the camera, symmetric A-pose with both arms "
    "held straight out at 40 degrees away from the torso and wide empty white gap between hands "
    "and hips, empty open hands with no weapon, legs slightly apart, wearing rugged tactical boots "
    "flat on the ground, isolated on pure solid flat white #FFFFFF background, zero floor shadow, "
    "zero props, zero text, stylized realistic sci-fi video game character turnaround model sheet, "
    "crisp PBR fabric and matte armor detail, even flat studio lighting, head to toe fully visible "
    "with generous white margin"
)

CONCEPTS: list[tuple[str, int, str]] = [
    (
        "okafor",
        4101,
        f"Ines Okafor, Black female resistance commander in her 40s, determined calm expression, "
        f"short braided hair tied in a neat low bun, wearing weathered olive-drab field jacket under "
        f"matte teal ceramic tactical chest plate carrier with MOLLE pouches and shoulder radio, "
        f"dark cargo trousers, leather utility belt, dark boots, {STYLE_SUFFIX}",
    ),
    (
        "rourke",
        4202,
        f"Tam Rourke, weathered male transit engineer in his 50s, rugged warm tan skin, short greying "
        f"hair and trimmed beard, wearing worn brown canvas utility mid-thigh jacket over slate-grey "
        f"padded vest, tool pouches on leather belt, khaki work trousers, heavy work boots, "
        f"safety goggles resting on forehead, {STYLE_SUFFIX}",
    ),
    (
        "moss",
        4303,
        f"Dr. Sefa Moss, female field archaeologist in her 40s, warm brown skin, sharp observant eyes, "
        f"wearing olive-sage hooded technical field parka with hood resting up behind shoulders, "
        f"sand-tan utility webbing and compact field satchel backpack straps on shoulders, rolled map "
        f"tube and brass compass pouch on belt, durable olive cargo pants, hiking boots, {STYLE_SUFFIX}",
    ),
    (
        "wick",
        4404,
        f"Wick, stocky male underground blast foreman in his 40s, fair weathered skin with coal dust, "
        f"strong jaw with stubble, wearing faded rust-orange heavy mining coveralls under mustard-yellow "
        f"reflective utility harness, yellow industrial mining helmet with compact LED headlamp on head, "
        f"heavy rubber utility belt with clipped pouches, thick insulated gloves, steel-toe boots, "
        f"{STYLE_SUFFIX}",
    ),
]


def build_workflow(prompt: str, seed: int, prefix: str, w: int = 896, h: int = 1152) -> dict:
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "z_image_turbo_bf16.safetensors", "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b.safetensors", "type": "lumina2", "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["2", 0]}},
        "5": {"class_type": "CLIPTextEncode", "inputs": {"text": "weapon, rifle, gun, holding object, hands on hips, crossed arms, side view, back view, cropped feet, cropped head, background scenery, floor shadow, blurry, deformed, extra limbs", "clip": ["2", 0]}},
        "6": {"class_type": "EmptySD3LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
        "7": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": 9,
                "cfg": 1.0,
                "sampler_name": "euler",
                "scheduler": "simple",
                "denoise": 1.0,
                "model": ["1", 0],
                "positive": ["4", 0],
                "negative": ["5", 0],
                "latent_image": ["6", 0],
            },
        },
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["3", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["8", 0]}},
    }


def wait_for_server(timeout: float = 90.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(f"{COMFY_URL}/system_stats", timeout=2):
                return
        except Exception:
            time.sleep(0.8)
    raise RuntimeError("ComfyUI did not become ready in time")


def run_prompt(wf: dict) -> Path:
    data = json.dumps({"prompt": wf}).encode()
    req = urllib.request.Request(f"{COMFY_URL}/prompt", data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        pid = json.loads(r.read())["prompt_id"]
    while True:
        time.sleep(0.6)
        with urllib.request.urlopen(f"{COMFY_URL}/history/{pid}", timeout=30) as r:
            hist = json.loads(r.read())
        if pid in hist:
            entry = hist[pid]
            if entry.get("status", {}).get("status_str") == "error":
                raise RuntimeError(f"ComfyUI error: {entry}")
            imgs = entry["outputs"]["9"]["images"]
            return COMFY_OUT / imgs[0]["subfolder"] / imgs[0]["filename"]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    log_path = OUT_DIR.parent / "comfyui.log"
    print("[comfy] Starting headless ComfyUI on 127.0.0.1:8188 ...", flush=True)
    env = os.environ.copy()
    env.setdefault("PYTHONUNBUFFERED", "1")
    with log_path.open("w") as log_f:
        proc = subprocess.Popen(
            [str(COMFY_PY), "main.py", "--listen", "127.0.0.1", "--port", "8188", "--disable-auto-launch"],
            cwd=str(COMFY_DIR),
            stdout=log_f,
            stderr=subprocess.STDOUT,
            env=env,
        )
        try:
            wait_for_server()
            for name, seed, prompt in CONCEPTS:
                t0 = time.time()
                print(f"[comfy] Generating A-pose concept: {name} ...", flush=True)
                src = run_prompt(build_workflow(prompt, seed, f"aegis_npc_{name}"))
                dst = OUT_DIR / f"{name}.png"
                shutil.copy2(src, dst)
                print(f"[comfy] -> {dst.name} ({dst.stat().st_size/1024:.0f} KB, {time.time()-t0:.1f}s)", flush=True)
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
            print("[comfy] Stopped ComfyUI cleanly.", flush=True)


if __name__ == "__main__":
    main()
