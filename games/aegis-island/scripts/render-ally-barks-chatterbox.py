#!/usr/bin/env python3
"""Pre-render allied Chaos Bot betrayal barks with local Chatterbox on the zoto GPU.

Usage:
  /home/andrewv/.local/share/ogs-local-gpu/venvs/chatterbox/bin/python \\
    games/aegis-island/scripts/render-ally-barks-chatterbox.py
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
REF_DIR = Path("/home/andrewv/qa-tmp/tts-eval/refs-angry")

MODEL_ID = "ResembleAI/chatterbox"
MODEL_VERSION = "chatterbox-tts==0.1.7"
LICENSE = "MIT"

CAST = {
    "halloran": {
        "speakerId": "halloran-baritone",
        "name": "Halloran",
        "role": "Allied Chaos Bot",
        "style": "Gruff mid-baritone squad sergeant; chest weight and clipped consonants",
        "seed_text": "Watch your muzzle. I am Halloran, and I am done being polite.",
    },
    "imre": {
        "speakerId": "imre-tenor",
        "name": "Imre",
        "role": "Allied Chaos Bot",
        "style": "Sharp young tenor; fast, bright, streetwise",
        "seed_text": "Hey. Imre here. Keep that barrel off my back.",
    },
    "quist": {
        "speakerId": "quist-mezzo",
        "name": "Quist",
        "role": "Allied Chaos Bot",
        "style": "Dry mezzo female; precise, cold anger",
        "seed_text": "Quist. Friendly fire is not a joke. Check your aim.",
    },
    "tolu": {
        "speakerId": "tolu-bass",
        "name": "Tolu",
        "role": "Allied Chaos Bot",
        "style": "Warm bass male; heavy, slow burn rage",
        "seed_text": "Tolu speaking. You hit me again and I will not stay quiet.",
    },
    "vesna": {
        "speakerId": "vesna-alto",
        "name": "Vesna",
        "role": "Allied Chaos Bot",
        "style": "Fierce alto female; cutting and loud",
        "seed_text": "Vesna. I have buried louder men than you.",
    },
    "sefton": {
        "speakerId": "sefton-tenor",
        "name": "Sefton",
        "role": "Allied Chaos Bot",
        "style": "Nervy tenor male; cracks into a shout",
        "seed_text": "Sefton. That shot was close. Do not do it again.",
    },
}

# Higher exaggeration and lower cfg push Chatterbox toward shouted delivery.
EMOTION = {
    "warning": (0.82, 0.34),
    "threat": (0.95, 0.30),
    "turn": (1.22, 0.28),
    "hunt": (0.88, 0.32),
    "spotted": (1.05, 0.28),
    "lost": (0.9, 0.32),
    "pain": (1.25, 0.26),
    "death": (1.2, 0.26),
    "shock": (1.0, 0.30),
}

SCREAM = {"pain", "death", "turn", "spotted"}


def breath_onset(sr: int, seed: int, scream: bool) -> np.ndarray:
    rng = np.random.default_rng(seed)
    n = int((0.14 if scream else 0.09) * sr)
    t = np.arange(n) / sr
    noise = rng.normal(0, 1, n)
    noise = signal.sosfilt(signal.butter(2, [350, 3400], btype="bandpass", fs=sr, output="sos"), noise)
    env = np.linspace(0.2, 1.0, n) * np.hanning(n)
    gasp = 0.11 * noise * env
    if scream:
        f = 480 + 110 * np.sin(2 * math.pi * 8 * t)
        gasp += 0.09 * np.sin(2 * math.pi * f * t) * env
    return gasp.astype(np.float64)


def shout_process(wav: np.ndarray, sr: int, seed: int, category: str) -> np.ndarray:
    rng = np.random.default_rng(seed)
    y = wav.astype(np.float64)
    y = np.concatenate([breath_onset(sr, seed, category in SCREAM), y])
    # Vocal fry on the loudest peaks, then a short drive so the shout stays forward.
    peak = np.max(np.abs(y)) or 1.0
    hot = np.abs(y) > peak * 0.62
    fry = np.sign(y) * (np.abs(y) ** 0.72)
    y = np.where(hot, 0.62 * y + 0.38 * fry, y)
    drive = 1.55 if category in SCREAM else 1.32
    y = np.tanh(y * drive) / math.tanh(drive)
    y = signal.sosfilt(signal.butter(2, 110, btype="highpass", fs=sr, output="sos"), y)
    presence = signal.sosfilt(signal.butter(2, [1700, 4600], btype="bandpass", fs=sr, output="sos"), y)
    y = y + 0.16 * presence
    y = signal.sosfilt(signal.butter(2, [150, 8200], btype="bandpass", fs=sr, output="sos"), y)
    y += 0.0012 * rng.normal(0, 1, len(y))
    peak = np.max(np.abs(y)) or 1.0
    if peak > 0.86:
        y *= 0.86 / peak
    return y.astype(np.float32)


def as_mono(wav) -> np.ndarray:
    arr = wav.detach().cpu().numpy() if hasattr(wav, "detach") else np.asarray(wav)
    arr = np.squeeze(arr).astype(np.float32)
    if arr.ndim > 1:
        arr = arr.mean(axis=0)
    return arr


def write_ref(path: Path, wav: np.ndarray, sr: int) -> None:
    import soundfile as sf

    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, wav, sr)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--skip-existing", action="store_true")
    parser.add_argument("--only", default="")
    parser.add_argument("--eval-only", action="store_true")
    args = parser.parse_args()

    import torch
    from chatterbox.tts import ChatterboxTTS
    from transformers import pipeline

    print(f"[barks] model={MODEL_ID} package={MODEL_VERSION} cuda={torch.cuda.is_available()}")
    tts = ChatterboxTTS.from_pretrained(device="cuda")

    manifest = json.loads(MANIFEST_PATH.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    REF_DIR.mkdir(parents=True, exist_ok=True)

    refs: dict[str, Path] = {}
    for speaker, cast in CAST.items():
        seed = REF_DIR / f"{speaker}-seed.wav"
        ref = REF_DIR / f"{speaker}.wav"
        if not seed.exists():
            wav = tts.generate(cast["seed_text"], exaggeration=0.55, cfg_weight=0.45)
            write_ref(seed, as_mono(wav), tts.sr)
        if not ref.exists():
            wav = tts.generate(
                "AHHH! You shot me! Scream it!",
                audio_prompt_path=str(seed),
                exaggeration=1.3,
                cfg_weight=0.26,
                temperature=0.9,
            )
            write_ref(ref, as_mono(wav), tts.sr)
        refs[speaker] = ref

    asr = pipeline("automatic-speech-recognition", model="openai/whisper-tiny", device=0)

    def heard_ok(path: Path, text: str) -> bool:
        heard = asr(str(path), generate_kwargs={"language": "en"})["text"].lower()
        words = [w for w in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split() if len(w) > 2]
        if not words:
            return True
        hits = sum(1 for w in words if w in heard or (w == "traitor" and "trader" in heard))
        if "bastard" in text.lower() and "bastard" not in heard:
            return False
        return hits / len(words) >= 0.6

    if args.eval_only:
        eval_dir = Path("/home/andrewv/qa-tmp/tts-eval/chatterbox")
        eval_dir.mkdir(parents=True, exist_ok=True)
        samples = [
            ("halloran", "warning", "You shot me, you reckless bastard!"),
            ("halloran", "turn", "That's it! You're dead, traitor!"),
            ("halloran", "pain", None),
        ]
        pain = BARKS["halloran"]["pain"][0]
        samples[2] = ("halloran", "pain", pain)
        for speaker, category, text in samples:
            exaggeration, cfg = EMOTION[category]
            wav = tts.generate(text, audio_prompt_path=str(refs[speaker]), exaggeration=exaggeration, cfg_weight=cfg)
            audio = shout_process(as_mono(wav), tts.sr, 3, category)
            dest = eval_dir / f"{speaker}-{category}.wav"
            write_ref(dest, audio, tts.sr)
            print(f"  eval {dest} {len(audio) / tts.sr:.2f}s")
        return 0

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
            exaggeration, cfg = EMOTION[category]
            for i, text in enumerate(lines):
                clip_id = f"bark:{speaker}:{category}:{i}"
                if only and clip_id not in only:
                    continue
                dest = OUT_DIR / f"{speaker}-{category}-{i}.mp3"
                rel = f"bark/{speaker}-{category}-{i}.mp3"
                if args.skip_existing and dest.exists() and clip_id in manifest["clips"]:
                    print(f"  skip {clip_id}")
                    continue
                spoken = text if text.endswith(("!", "?", ".")) else text + "!"
                best = None
                for attempt in range(4):
                    wav = tts.generate(
                        spoken,
                        audio_prompt_path=str(refs[speaker]),
                        exaggeration=exaggeration,
                        cfg_weight=cfg,
                        temperature=0.8 + attempt * 0.04,
                    )
                    audio = as_mono(wav)
                    if int(tts.sr) != voices.SAMPLE_RATE:
                        import librosa

                        audio = librosa.resample(audio, orig_sr=int(tts.sr), target_sr=voices.SAMPLE_RATE)
                    bounds = voices.speech_bounds(audio, voices.SAMPLE_RATE)
                    if bounds is not None:
                        lo = max(0, bounds[0] - int(0.02 * voices.SAMPLE_RATE))
                        hi = min(len(audio), bounds[1] + int(0.08 * voices.SAMPLE_RATE))
                        audio = audio[lo:hi]
                    audio = shout_process(audio, voices.SAMPLE_RATE, seed + attempt, category)
                    audio = voices.normalize_loudness(
                        audio,
                        voices.SAMPLE_RATE,
                        target_lufs=-16.0 if category in SCREAM else -17.0,
                    )
                    probe = Path("/home/andrewv/qa-tmp/tts-eval/probe.wav")
                    write_ref(probe, audio, voices.SAMPLE_RATE)
                    ok = 0.55 <= len(audio) / voices.SAMPLE_RATE <= 6.5 and heard_ok(probe, text)
                    if ok or best is None:
                        best = audio
                    if ok:
                        break
                    print(f"  retry {clip_id} attempt {attempt + 1}")
                audio = best
                meta = voices.encode_mp3_checked(audio, voices.SAMPLE_RATE, dest)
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
    manifest["barkModel"] = MODEL_ID
    manifest["barkLicense"] = LICENSE
    manifest["barkModelVersion"] = MODEL_VERSION
    manifest["totalClips"] = len(clips)
    manifest["totalBytes"] = sum(c["bytes"] for c in clips.values())
    manifest["totalDuration"] = round(sum(c["duration"] for c in clips.values()), 2)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    QA_DIR.mkdir(parents=True, exist_ok=True)
    (QA_DIR / "tts.json").write_text(
        json.dumps(
            {
                "engine": "chatterbox",
                "dialogueModel": manifest.get("model"),
                "dialogueLicense": manifest.get("license"),
                "barkModel": MODEL_ID,
                "barkPackage": MODEL_VERSION,
                "barkLicense": LICENSE,
                "speakers": list(CAST),
                "barkClips": sum(1 for k in clips if k.startswith("bark:")),
                "emotion": "Per-NPC Chatterbox clone refs, category exaggeration/cfg, pre-scream breath, peak fry, no clip",
            },
            indent=2,
        )
        + "\n"
    )
    print(f"[barks] DONE clips={manifest['totalClips']} bytes={manifest['totalBytes']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
