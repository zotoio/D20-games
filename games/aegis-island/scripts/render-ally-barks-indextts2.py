#!/usr/bin/env python3
"""Pre-render allied Chaos Bot betrayal barks with local IndexTTS2 on the zoto GPU.

Usage:
  /home/andrewv/qa-tmp/tts-eval/index-tts/.venv/bin/python \\
    games/aegis-island/scripts/render-ally-barks-indextts2.py
"""

from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import scipy.signal as signal
import soundfile as sf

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
MODEL_DIR = Path("/home/andrewv/qa-tmp/tts-eval/models/IndexTTS-2")
INDEX_ROOT = Path("/home/andrewv/qa-tmp/tts-eval/index-tts")

MODEL_ID = "IndexTeam/IndexTTS-2"
MODEL_VERSION = "IndexTTS-2@740dcaff396282ffb241903d150ac011cd4b1ede"
LICENSE = "bilibili-model-use"

CAST = {
    "halloran": {
        "speakerId": "halloran-baritone",
        "name": "Halloran",
        "role": "Allied Chaos Bot",
        "style": "Gruff mid-baritone squad sergeant; chest weight and clipped consonants",
    },
    "imre": {
        "speakerId": "imre-tenor",
        "name": "Imre",
        "role": "Allied Chaos Bot",
        "style": "Sharp young tenor; fast, bright, streetwise",
    },
    "quist": {
        "speakerId": "quist-mezzo",
        "name": "Quist",
        "role": "Allied Chaos Bot",
        "style": "Dry mezzo female; precise, cold anger",
    },
    "tolu": {
        "speakerId": "tolu-bass",
        "name": "Tolu",
        "role": "Allied Chaos Bot",
        "style": "Warm bass male; heavy, slow burn rage",
    },
    "vesna": {
        "speakerId": "vesna-alto",
        "name": "Vesna",
        "role": "Allied Chaos Bot",
        "style": "Fierce alto female; cutting and loud",
    },
    "sefton": {
        "speakerId": "sefton-tenor",
        "name": "Sefton",
        "role": "Allied Chaos Bot",
        "style": "Nervy tenor male; cracks into a shout",
    },
}

# happy, angry, sad, afraid, disgusted, melancholic, surprised, calm
EMOTION = {
    "warning": [0.0, 0.9, 0.0, 0.05, 0.35, 0.0, 0.1, 0.0],
    "threat": [0.0, 1.0, 0.0, 0.05, 0.4, 0.0, 0.05, 0.0],
    "turn": [0.0, 1.0, 0.0, 0.1, 0.35, 0.0, 0.15, 0.0],
    "hunt": [0.0, 0.85, 0.0, 0.05, 0.3, 0.0, 0.1, 0.0],
    "spotted": [0.0, 1.0, 0.0, 0.05, 0.25, 0.0, 0.25, 0.0],
    "lost": [0.0, 0.8, 0.0, 0.1, 0.25, 0.0, 0.05, 0.0],
    "pain": [0.0, 0.85, 0.05, 0.35, 0.15, 0.0, 0.25, 0.0],
    "death": [0.0, 0.7, 0.25, 0.3, 0.1, 0.15, 0.05, 0.0],
    "shock": [0.0, 0.75, 0.0, 0.2, 0.2, 0.0, 0.45, 0.0],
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
    peak = np.max(np.abs(y)) or 1.0
    hot = np.abs(y) > peak * 0.62
    fry = np.sign(y) * (np.abs(y) ** 0.72)
    y = np.where(hot, 0.62 * y + 0.38 * fry, y)
    drive = 1.35 if category in SCREAM else 1.18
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


def write_ref(path: Path, wav: np.ndarray, sr: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    sf.write(path, wav, sr)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", default="")
    args = parser.parse_args()

    sys.path.insert(0, str(INDEX_ROOT))
    from indextts.infer_v2 import IndexTTS2
    from transformers import pipeline

    print(f"[barks] model={MODEL_ID} version={MODEL_VERSION}")
    tts = IndexTTS2(
        cfg_path=str(MODEL_DIR / "config.yaml"),
        model_dir=str(MODEL_DIR),
        use_fp16=True,
        use_cuda_kernel=False,
        use_deepspeed=False,
    )
    asr = pipeline("automatic-speech-recognition", model="openai/whisper-tiny", device=0)

    manifest = json.loads(MANIFEST_PATH.read_text())
    only = {s.strip() for s in args.only.split(",") if s.strip()}
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    def heard_ok(path: Path, text: str) -> bool:
        heard = asr(str(path), generate_kwargs={"language": "en"})["text"].lower()
        words = [w for w in "".join(ch.lower() if ch.isalnum() else " " for ch in text).split() if len(w) > 2]
        if not words:
            tokens = "".join(ch.lower() if ch.isalnum() else " " for ch in heard).split()
            return any(tok.startswith("rot") for tok in tokens) or "rot" in text.lower()
        hits = sum(1 for w in words if w in heard or (w == "traitor" and ("trader" in heard or "trainer" in heard)))
        if "bastard" in text.lower() and "bastard" not in heard:
            return False
        return hits / len(words) >= 0.6

    seed = 17
    raw_path = Path("/home/andrewv/qa-tmp/tts-eval/indextts2-raw.wav")
    for speaker, cats in BARKS.items():
        cast = CAST[speaker]
        ref = REF_DIR / f"{speaker}-seed.wav"
        if not ref.exists():
            raise SystemExit(f"missing clone reference {ref}")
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
                spoken = text if text.endswith(("!", "?", ".")) else text + "!"
                if text.strip().lower().startswith("rot"):
                    spoken = "Rot!"
                best = None
                for attempt in range(4):
                    tts.infer(
                        spk_audio_prompt=str(ref),
                        text=spoken,
                        output_path=str(raw_path),
                        emo_vector=EMOTION[category],
                        emo_alpha=1.0,
                        use_random=attempt > 0,
                        verbose=False,
                    )
                    audio, src_sr = sf.read(raw_path, dtype="float32")
                    if audio.ndim > 1:
                        audio = audio.mean(axis=1)
                    if int(src_sr) != voices.SAMPLE_RATE:
                        import librosa

                        audio = librosa.resample(audio, orig_sr=int(src_sr), target_sr=voices.SAMPLE_RATE)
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
                    peak = float(np.max(np.abs(audio))) or 1.0
                    if peak > 0.86:
                        audio = audio * (0.86 / peak)
                    probe = Path("/home/andrewv/qa-tmp/tts-eval/probe.wav")
                    write_ref(probe, audio, voices.SAMPLE_RATE)
                    ok = 0.45 <= len(audio) / voices.SAMPLE_RATE <= 6.5 and heard_ok(probe, text)
                    if ok or best is None:
                        best = audio
                    if ok:
                        break
                    print(f"  retry {clip_id} attempt {attempt + 1}", flush=True)
                meta = voices.encode_mp3_checked(best, voices.SAMPLE_RATE, dest)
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
                print(f"  {clip_id:32s} {meta['duration']:5.2f}s {meta['bytes']:6d}B  {text}", flush=True)
                seed += 1

    clips = manifest["clips"]
    manifest["barkModel"] = MODEL_ID
    manifest["barkLicense"] = LICENSE
    manifest["barkModelVersion"] = MODEL_VERSION
    manifest["totalClips"] = len(clips)
    manifest["totalBytes"] = sum(c["bytes"] for c in clips.values())
    manifest["totalDuration"] = round(sum(c["duration"] for c in clips.values()), 2)
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n")
    print(f"[barks] DONE clips={manifest['totalClips']} bytes={manifest['totalBytes']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
