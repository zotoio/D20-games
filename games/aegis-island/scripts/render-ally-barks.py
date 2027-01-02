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
        "instruct": "A gruff male squad sergeant, mid baritone, American English, shouting in combat, not narrating.",
        "pitch": -0.4,
        "speed": 1.06,
    },
    "imre": {
        "speakerId": "imre-tenor",
        "name": "Imre",
        "role": "Allied Chaos Bot",
        "style": "Sharp young tenor; fast, bright, streetwise",
        "instruct": "A sharp young male tenor, fast and bright, American English, hot-tempered, shouting.",
        "pitch": 1.1,
        "speed": 1.12,
    },
    "quist": {
        "speakerId": "quist-mezzo",
        "name": "Quist",
        "role": "Allied Chaos Bot",
        "style": "Dry mezzo female; precise, cold anger",
        "instruct": "A dry female mezzo in her thirties, precise diction, American English, combat radio voice.",
        "pitch": 0.2,
        "speed": 1.08,
    },
    "tolu": {
        "speakerId": "tolu-bass",
        "name": "Tolu",
        "role": "Allied Chaos Bot",
        "style": "Warm bass male; heavy, slow burn rage",
        "instruct": "A warm bass male, heavy chest voice, American English, roaring when angry.",
        "pitch": -1.4,
        "speed": 0.98,
    },
    "vesna": {
        "speakerId": "vesna-alto",
        "name": "Vesna",
        "role": "Allied Chaos Bot",
        "style": "Fierce alto female; cutting and loud",
        "instruct": "A fierce female alto, cutting and loud, Eastern-European tinted English, combat veteran shouting.",
        "pitch": 0.6,
        "speed": 1.1,
    },
    "sefton": {
        "speakerId": "sefton-tenor",
        "name": "Sefton",
        "role": "Allied Chaos Bot",
        "style": "Nervy tenor male; cracks into a shout",
        "instruct": "A nervy male tenor, younger, voice cracks into a shout, American English, scared and furious.",
        "pitch": 1.6,
        "speed": 1.11,
    },
}

EMOTION = {
    "warning": "Furious shouting, spit the words, angry but still holding back, loud and close.",
    "threat": "Rage, hoarse furious threat, almost screaming, violent intent, no calm reading.",
    "turn": "Full-voice rage scream turning on a traitor, cracking shout, breathless fury.",
    "hunt": "Mocking hunting taunt, cruel, loud, laughing contempt while chasing.",
    "spotted": "Sudden screamed shout on spotting the target, explosive onset.",
    "lost": "Angry searching yell, hoarse, frustrated, calling across open ground.",
    "pain": "Pain shriek first, then furious words through gritted teeth.",
    "death": "Dying scream, fading, bitter, wet breath, last curse.",
    "shock": "Shocked urgent shout at friendly fire, panicked and immediate.",
}

SHOUT = {"warning", "threat", "turn", "hunt", "spotted", "lost", "pain", "death", "shock"}
SCREAM = {"pain", "death", "turn", "spotted"}


def breath_onset(sr: int, seed: int, scream: bool) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int((0.11 if scream else 0.07) * sr)
    t = np.arange(n) / sr
    noise = rng.normal(0, 1, n)
    noise = signal.sosfilt(signal.butter(2, [400, 3200], btype="bandpass", fs=sr, output="sos"), noise)
    env = np.linspace(0.15, 1.0, n) * np.hanning(n)
    gasp = 0.08 * noise * env
    if scream:
        f = 510 + 90 * np.sin(2 * math.pi * 9 * t)
        gasp += 0.07 * np.sin(2 * math.pi * f * t) * env
    return gasp.astype(np.float64)


def shout_process(wav: np.ndarray, sr: int, seed: int, category: str, urgent: bool) -> np.ndarray:
    rng = np.random.default_rng(seed)
    y = wav.astype(np.float64)
    onset = breath_onset(sr, seed, category in SCREAM)
    y = np.concatenate([onset, y])
    # Vocal effort: mild saturation, presence lift, then radio/range band.
    drive = 1.38 if category in SCREAM or urgent else 1.22
    y = np.tanh(y * drive) / math.tanh(drive)
    y = signal.sosfilt(signal.butter(2, 120, btype="highpass", fs=sr, output="sos"), y)
    presence = signal.sosfilt(signal.butter(2, [1800, 4200], btype="bandpass", fs=sr, output="sos"), y)
    y = y + 0.12 * presence
    # Light radio/range colour. A hard 280–5200 Hz band destroyed consonants last bake.
    y = signal.sosfilt(signal.butter(2, [160, 7800], btype="bandpass", fs=sr, output="sos"), y)
    delay = int(0.022 * sr)
    slap = np.zeros_like(y)
    slap[delay:] = y[:-delay] * 0.08
    y = y + slap
    y += 0.0015 * rng.normal(0, 1, len(y))
    peak = np.max(np.abs(y)) or 1.0
    if peak > 0.89:
        y *= 0.89 / peak
    return y.astype(np.float32)


def vary_pace(wav: np.ndarray, sr: int, base: float, category: str, index: int) -> np.ndarray:
    import librosa

    jitter = 0.99 + ((index * 17) % 5) * 0.006
    if category in {"shock", "spotted", "threat"}:
        jitter += 0.015
    if category in {"death", "lost"}:
        jitter -= 0.012
    rate = max(0.96, min(1.06, base * jitter))
    if abs(rate - 1) < 0.012:
        return wav
    return librosa.effects.time_stretch(wav, rate=rate)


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
                urgent = speaker == "quist" and text.strip().lower().startswith("friendly fire")
                instruct = (
                    f"{cast['instruct']} {EMOTION[category]} "
                    "Speak as a real person shouting over a squad radio at combat range. "
                    "Audible breath, strain, and anger. Not a calm TTS reader. No narration."
                )
                if urgent:
                    instruct += " Extremely urgent alarm: Friendly fire! Shout it immediately, breathless, panicked."
                spoken = text
                if category in SCREAM and not spoken.endswith("!"):
                    spoken = spoken.rstrip(".") + "!"
                take_seed = 11 if urgent else seed
                torch.manual_seed(take_seed)
                torch.cuda.manual_seed_all(take_seed)
                wavs, sr = tts.generate_voice_design(
                    text=spoken,
                    language="English",
                    instruct=instruct,
                    max_new_tokens=min(2048, max(512, len(spoken) * 14)),
                    temperature=0.95,
                    top_p=0.95,
                    repetition_penalty=1.04,
                )
                wav = voices._as_mono_float32(wavs[0] if isinstance(wavs, (list, tuple)) else wavs)
                if int(sr) != voices.SAMPLE_RATE:
                    import librosa

                    wav = librosa.resample(wav, orig_sr=int(sr), target_sr=voices.SAMPLE_RATE)
                bounds = voices.speech_bounds(wav, voices.SAMPLE_RATE)
                if bounds is not None:
                    lo = max(0, bounds[0] - int(0.02 * voices.SAMPLE_RATE))
                    hi = min(len(wav), bounds[1] + int(0.1 * voices.SAMPLE_RATE))
                    wav = wav[lo:hi]
                # Pitch-shift and heavy time-stretch smeared consonants on the last bake.
                wav = vary_pace(wav, voices.SAMPLE_RATE, 1.0 + (cast["speed"] - 1.0) * 0.35, category, i)
                if category in SHOUT:
                    wav = shout_process(wav, voices.SAMPLE_RATE, seed, category, urgent)
                wav = voices.normalize_loudness(wav, voices.SAMPLE_RATE, target_lufs=-16.5 if category in SCREAM or urgent else -17.5)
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
                "emotion": "VoiceDesign rage/scream/taunt instructs plus breath onset, saturation, radio band",
            },
            indent=2,
        )
        + "\n"
    )
    print(f"[barks] DONE clips={manifest['totalClips']} bytes={manifest['totalBytes']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
