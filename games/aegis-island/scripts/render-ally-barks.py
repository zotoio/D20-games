#!/usr/bin/env python3
"""Pre-render allied Chaos Bot betrayal barks with local Qwen3-TTS on the zoto GPU.

Usage:
  /home/andrewv/.local/share/ogs-local-gpu/venvs/qwen3_tts/bin/python \\
    games/aegis-island/scripts/render-ally-barks.py
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import scipy.signal as signal

SCRIPT_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(SCRIPT_DIR))

from importlib.machinery import SourceFileLoader

voices = SourceFileLoader("render_npc_voices", str(SCRIPT_DIR / "render-npc-voices.py")).load_module()

GAME = SCRIPT_DIR.parent
BARKS = json.loads((GAME / "src" / "content" / "ally-barks.json").read_text())
MANIFEST_PATH = GAME / "public" / "assets" / "audio" / "voices" / "manifest.json"
OUT_DIR = GAME / "public" / "assets" / "audio" / "voices" / "bark"
QA_DIR = GAME / "docs" / "qa" / "ally-betrayal"

CAST = {
    "halloran": {
        "speakerId": "halloran-baritone",
        "name": "Halloran",
        "role": "Allied Chaos Bot",
        "style": "Gruff mid-baritone squad sergeant; chest weight and clipped consonants",
        "instruct": "A gruff male squad sergeant, mid baritone, American English, clipped and angry when provoked.",
        "pitch": -0.4,
        "speed": 1.04,
    },
    "imre": {
        "speakerId": "imre-tenor",
        "name": "Imre",
        "role": "Allied Chaos Bot",
        "style": "Sharp young tenor; fast, bright, streetwise",
        "instruct": "A sharp young male tenor, fast and bright, American English, streetwise and hot-tempered.",
        "pitch": 1.1,
        "speed": 1.08,
    },
    "quist": {
        "speakerId": "quist-mezzo",
        "name": "Quist",
        "role": "Allied Chaos Bot",
        "style": "Dry mezzo female; precise, cold anger",
        "instruct": "A dry female mezzo in her thirties, precise diction, cold anger, American English.",
        "pitch": 0.2,
        "speed": 1.02,
    },
    "tolu": {
        "speakerId": "tolu-bass",
        "name": "Tolu",
        "role": "Allied Chaos Bot",
        "style": "Warm bass male; heavy, slow burn rage",
        "instruct": "A warm bass male, heavy chest voice, slow-burn rage, American English.",
        "pitch": -1.4,
        "speed": 0.96,
    },
    "vesna": {
        "speakerId": "vesna-alto",
        "name": "Vesna",
        "role": "Allied Chaos Bot",
        "style": "Fierce alto female; cutting and loud",
        "instruct": "A fierce female alto, cutting and loud, Eastern-European tinted English, combat veteran.",
        "pitch": 0.6,
        "speed": 1.05,
    },
    "sefton": {
        "speakerId": "sefton-tenor",
        "name": "Sefton",
        "role": "Allied Chaos Bot",
        "style": "Nervy tenor male; cracks into a shout",
        "instruct": "A nervy male tenor, younger, voice cracks into a shout when scared or angry, American English.",
        "pitch": 1.6,
        "speed": 1.07,
    },
}

EMOTION = {
    "warning": "Angry warning shout, still holding back.",
    "threat": "Furious threat, close to violence.",
    "turn": "Rage scream turning on a traitor, full voice.",
    "hunt": "Hunting taunt, cruel and loud.",
    "spotted": "Sudden shout on spotting the target.",
    "lost": "Angry searching yell.",
    "pain": "Pain scream then furious words.",
    "death": "Dying scream, fading, bitter.",
    "shock": "Shocked shout at friendly fire.",
}

SCREAM = {"pain", "death", "turn"}


def layer_scream(wav: np.ndarray, sr: int, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = min(len(wav), int(0.28 * sr))
    t = np.arange(n) / sr
    scream = 0.22 * np.sin(2 * math.pi * (420 + 80 * np.sin(2 * math.pi * 7 * t)) * t)
    scream += 0.08 * rng.normal(0, 1, n)
    scream *= np.hanning(n)
    scream = signal.sosfilt(signal.butter(3, [500, 2800], btype="bandpass", fs=sr, output="sos"), scream)
    out = wav.astype(np.float64).copy()
    out[:n] += scream[:n]
    driven = np.tanh(out * 1.35) / math.tanh(1.35)
    return driven.astype(np.float32)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-existing", action="store_true")
    parser.add_argument("--only", default="")
    args = parser.parse_args()

    import torch
    from qwen_tts import Qwen3TTSModel

    model_path = voices.resolve_hf_snapshot("models--Qwen--Qwen3-TTS-12Hz-1.7B-VoiceDesign", None)
    print(f"[barks] model={voices.DEFAULT_MODEL_NAME} snapshot={model_path} cuda={torch.cuda.is_available()}")
    tts = Qwen3TTSModel.from_pretrained(model_path, device_map="cuda:0", dtype=torch.bfloat16, attn_implementation="sdpa")

    manifest = json.loads(MANIFEST_PATH.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    seed = 17
    for speaker, cats in BARKS.items():
        cast = CAST[speaker]
        manifest["speakers"][speaker] = {
            "speakerId": cast["speakerId"],
            "name": cast["name"],
            "role": cast["role"],
            "style": cast["style"],
        }
        for category, lines in cats.items():
            for i, text in enumerate(lines):
                clip_id = f"bark:{speaker}:{category}:{i}"
                if only and clip_id not in only:
                    continue
                dest = OUT_DIR / f"{speaker}-{category}-{i}.mp3"
                rel = f"bark/{speaker}-{category}-{i}.mp3"
                if args.skip_existing and dest.exists() and clip_id in manifest["clips"]:
                    print(f"  skip {clip_id}")
                    continue
                instruct = f"{cast['instruct']} {EMOTION[category]} Shout the line in character. No narration."
                torch.manual_seed(seed)
                torch.cuda.manual_seed_all(seed)
                wavs, sr = tts.generate_voice_design(
                    text=text,
                    language="English",
                    instruct=instruct,
                    max_new_tokens=min(2048, max(512, len(text) * 12)),
                    temperature=0.78,
                    top_p=0.92,
                    repetition_penalty=1.08,
                )
                wav = voices._as_mono_float32(wavs[0] if isinstance(wavs, (list, tuple)) else wavs)
                if int(sr) != voices.SAMPLE_RATE:
                    import librosa

                    wav = librosa.resample(wav, orig_sr=int(sr), target_sr=voices.SAMPLE_RATE)
                bounds = voices.speech_bounds(wav, voices.SAMPLE_RATE)
                if bounds is not None:
                    lo = max(0, bounds[0] - int(0.03 * voices.SAMPLE_RATE))
                    hi = min(len(wav), bounds[1] + int(0.12 * voices.SAMPLE_RATE))
                    wav = wav[lo:hi]
                if abs(cast["pitch"]) > 0.05:
                    import librosa

                    wav = librosa.effects.pitch_shift(wav, sr=voices.SAMPLE_RATE, n_steps=cast["pitch"])
                if abs(cast["speed"] - 1) > 0.01:
                    import librosa

                    wav = librosa.effects.time_stretch(wav, rate=cast["speed"])
                if category in SCREAM:
                    wav = layer_scream(wav, voices.SAMPLE_RATE, seed)
                wav = voices.normalize_loudness(wav, voices.SAMPLE_RATE)
                meta = voices.encode_mp3_checked(wav, voices.SAMPLE_RATE, dest)
                manifest["clips"][clip_id] = {
                    "file": rel,
                    "character": speaker,
                    "speakerId": cast["speakerId"],
                    "kind": "bark",
                    "duration": meta["duration"],
                    "bytes": meta["bytes"],
                    "lufs": meta["lufs"],
                    "peakDbfs": meta["peakDbfs"],
                    "truePeakDbfs": meta["truePeakDbfs"],
                    "rmsDbfs": meta["rmsDbfs"],
                    "text": text,
                }
                print(f"  {clip_id:32s} {meta['duration']:5.2f}s {meta['bytes']:6d}B  {text}")
                seed += 1

    clips = manifest["clips"]
    manifest["totalClips"] = len(clips)
    manifest["totalBytes"] = sum(c["bytes"] for c in clips.values())
    manifest["totalDuration"] = round(sum(c["duration"] for c in clips.values()), 2)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    QA_DIR.mkdir(parents=True, exist_ok=True)
    (QA_DIR / "tts.json").write_text(
        json.dumps(
            {
                "engine": "qwen-tts",
                "model": voices.DEFAULT_MODEL_NAME,
                "license": voices.DEFAULT_LICENSE,
                "speakers": list(CAST),
                "barkClips": sum(1 for k in clips if k.startswith("bark:")),
            },
            indent=2,
        )
        + "\n"
    )
    print(f"[barks] DONE clips={manifest['totalClips']} bytes={manifest['totalBytes']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
