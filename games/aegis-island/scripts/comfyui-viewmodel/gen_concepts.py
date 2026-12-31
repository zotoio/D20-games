#!/usr/bin/env python3
"""Headless ComfyUI concept sheets for Aegis futuristic weapons.

Uses Z-Image-Turbo (Apache-2.0), Qwen3-4B text encoder (Apache-2.0), and the
Z-Image VAE already installed with the local ComfyUI.
"""
from __future__ import annotations

import json
import shutil
import time
import urllib.request
from pathlib import Path

COMFY_URL = "http://127.0.0.1:8188"
COMFY_OUT = Path("/home/andrewv/.local/share/ogs-local-gpu/src/comfyui/output")
OUT = Path("/var/tmp/fps-viewmodel-comfyui/concepts")
OUT.mkdir(parents=True, exist_ok=True)

MODEL = "z_image_turbo_bf16.safetensors"
CLIP = "qwen_3_4b.safetensors"
VAE = "ae.safetensors"

NEG = (
    "hands, fingers, gloves, person, soldier, character, arms, holding, "
    "text, watermark, logo, blurry, cropped, multiple weapons, collage, "
    "cartoon, toy, plastic, low poly, background scenery, grass, sky"
)

FAMILY = (
    "photoreal studio product photo of a single grounded near-future military firearm, "
    "three-quarter side view, muzzle pointing left, stock to the right, entire weapon in frame, "
    "isolated on a seamless light grey studio backdrop, even softbox lighting, no hands, "
    "dark gunmetal receiver, matte olive and graphite polymer furniture, subtle cyan energy cell window, "
    "machined rails, realistic PBR materials, sharp focus, orthographic product photography"
)

WEAPONS = {
    "rifle": (
        4101,
        FAMILY + ", compact bullpup pulse rifle with holographic optic, short barrel, box magazine, "
        "pistol grip, collapsible stock, sci-fi but mechanically believable",
    ),
    "scatter": (
        4102,
        FAMILY + ", short futuristic combat shotgun, thick barrel, pump or box magazine, "
        "pistol grip, compact stock, amber status light, sci-fi but mechanically believable",
    ),
    "rail": (
        4103,
        FAMILY + ", long electromagnetic rail rifle, twin rails along the barrel, capacitor housing, "
        "pistol grip, long stock, cyan coil glow, sci-fi but mechanically believable",
    ),
    "arc": (
        4104,
        FAMILY + ", compact arc projector carbine, cylindrical emitter muzzle, drum or cell magazine, "
        "pistol grip, short stock, amber arc coils, sci-fi but mechanically believable",
    ),
}


def wait_comfy(timeout: float = 180.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(f"{COMFY_URL}/system_stats", timeout=3) as r:
                if r.status == 200:
                    return
        except Exception:
            time.sleep(0.6)
    raise RuntimeError("ComfyUI did not start")


def run_prompt(workflow: dict, timeout: float = 240.0) -> Path:
    data = json.dumps({"prompt": workflow}).encode("utf-8")
    req = urllib.request.Request(
        f"{COMFY_URL}/prompt", data=data, headers={"Content-Type": "application/json"}
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        pid = json.loads(r.read().decode("utf-8"))["prompt_id"]
    t0 = time.time()
    while time.time() - t0 < timeout:
        with urllib.request.urlopen(f"{COMFY_URL}/history/{pid}", timeout=15) as r:
            hist = json.loads(r.read().decode("utf-8"))
        if pid in hist:
            entry = hist[pid]
            status = entry.get("status", {})
            if status.get("status_str") == "error":
                raise RuntimeError(json.dumps(status))
            for node_out in entry.get("outputs", {}).values():
                imgs = node_out.get("images")
                if imgs:
                    img = imgs[0]
                    sub = img.get("subfolder", "")
                    fn = img["filename"]
                    p = COMFY_OUT / sub / fn if sub else COMFY_OUT / fn
                    if p.exists():
                        return p
        time.sleep(0.4)
    raise RuntimeError(f"prompt {pid} timed out")


def workflow(prompt: str, seed: int, prefix: str) -> dict:
    return {
        "1": {"class_type": "UNETLoader", "inputs": {"unet_name": MODEL, "weight_dtype": "default"}},
        "2": {"class_type": "CLIPLoader", "inputs": {"clip_name": CLIP, "type": "qwen_image", "device": "default"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": VAE}},
        "5": {"class_type": "EmptyLatentImage", "inputs": {"width": 1280, "height": 768, "batch_size": 1}},
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["2", 0]}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": NEG, "clip": ["2", 0]}},
        "4": {
            "class_type": "KSampler",
            "inputs": {
                "seed": seed,
                "steps": 9,
                "cfg": 1.0,
                "sampler_name": "euler",
                "scheduler": "normal",
                "denoise": 1,
                "model": ["1", 0],
                "positive": ["6", 0],
                "negative": ["7", 0],
                "latent_image": ["5", 0],
            },
        },
        "8": {"class_type": "VAEDecode", "inputs": {"samples": ["4", 0], "vae": ["3", 0]}},
        "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["8", 0]}},
    }


def main() -> None:
    wait_comfy()
    for name, (seed, prompt) in WEAPONS.items():
        dest = OUT / f"{name}.png"
        t0 = time.time()
        src = run_prompt(workflow(prompt, seed, f"aegis_vm_{name}"))
        shutil.copy2(src, dest)
        print(f"{name}: {dest} in {time.time() - t0:.1f}s", flush=True)


if __name__ == "__main__":
    main()
