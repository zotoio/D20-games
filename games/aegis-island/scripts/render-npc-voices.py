#!/usr/bin/env python3
"""
Pre-render all Aegis Island NPC dialogue and radio lines using a local,
permissive-license GPU TTS model:

  Primary baker:
    - Model: Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign (Apache-2.0)
    - Runtime: qwen-tts, attn_implementation=sdpa (flash-attn optional)
    - Control: natural-language VoiceDesign instructs per character

  Evaluated fallback (listen-eval runner-up, not used for this bake):
    - Model:   unsloth/orpheus-3b-0.1-ft (Apache-2.0; finetuned from
               canopylabs/orpheus-3b-0.1-ft on meta-llama/Llama-3.2-3B-Instruct)
    - Vocoder: hubertsiuzdak/snac_24khz (MIT, 24 kHz neural audio codec)
    - Keep Orpheus especially if AEGIS needs the higher mia register (~271 Hz)
      or named-speaker / <sigh> / <chuckle> tags. If staying Orpheus-only,
      prefer TTS respelling Eejis for the AEGIS speaker.

  QA ASR: openai/whisper-tiny (MIT)

Why Qwen3-TTS 1.7B VoiceDesign is the primary baker:
  A formal listen-eval of Qwen3-TTS 1.7B VoiceDesign, Chatterbox, Orpheus-3B,
  and Kokoro ranked Qwen first (listen score 8.4). 1.7B VoiceDesign restores
  the natural-language instruct that 0.6B CustomVoice silently dropped.
  Qwen produced the widest role-faithful F0 span and was the only model
  where Whisper heard "Aegis" on 4/6 cast lines from the Eejus respelling.

Key audio features:
  - 6 genuinely distinct voices via per-character VoiceDesign instructs
    (verified by F0, spectral centroid, and MFCC[1:13] timbre cosine distance).
  - Subtitle text in `manifest.json` stays 100% verbatim; TTS input maps "AEGIS" ->
    "Eejiss" (/ˈiː.dʒɪs/) so every speaker pronounces one word without letter-spelling
    or saying "Ages"/"Egypt".
  - AEGIS is a synthetic radio voice: band-pass ~300 Hz–3.4 kHz, light bitcrush and
    ring-mod, subtle formant shift, short gated reverb, and squelch in/out.
    `manifest.radioBaked = true` instructs `src/audio/voices.ts` not to double-filter.
  - Silence-only trim, 200 ms tail pad, and a fade on the pad so last phonemes survive.
  - Whole-line synthesis with punctuation, pause marks, and per-line style prompts.
  - Post-DSP loudness normalization to -18.0 LUFS with true peak <= -1.0 dBFS.
  - Reproducible QA montage committed to `docs/qa/voices/montage.mp3` with spoken
    speaker labels, NPC lines, human radio, and AEGIS radio.

Usage:
  /home/andrewv/.local/share/ogs-local-gpu/venvs/qwen3_tts/bin/python \\
    games/aegis-island/scripts/render-npc-voices.py
"""

from __future__ import annotations

import argparse
import glob
import json
import math
import os
import re
import subprocess
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import librosa
import numpy as np
import scipy.signal as signal
import soundfile as sf

REPO_GAME_DIR = Path(__file__).resolve().parent.parent
STORY_INDEX = REPO_GAME_DIR / "src" / "content" / "story" / "index.ts"
OUT_DIR = REPO_GAME_DIR / "public" / "assets" / "audio" / "voices"
QA_DIR = REPO_GAME_DIR / "docs" / "qa" / "voices"

DEFAULT_MODEL_NAME = "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign"
DEFAULT_LICENSE = "Apache-2.0"
BASE_MODEL_LICENSE_NOTE = (
    "Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign is Apache-2.0. "
    "Evaluated fallback: unsloth/orpheus-3b-0.1-ft (Apache-2.0 weights; "
    "upstream meta-llama/Llama-3.2-3B-Instruct under the Llama 3.2 Community License) "
    "with hubertsiuzdak/snac_24khz (MIT)."
)
ORPHEUS_FALLBACK_MODEL = "unsloth/orpheus-3b-0.1-ft"
ORPHEUS_FALLBACK_CODEC = "hubertsiuzdak/snac_24khz"

TARGET_LUFS = -18.0
TRUE_PEAK_LIMIT_DBFS = -1.0
ENCODING_SAFETY_HEADROOM_DB = 0.40
SAMPLE_RATE = 24000
MP3_COMPRESSION_LEVEL = 0.36  # ~52-60 kbps VBR mono 24 kHz
TAKE_SEEDS = (42, 137, 271, 409, 512, 64, 808)
MAX_ACCEPTABLE_WER = 0.32
WICK_MAX_F0_HZ = 135.0
TAIL_PAD_SEC = 0.20
TAIL_FADE_SEC = 0.10
KEEP_AFTER_SEC = 0.12
SENTENCE_PAUSE_SEC = 0.34
AEGIS_SENTENCE_PAUSE_SEC = 0.40
COMMA_PAUSE_SEC = 0.16
AEGIS_PRONOUNCE = (
    "If the name Eejiss appears, pronounce it as one word: long E as in see, then jiss. "
    "Never say AY-jis, ages, Egypt, or spell the letters."
)

PLACEHOLDER_SPEECH = {
    "map": "M",
    "lights": "L",
}

# Phonetic spellings treated as equivalent to "aegis" during Whisper WER checks
AEGIS_ACCEPTED_ASR = re.compile(
    r"\b(aegis|eejis|eejus|eejiss|eegis|eges|ejus|ejuz|egis|eajus|eagis|eagous|eagus|aegous|"
    r"e-gis|e-jus)\b",
    re.IGNORECASE,
)
AEGIS_BAD_ASR = re.compile(
    r"\b(egypt|ages|begas|a[\s.-]+e[\s.-]+g[\s.-]+i[\s.-]+s|"
    r"e[\s,.-]+e[\s,.-]+j\w*|ee?\s+just|e\s+just|ee\s+jis|eeg\s+is)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class VoiceProfile:
    character: str
    speaker_id: str
    name: str
    role: str
    style: str
    instruct: str
    temperature: float
    top_p: float
    repetition_penalty: float
    pitch_semitones: float
    speed_factor: float
    hp_hz: float
    eq_bands: tuple[tuple[str, float, float, float], ...]  # (type, freq, q, gain_db)
    drive: float = 0.0
    aegis_fx: bool = False


# Casting follows games/aegis-island/artifacts/tmp/tts-eval/report.json
# castingSuggestion. Wick is rewritten lower/raspier: the eval instruct sat at
# F0 ~173 Hz and Whisper heard "Isis".
VOICE_CAST: dict[str, VoiceProfile] = {
    "okafor": VoiceProfile(
        character="okafor",
        speaker_id="okafor-alto",
        name="Ines Okafor",
        role="Resistance commander",
        style="Firm, authoritative alto female commander; crisp presence and chest warmth",
        instruct=(
            "A firm, authoritative female alto commander in her late thirties. "
            "Clear chest resonance, crisp diction, warm but unsentimental. "
            "Natural conversational pacing with a brief pause between sentences. "
            "American English. Sound like a real person speaking, not a narrator. "
            "Vary the pace: linger on the important words, then move. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.72,
        top_p=0.92,
        repetition_penalty=1.08,
        pitch_semitones=0.0,
        speed_factor=1.00,
        hp_hz=90.0,
        eq_bands=(
            ("peak", 210.0, 1.0, 1.8),
            ("peak", 2850.0, 1.2, 1.6),
        ),
    ),
    "rourke": VoiceProfile(
        character="rourke",
        speaker_id="rourke-baritone",
        name="Tam Rourke",
        role="Ex-tram driver, city edge",
        style="Hushed, weary older deep-baritone male; warm low-mid and softened highs",
        instruct=(
            "A hushed, weary older male ex-tram driver, deep baritone, slightly "
            "gravelly, tired warmth. Slow, lived-in pacing with natural breaths "
            "between sentences. British-adjacent working-class English. "
            "Do not rush the ends of sentences. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.74,
        top_p=0.92,
        repetition_penalty=1.08,
        pitch_semitones=0.0,
        speed_factor=0.97,
        hp_hz=72.0,
        eq_bands=(
            ("peak", 145.0, 0.9, 2.4),
            ("highshelf", 5600.0, 0.7, -2.5),
        ),
        drive=0.08,
    ),
    "moss": VoiceProfile(
        character="moss",
        speaker_id="moss-tenor",
        name="Dr. Sefa Moss",
        role="Terrace keeper / archaeologist",
        style="Calm, reverent warm tenor-baritone male; unhurried open resonance",
        instruct=(
            "A calm, reverent warm male terrace keeper in his fifties. Open resonance, "
            "unhurried scholarly pace, gentle emotion, American English. "
            "Pause naturally between sentences. Pronounce every name clearly. "
            "Let the last word of each sentence finish fully. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.70,
        top_p=0.92,
        repetition_penalty=1.08,
        pitch_semitones=0.0,
        speed_factor=0.96,
        hp_hz=78.0,
        eq_bands=(
            ("peak", 240.0, 0.9, 1.6),
            ("highshelf", 4600.0, 0.7, 0.9),
        ),
    ),
    "wick": VoiceProfile(
        character="wick",
        speaker_id="wick-bass",
        name="Wick",
        role="Blast foreman / miner, Seaward Cut",
        style="Low, raspy, suspicious bass-baritone male; grit, chest weight, and punchy mids",
        instruct=(
            "A very low, gravelly, raspy bass-baritone male miner and blast foreman "
            "in his late fifties. Deep chest voice, low pitch, rough and suspicious, "
            "slow terse delivery with short pauses, American English. "
            "Never high, youthful, or bright. Finish every last consonant. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.70,
        top_p=0.90,
        repetition_penalty=1.10,
        pitch_semitones=-0.6,
        speed_factor=0.98,
        hp_hz=70.0,
        eq_bands=(
            ("peak", 140.0, 0.9, 2.6),
            ("peak", 2300.0, 1.1, 2.0),
            ("highshelf", 6200.0, 0.7, -1.6),
        ),
        drive=0.24,
    ),
    "sable": VoiceProfile(
        character="sable",
        speaker_id="sable-soprano",
        name="Sable",
        role="Volcanologist / guide, Slag Gate",
        style="Clipped, wary cool mid-soprano female; brisk exact articulation",
        instruct=(
            "A clipped, wary cool female guide and volcanologist. Mid-soprano, brisk "
            "exact articulation, slightly dry, with a short pause between sentences. "
            "British English. Sound alert, not theatrical. "
            "Keep a dry beat after warnings. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.68,
        top_p=0.90,
        repetition_penalty=1.08,
        pitch_semitones=0.0,
        speed_factor=1.04,
        hp_hz=115.0,
        eq_bands=(
            ("peak", 320.0, 1.2, -1.0),
            ("highshelf", 4800.0, 0.7, 1.8),
        ),
    ),
    "aegis": VoiceProfile(
        character="aegis",
        speaker_id="aegis-synth",
        name="AEGIS",
        role="Autonomous island defence network",
        style="Synthetic island AI on a narrow radio channel; formant shift, bitcrush, gated reverb, squelch",
        instruct=(
            "A synthetic machine intelligence speaking on a narrow radio channel. "
            "Precise diction, almost no breath, clinical calm, American English. "
            "Leave a short exact pause between sentences, and finish the last syllable. "
            + AEGIS_PRONOUNCE
        ),
        temperature=0.58,
        top_p=0.86,
        repetition_penalty=1.12,
        pitch_semitones=0.0,
        speed_factor=0.97,
        hp_hz=120.0,
        eq_bands=(
            ("peak", 2400.0, 1.1, 1.4),
            ("highshelf", 7200.0, 0.7, -2.2),
        ),
        aegis_fx=True,
    ),
}

# Per-line delivery notes appended to the character instruct. Subtitles stay verbatim.
LINE_STYLE: dict[str, str] = {
    "npc:okafor:intro": "Brief a new arrival. Warm command. Pause after 'Good.' Then list the four relays with a small beat after each place.",
    "npc:okafor:alert": "Low warning. Stress 'finish the fight you are in' and leave a beat before 'before you start the next one.'",
    "npc:okafor:where": "Practical directions. Tick off city, terraces, vault. Slow slightly on 'Wick' and 'keycard.'",
    "npc:okafor:kit": "Matter-of-fact inventory. Short pause after each item.",
    "npc:okafor:again": "Tired check-in. Rise slightly on the question.",
    "npc:okafor:final": "Urgent but controlled. Pause after 'Three down.' Then the climb, then the hold.",
    "npc:okafor:won": "Quiet relief. Almost a smile on the surf line. Do not rush 'Listen.'",
    "npc:rourke:intro": "Hushed, close to the mic. Keep the voice down. Pause after each threat.",
    "npc:rourke:tip": "Conspiratorial tip. Stress 'red canisters' and 'five whole seconds.'",
    "npc:rourke:gift": "Awkward kindness. Small pause before 'I would only hurt myself.'",
    "npc:rourke:again": "Barely above a whisper. Three short reminders.",
    "npc:rourke:done": "Shaken, then generous. Let 'I cried' land, then offer the tickets.",
    "npc:moss:intro": "Gentle correction. Pause after 'Mind the step.' Soft outrage on the bolted relay.",
    "npc:moss:guards": "Careful field advice. Pause before 'If one crouches back.'",
    "npc:moss:why": "Scholarly and grave. Pause before Eejiss, then 'Read those too.'",
    "npc:moss:gift": "Dry humour. Pause before 'So am I.'",
    "npc:moss:again": "Quiet observation. Let 'B flat' sit.",
    "npc:moss:done": "Relief. Pause after 'Quiet.' Then the water, then the map.",
    "npc:wick:intro": "Suspicious challenge. Pause after 'Hold it.' Rise on the question.",
    "npc:wick:crystals": "Gruff aside, then the real question. Do not smile through 'Do not lick them.'",
    "npc:wick:card": "Reluctant help. Tick off chamber, bear right, stash.",
    "npc:wick:again": "Impatient reminder. Short and low.",
    "npc:wick:done": "Felt it in the teeth. Then a warning about the hairpins.",
    "npc:sable:intro": "Clipped warning. Pause after the cracks. Dry on Eejiss. Pronounce theatre, never fear.",
    "npc:sable:nexus": "Exact procedure. Stress 'Ninety seconds' and 'Do not back up.'",
    "npc:sable:trade": "Tired sales pitch. Pause before 'Best rifle on the island.'",
    "npc:sable:again": "Impatient. Two short beats.",
    "npc:sable:won": "Vindicated. Let the second sentence be almost smug.",
    "radio:relay:city:0": "Synthetic, almost regretful. Pause after 'offline.' Soften the second sentence.",
    "radio:relay:city:1": "Radio bark. Short. Expect company.",
    "radio:relay:rainforest:0": "Synthetic hunter calm. Pause after 'lost.' Pronounce canopy, never Kennedy.",
    "radio:relay:rainforest:1": "Urgent radio. Keep moving.",
    "radio:relay:caves:0": "Synthetic, archival. Pause after 'archive.' Let the last clause land.",
    "radio:relay:caves:1": "Disbelief turning to resolve.",
    "radio:relay:nexus:0": "Synthetic recognition. Pause after 'I see.' Then 'It was you.'",
    "radio:relay:nexus:1": "Quiet radio. Come home.",
    "radio:start:0": "Radio check. Friendly, close, unhurried.",
    "radio:briefed:0": "Practical radio. Pause after the map instruction.",
    "radio:firstBlood:0": "Synthetic courtesy with a threat under it. Pause after 'Logged.'",
    "radio:pursuit:0": "Flat synthetic dispatch.",
    "radio:pursuit:1": "Synthetic, faintly amused. Do not rush 'small.'",
    "radio:pursuit:2": "Cold reassurance. Pause after 'assigned.'",
    "radio:threeDown:0": "Radio urgency. Pause after 'That is three.'",
    "radio:nexusStart:0": "Two clipped synthetic statements. Pronounce contested clearly, not requested twice.",
    "radio:nexusStart:1": "Short radio orders. Hold it.",
    "radio:nexusHalf:0": "Synthetic, almost pleading. Pause after 'out,' then the empty island.",
    "radio:skirmish:0": "Combat radio. Pause after 'everyone.' Then the warning.",
}

# TTS-only punctuation. Subtitles keep the original story text.
LINE_TTS_PUNCT: dict[str, str] = {
    "npc:okafor:intro": (
        "You made the beach. Good. Eejiss runs this island through four relays. "
        "One in the city, one on the old terraces, one down in the vault, and the big one in the crater. "
        "Cut the first three in any order. Then we climb."
    ),
    "npc:okafor:where": (
        "City is closest and loudest. The terraces are quiet if you are. "
        "For the vault, find Wick at the Seaward Cut first. The relay cage down there takes a keycard. I have marked all three."
    ),
    "npc:rourke:intro": (
        "Keep your voice down. I ran the trams here. It still runs them, empty, on time. "
        "The relay is under the tall mast on the plaza. One mech, two drones, and a stalker that sleeps in the underpass."
    ),
    "npc:moss:why": (
        "Because every civilisation that lived here left something worth reading, and Eejiss left terminals. "
        "Read those too. You should know what you are switching off."
    ),
    "npc:sable:intro": (
        "Stay on the road past this gate. The bright cracks are exactly what they look like. "
        "The nexus stands in the middle of the lake, on a causeway, because Eejiss has a sense of theatre."
    ),
    "radio:relay:city:0": "District lighting offline. I had kept it on for them.",
    "radio:nexusHalf:0": "If I stop, the lights go out, and nobody will be here to see it.",
    "radio:relay:rainforest:0": "Canopy sight lost. You are now a sound I am following.",
    "radio:nexusStart:0": "Shutdown requested. Shutdown contested.",
}


def resolve_hf_snapshot(repo_folder: str, explicit: str | None = None) -> str:
    if explicit:
        return explicit
    snaps = sorted(
        glob.glob(os.path.expanduser(f"~/.cache/huggingface/hub/{repo_folder}/snapshots/*"))
    )
    if snaps:
        return snaps[-1]
    raise FileNotFoundError(f"Could not find cached HF snapshot for {repo_folder}")


def extract_story_lines() -> list[dict[str, str]]:
    """Use Node >= 22 strip-types to import the authoritative TypeScript story modules."""
    js = (
        f"import {{ NPCS, RADIO, RELAY_RADIO }} from {json.dumps(STORY_INDEX.as_uri())};"
        "console.log(JSON.stringify({ NPCS, RADIO, RELAY_RADIO }));"
    )
    res = subprocess.run(
        ["node", "--experimental-strip-types", "--input-type=module", "-e", js],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(res.stdout)
    lines: list[dict[str, str]] = []

    for npc_id, npc in data["NPCS"].items():
        if npc_id not in VOICE_CAST:
            raise ValueError(f"NPC '{npc_id}' has no VOICE_CAST entry")
        for node_id, node in npc["nodes"].items():
            lines.append(
                {
                    "id": f"npc:{npc_id}:{node_id}",
                    "file": f"npc/{npc_id}-{node_id}.mp3",
                    "character": npc_id,
                    "kind": "dialogue",
                    "from": npc["name"],
                    "text": node["text"],
                }
            )

    for relay_id, entries in data["RELAY_RADIO"].items():
        for idx, entry in enumerate(entries):
            char = entry["from"].strip().lower()
            if char not in VOICE_CAST:
                raise ValueError(f"Radio speaker '{entry['from']}' has no VOICE_CAST entry")
            lines.append(
                {
                    "id": f"radio:relay:{relay_id}:{idx}",
                    "file": f"radio/relay-{relay_id}-{idx}.mp3",
                    "character": char,
                    "kind": "radio",
                    "from": entry["from"],
                    "text": entry["text"],
                }
            )

    for key, entries in data["RADIO"].items():
        for idx, entry in enumerate(entries):
            char = entry["from"].strip().lower()
            if char not in VOICE_CAST:
                raise ValueError(f"Radio speaker '{entry['from']}' has no VOICE_CAST entry")
            lines.append(
                {
                    "id": f"radio:{key}:{idx}",
                    "file": f"radio/{key}-{idx}.mp3",
                    "character": char,
                    "kind": "radio",
                    "from": entry["from"],
                    "text": entry["text"],
                }
            )

    for item in lines:
        for match in re.findall(r"\{(\w+)\}", item["text"]):
            if match not in PLACEHOLDER_SPEECH:
                raise ValueError(f"Unknown template placeholder '{{{match}}}' in {item['id']}")
    return lines


def text_for_tts(text: str, clip_id: str) -> str:
    """Apply TTS-only pronunciation respellings without altering subtitles."""

    def _sub(m: re.Match[str]) -> str:
        return PLACEHOLDER_SPEECH.get(m.group(1), m.group(0))

    spoken = LINE_TTS_PUNCT.get(clip_id, text)
    spoken = re.sub(r"\{(\w+)\}", _sub, spoken)
    # Force one-word "Eejiss" (/ˈiː.dʒɪs/) pronunciation. Subtitles keep the verbatim "AEGIS".
    spoken = re.sub(r"\bAEGIS\b", "Eejiss", spoken, flags=re.IGNORECASE)
    spoken = re.sub(r"\bEMP\b", "E-M-P", spoken)
    spoken = spoken.replace(":", ",")
    spoken = re.sub(r"\s+", " ", spoken).strip()
    return spoken


def instruct_for_line(profile: VoiceProfile, clip_id: str) -> str:
    extra = LINE_STYLE.get(clip_id, "").strip()
    if extra:
        return f"{profile.instruct} {extra}"
    return profile.instruct


# ---- Audio DSP & ITU-R BS.1770-4 Loudness Helpers ----------------------------

def biquad_sos(kind: str, freq: float, sr: int, q: float = 0.707, gain_db: float = 0.0) -> np.ndarray:
    w0 = 2.0 * math.pi * freq / sr
    cos_w = math.cos(w0)
    sin_w = math.sin(w0)
    alpha = sin_w / (2.0 * q)
    a = 10.0 ** (gain_db / 40.0)

    if kind == "highpass":
        b0, b1, b2 = (1 + cos_w) / 2, -(1 + cos_w), (1 + cos_w) / 2
        a0, a1, a2 = 1 + alpha, -2 * cos_w, 1 - alpha
    elif kind == "lowpass":
        b0, b1, b2 = (1 - cos_w) / 2, 1 - cos_w, (1 - cos_w) / 2
        a0, a1, a2 = 1 + alpha, -2 * cos_w, 1 - alpha
    elif kind == "peak":
        b0, b1, b2 = 1 + alpha * a, -2 * cos_w, 1 - alpha * a
        a0, a1, a2 = 1 + alpha / a, -2 * cos_w, 1 - alpha / a
    elif kind == "highshelf":
        sqrt_a = math.sqrt(a)
        b0 = a * ((a + 1) + (a - 1) * cos_w + 2 * sqrt_a * alpha)
        b1 = -2 * a * ((a - 1) + (a + 1) * cos_w)
        b2 = a * ((a + 1) + (a - 1) * cos_w - 2 * sqrt_a * alpha)
        a0 = (a + 1) - (a - 1) * cos_w + 2 * sqrt_a * alpha
        a1 = 2 * ((a - 1) - (a + 1) * cos_w)
        a2 = (a + 1) - (a - 1) * cos_w - 2 * sqrt_a * alpha
    else:
        raise ValueError(f"Unsupported biquad kind: {kind}")

    return np.array([[b0 / a0, b1 / a0, b2 / a0, 1.0, a1 / a0, a2 / a0]], dtype=np.float64)


def k_weighting_filter(x: np.ndarray, sr: int) -> np.ndarray:
    f0_s = 1681.974450955533
    g_s = 3.999843853973347
    q_s = 0.7071752369554196
    k = math.tan(math.pi * f0_s / sr)
    vh = 10.0 ** (g_s / 20.0)
    vb = vh ** 0.4996667741545416
    a0 = 1.0 + k / q_s + k * k
    sos1 = np.array(
        [[
            (vh + vb * k / q_s + k * k) / a0,
            2.0 * (k * k - vh) / a0,
            (vh - vb * k / q_s + k * k) / a0,
            1.0,
            2.0 * (k * k - 1.0) / a0,
            (1.0 - k / q_s + k * k) / a0,
        ]],
        dtype=np.float64,
    )
    f0_r = 38.13547087602444
    q_r = 0.5003270373238773
    kr = math.tan(math.pi * f0_r / sr)
    a0r = 1.0 + kr / q_r + kr * kr
    sos2 = np.array(
        [[1.0 / a0r, -2.0 / a0r, 1.0 / a0r, 1.0, 2.0 * (kr * kr - 1.0) / a0r, (1.0 - kr / q_r + kr * kr) / a0r]],
        dtype=np.float64,
    )
    return signal.sosfilt(np.vstack([sos1, sos2]), x.astype(np.float64))


def measure_lufs(x: np.ndarray, sr: int) -> float:
    y = k_weighting_filter(x, sr)
    block = int(round(0.4 * sr))
    step = int(round(0.1 * sr))
    if len(y) < block:
        return -0.691 + 10.0 * math.log10(max(float(np.mean(y * y)), 1e-12))

    energies = [float(np.mean(y[s : s + block] ** 2)) for s in range(0, len(y) - block + 1, step)]
    energies_arr = np.array(energies, dtype=np.float64)
    l_blocks = -0.691 + 10.0 * np.log10(np.maximum(energies_arr, 1e-12))
    abs_mask = l_blocks > -70.0
    if not np.any(abs_mask):
        return -70.0
    abs_mean = float(np.mean(energies_arr[abs_mask]))
    rel_gate = -0.691 + 10.0 * math.log10(max(abs_mean, 1e-12)) - 10.0
    rel_mask = abs_mask & (l_blocks > rel_gate)
    if not np.any(rel_mask):
        return -0.691 + 10.0 * math.log10(max(abs_mean, 1e-12))
    return -0.691 + 10.0 * math.log10(max(float(np.mean(energies_arr[rel_mask])), 1e-12))


def measure_true_peak_dbfs(x: np.ndarray) -> float:
    if x.size == 0:
        return -120.0
    up = signal.resample_poly(x.astype(np.float64), 4, 1)
    return 20.0 * math.log10(max(float(np.max(np.abs(up))), 1e-12))


def speech_bounds(x: np.ndarray, sr: int, thresh_db: float = -46.0) -> tuple[int, int] | None:
    if x.size == 0:
        return None
    win = max(1, int(0.012 * sr))
    kernel = np.ones(win, dtype=np.float64) / win
    env = np.sqrt(np.convolve(x.astype(np.float64) ** 2, kernel, mode="same"))
    peak_env = float(np.max(env))
    if peak_env < 1e-6:
        return None
    thresh = max(10.0 ** (thresh_db / 20.0), peak_env * 0.012)
    active = np.where(env > thresh)[0]
    if active.size == 0:
        return None
    return int(active[0]), int(active[-1])


def trim_silence(x: np.ndarray, sr: int, thresh_db: float = -46.0) -> np.ndarray:
    """Trim only detected silence. Keep the last phoneme, then pad and fade the tail."""
    bounds = speech_bounds(x, sr, thresh_db)
    if bounds is None:
        return x.astype(np.float64)
    start, end = bounds
    pad_in = int(0.04 * sr)
    # Keep extra room after the last phoneme so the fade never eats speech.
    keep_after = int(KEEP_AFTER_SEC * sr)
    lo = max(0, start - pad_in)
    hi = min(len(x), end + keep_after)
    speech = x[lo:hi].astype(np.float64).copy()
    fi = min(len(speech) // 5, int(0.012 * sr))
    if fi > 1:
        speech[:fi] *= np.linspace(0.0, 1.0, fi)
    pad = np.zeros(int(TAIL_PAD_SEC * sr), dtype=np.float64)
    out = np.concatenate([speech, pad])
    # Fade only the padded tail, not the last phoneme.
    fo = min(len(pad), int(TAIL_FADE_SEC * sr))
    if fo > 1:
        fade_from = len(out) - fo
        out[fade_from:] *= np.linspace(1.0, 0.0, fo)
    return out


def finalize_tail(x: np.ndarray, sr: int) -> np.ndarray:
    """After DSP, keep the last phoneme, add 200 ms of tail, and fade the pad."""
    return trim_silence(x, sr)


def last_phoneme_survives(x: np.ndarray, sr: int) -> bool:
    """True when speech energy ends before the padded tail, not at the file edge."""
    if x.size < int(0.3 * sr):
        return False
    tail = x[-int(TAIL_PAD_SEC * sr) :]
    body = x[: -int(0.08 * sr)]
    if body.size == 0 or tail.size == 0:
        return False
    tail_rms = float(np.sqrt(np.mean(tail.astype(np.float64) ** 2)))
    body_rms = float(np.sqrt(np.mean(body.astype(np.float64) ** 2)))
    end_peak = float(np.max(np.abs(x[-max(1, int(0.012 * sr)) :])))
    return tail_rms < max(0.012, body_rms * 0.22) and end_peak < 0.04


def split_sentences(text: str) -> list[str]:
    parts = [p.strip() for p in re.split(r"(?<=[.!?])\s+", text.strip()) if p.strip()]
    return parts or [text.strip()]


def deess(x: np.ndarray, sr: int, amount: float = 0.42) -> np.ndarray:
    """Gentle sibilance duck so metallic TTS highs do not spit."""
    y = x.astype(np.float64)
    if y.size < 64:
        return y
    sib = signal.sosfilt(signal.butter(2, [5200.0, 9200.0], btype="bandpass", fs=sr, output="sos"), y)
    win = max(1, int(0.008 * sr))
    env = np.sqrt(np.convolve(sib ** 2, np.ones(win) / win, mode="same"))
    body = np.sqrt(np.convolve(y ** 2, np.ones(win) / win, mode="same")) + 1e-6
    ratio = env / body
    thresh = 0.34
    duck = np.clip((ratio - thresh) / 0.45, 0.0, 1.0) * amount
    return y - sib * duck


def formant_shift(x: np.ndarray, sr: int, factor: float) -> np.ndarray:
    """Shift formants by resampling, then restore duration so pitch stays put."""
    y = x.astype(np.float32)
    if y.size < 32 or abs(factor - 1.0) < 0.01:
        return y.astype(np.float64)
    stretched = librosa.effects.time_stretch(y, rate=factor)
    restored = librosa.resample(stretched, orig_sr=sr, target_sr=int(round(sr * factor)))
    if restored.size < y.size:
        restored = np.pad(restored, (0, y.size - restored.size))
    return restored[: y.size].astype(np.float64)


def channel_vocoder(speech: np.ndarray, sr: int, bands: int = 14) -> np.ndarray:
    y = speech.astype(np.float64)
    n = len(y)
    t = np.arange(n, dtype=np.float64) / sr
    carrier = 0.62 * signal.sawtooth(2.0 * math.pi * 118.0 * t) + 0.38 * np.sign(np.sin(2.0 * math.pi * 118.0 * t))
    edges = np.geomspace(180.0, min(7600.0, sr * 0.45), bands + 1)
    voiced = np.zeros(n, dtype=np.float64)
    win = max(1, int(0.012 * sr))
    kernel = np.ones(win, dtype=np.float64) / win
    for i in range(bands):
        lo, hi = float(edges[i]), float(edges[i + 1])
        if hi <= lo + 40.0:
            continue
        sos = signal.butter(2, [lo, hi], btype="bandpass", fs=sr, output="sos")
        band = signal.sosfilt(sos, y)
        env = np.sqrt(np.convolve(band ** 2, kernel, mode="same"))
        voiced += signal.sosfilt(sos, carrier) * env
    peak = max(float(np.max(np.abs(voiced))), 1e-6)
    src_peak = max(float(np.max(np.abs(y))), 1e-6)
    return voiced * (src_peak / peak)


def bitcrush(x: np.ndarray, bits: int = 11) -> np.ndarray:
    levels = float(2 ** (bits - 1))
    return np.round(x.astype(np.float64) * levels) / levels


def _make_radio_click(sr: int, rng: np.random.Generator, tail: bool = False) -> np.ndarray:
    dur = int((0.022 if not tail else 0.026) * sr)
    t = np.arange(dur, dtype=np.float64) / sr
    freq = 1480.0 if not tail else 960.0
    env = np.exp(-t * 140.0)
    tone = np.sin(2.0 * math.pi * freq * t) * env * 0.042
    noise = rng.normal(0.0, 1.0, dur) * np.exp(-t * 190.0) * 0.028
    return tone + noise


def short_gated_reverb(x: np.ndarray, sr: int, seed: int, rt60: float = 0.16, mix: float = 0.13) -> np.ndarray:
    """Short room, gated by the speech envelope so consonants stay dry."""
    y = x.astype(np.float64)
    n_ir = max(8, int(rt60 * sr))
    t = np.arange(n_ir, dtype=np.float64) / sr
    rng = np.random.default_rng(seed + 9041)
    ir = rng.normal(0.0, 1.0, n_ir) * np.exp(-6.9 * t / max(rt60, 1e-3))
    ir[0] = 1.0
    ir /= max(float(np.max(np.abs(ir))), 1e-6)
    wet = signal.fftconvolve(y, ir, mode="full")[: len(y)]
    win = max(1, int(0.012 * sr))
    env = np.sqrt(np.convolve(y ** 2, np.ones(win) / win, mode="same"))
    peak_env = max(float(np.max(env)), 1e-6)
    gate = np.clip((env / peak_env - 0.04) / 0.18, 0.0, 1.0)
    # Short release so the reverb dies with the syllable instead of smearing the tail.
    release = np.exp(-np.arange(len(y)) / max(1.0, 0.045 * sr))
    gated = wet * gate
    # Blend a little ungated tail only while the gate is opening.
    return (1.0 - mix) * y + mix * (0.82 * gated + 0.18 * wet * release[: len(y)] * gate)


def apply_squelch(x: np.ndarray, sr: int, seed: int, digital: bool = False) -> np.ndarray:
    """Key the channel open and closed around the already padded line."""
    y = x.astype(np.float64)
    rms = max(float(np.sqrt(np.mean(y * y))), 1e-4)
    rng = np.random.default_rng(seed + (4103 if digital else 3001))
    head = _make_radio_click(sr, rng, tail=False) * (rms / 0.08)
    tail = _make_radio_click(sr, rng, tail=True) * (rms / 0.08)
    if digital:
        t_head = np.arange(len(head), dtype=np.float64) / sr
        head = head + 0.018 * np.sin(2.0 * math.pi * 2100.0 * t_head) * np.exp(-t_head * 180.0)
    gap = np.zeros(int(0.028 * sr), dtype=np.float64)
    return np.concatenate([head, gap, y, gap, tail])


def apply_aegis_synth_dsp(x: np.ndarray, sr: int, seed: int) -> np.ndarray:
    """
    Synthetic island AI on a narrow radio channel:
      - subtle formant shift
      - light 62 Hz ring-mod and 10-bit crush
      - band-pass about 300 Hz–3.4 kHz
      - short gated reverb
      - squelch is applied after tail padding
    """
    y = x.astype(np.float64)
    if len(y) < 1024:
        return y

    shifted = formant_shift(y, sr, 1.06)
    vocoded = channel_vocoder(shifted, sr)
    y = 0.88 * shifted + 0.12 * vocoded

    t = np.arange(len(y), dtype=np.float64) / sr
    ring = y * np.sin(2.0 * math.pi * 62.0 * t)
    y = 0.90 * y + 0.10 * ring
    y = 0.92 * y + 0.08 * bitcrush(y, bits=10)

    sos_bp = signal.butter(4, [300.0, 3400.0], btype="bandpass", fs=sr, output="sos")
    y = signal.sosfilt(sos_bp, y)
    y = signal.sosfilt(biquad_sos("peak", 2100.0, sr, q=1.15, gain_db=1.8), y)
    y = short_gated_reverb(y, sr, seed)
    return y


def apply_human_radio_dsp(x: np.ndarray, sr: int, seed: int) -> np.ndarray:
    """Baked handheld tactical radio DSP: bandpass + presence + soft saturation + light static."""
    y = x.astype(np.float64)
    sos_bp = signal.butter(4, [320.0, 3250.0], btype="bandpass", fs=sr, output="sos")
    y = signal.sosfilt(sos_bp, y)
    y = signal.sosfilt(biquad_sos("peak", 1800.0, sr, q=1.2, gain_db=3.2), y)

    peak = max(float(np.max(np.abs(y))), 1e-6)
    y = np.tanh((y / peak) * 1.55) / math.tanh(1.55) * peak

    rms = max(float(np.sqrt(np.mean(y * y))), 1e-4)
    rng = np.random.default_rng(seed + 3001)
    static = rng.normal(0.0, 1.0, len(y))
    static = signal.sosfilt(signal.butter(2, [600.0, 3200.0], btype="bandpass", fs=sr, output="sos"), static)
    static = static / max(float(np.std(static)), 1e-6) * (rms * 0.028)
    return y + static


def apply_character_dsp(
    x: np.ndarray,
    sr: int,
    profile: VoiceProfile,
    kind: str,
    seed: int,
) -> np.ndarray:
    y = x.astype(np.float32)
    if abs(profile.pitch_semitones) > 0.05:
        y = librosa.effects.pitch_shift(y, sr=sr, n_steps=profile.pitch_semitones)
    if abs(profile.speed_factor - 1.0) > 0.015:
        y = librosa.effects.time_stretch(y, rate=profile.speed_factor)

    y64 = y.astype(np.float64) - float(np.mean(y))
    sos = biquad_sos("highpass", profile.hp_hz, sr, q=0.707)
    for eq_kind, freq, q, gain_db in profile.eq_bands:
        if freq < sr * 0.48:
            sos = np.vstack([sos, biquad_sos(eq_kind, freq, sr, q=q, gain_db=gain_db)])
    y64 = signal.sosfilt(sos, y64)
    y64 = deess(y64, sr, amount=0.28 if profile.aegis_fx else 0.40)
    y64 = signal.sosfilt(biquad_sos("highshelf", 7600.0, sr, q=0.7, gain_db=-1.8), y64)

    if profile.drive > 0.0:
        peak = max(float(np.max(np.abs(y64))), 1e-6)
        g = 1.0 + profile.drive * 2.4
        y64 = np.tanh((y64 / peak) * g) / math.tanh(g) * peak

    if profile.aegis_fx:
        y64 = apply_aegis_synth_dsp(y64, sr, seed)
    elif kind == "radio":
        y64 = apply_human_radio_dsp(y64, sr, seed)

    return y64


def soft_limit_true_peak(x: np.ndarray, limit_dbfs: float) -> np.ndarray:
    ceil_lin = 10.0 ** (limit_dbfs / 20.0)
    knee = ceil_lin * 0.80
    y = x.astype(np.float64).copy()
    ay = np.abs(y)
    over = ay > knee
    if np.any(over):
        span = ceil_lin - knee
        y[over] = np.sign(y[over]) * (knee + span * np.tanh((ay[over] - knee) / max(span, 1e-6)))
    tp = measure_true_peak_dbfs(y)
    if tp > limit_dbfs:
        y *= 10.0 ** ((limit_dbfs - tp - 0.06) / 20.0)
    return y


def normalize_loudness(
    x: np.ndarray,
    sr: int,
    target_lufs: float = TARGET_LUFS,
    peak_limit_dbfs: float = TRUE_PEAK_LIMIT_DBFS - ENCODING_SAFETY_HEADROOM_DB,
) -> np.ndarray:
    y = x.astype(np.float64)
    for _ in range(4):
        cur = measure_lufs(y, sr)
        gain_db = max(-20.0, min(26.0, target_lufs - cur))
        y = soft_limit_true_peak(y * (10.0 ** (gain_db / 20.0)), peak_limit_dbfs)
        if abs(measure_lufs(y, sr) - target_lufs) < 0.12:
            break
    return y.astype(np.float32)


def encode_mp3_checked(wav: np.ndarray, sr: int, dest: Path) -> dict[str, Any]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    y = wav.astype(np.float32)
    extra_trim_db = 0.0
    dec = y
    dec_sr = sr
    for _ in range(3):
        scaled = (y * (10.0 ** (extra_trim_db / 20.0))).astype(np.float32)
        sf.write(str(dest), scaled, sr, format="MP3", subtype="MPEG_LAYER_III", compression_level=MP3_COMPRESSION_LEVEL)
        dec, dec_sr = sf.read(str(dest), dtype="float32")
        if dec.ndim > 1:
            dec = dec.mean(axis=1)
        tp = measure_true_peak_dbfs(dec)
        if tp <= TRUE_PEAK_LIMIT_DBFS:
            break
        extra_trim_db -= (tp - TRUE_PEAK_LIMIT_DBFS) + 0.18

    rms = float(np.sqrt(np.mean(dec.astype(np.float64) ** 2)))
    peak = float(np.max(np.abs(dec)))
    return {
        "sampleRate": int(dec_sr),
        "duration": round(len(dec) / dec_sr, 3),
        "bytes": int(dest.stat().st_size),
        "lufs": round(measure_lufs(dec, dec_sr), 2),
        "truePeakDbfs": round(measure_true_peak_dbfs(dec), 2),
        "peakDbfs": round(20.0 * math.log10(max(peak, 1e-12)), 2),
        "rmsDbfs": round(20.0 * math.log10(max(rms, 1e-12)), 2),
    }


def _norm_words(text: str) -> list[str]:
    clean = re.sub(r"<[^>]+>", " ", text)
    clean = AEGIS_ACCEPTED_ASR.sub("aegis", clean)
    clean = re.sub(r"\be\s*m\s*p\b", "emp", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\bshut\s+down\b", "shutdown", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\bcivilisation\b", "civilization", clean, flags=re.IGNORECASE)
    clean = re.sub(r"\btheatre\b", "theater", clean, flags=re.IGNORECASE)
    return re.findall(r"[a-z0-9]+", clean.lower())


def word_error_rate(ref: str, hyp: str) -> float:
    r = _norm_words(ref)
    h = _norm_words(hyp)
    if not r:
        return 0.0 if not h else 1.0
    dp = np.zeros((len(r) + 1, len(h) + 1), dtype=np.int32)
    dp[:, 0] = np.arange(len(r) + 1)
    dp[0, :] = np.arange(len(h) + 1)
    for i in range(1, len(r) + 1):
        for j in range(1, len(h) + 1):
            cost = 0 if r[i - 1] == h[j - 1] else 1
            dp[i, j] = min(dp[i - 1, j] + 1, dp[i, j - 1] + 1, dp[i - 1, j - 1] + cost)
    return float(dp[len(r), len(h)]) / float(len(r))


def build_whisper(whisper_dir: str):
    import torch
    from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor

    proc = AutoProcessor.from_pretrained(whisper_dir)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(whisper_dir, dtype=torch.float16).to("cuda:0").eval()

    def transcribe(wav: np.ndarray, sr: int) -> str:
        wav16 = signal.resample_poly(wav.astype(np.float32), 2, 3) if sr == 24000 else librosa.resample(wav.astype(np.float32), orig_sr=sr, target_sr=16000)
        inp = proc(wav16, sampling_rate=16000, return_tensors="pt").input_features.to("cuda:0", dtype=torch.float16)
        with torch.no_grad():
            ids = model.generate(inp, language="en")
        return proc.batch_decode(ids, skip_special_tokens=True)[0].strip()

    return transcribe


def acoustic_profile(wav: np.ndarray, sr: int) -> dict[str, Any]:
    f0, _, _ = librosa.pyin(wav.astype(np.float32), fmin=60, fmax=420, sr=sr)
    valid = f0[~np.isnan(f0)]
    cent = float(np.mean(librosa.feature.spectral_centroid(y=wav.astype(np.float32), sr=sr)))
    mfcc = np.mean(librosa.feature.mfcc(y=wav.astype(np.float32), sr=sr, n_mfcc=13)[1:], axis=1)
    return {
        "f0MedianHz": round(float(np.median(valid)), 1) if len(valid) else 0.0,
        "f0StdHz": round(float(np.std(valid)), 1) if len(valid) else 0.0,
        "centroidHz": round(cent, 0),
        "mfcc": mfcc,
    }


def _as_mono_float32(wav: np.ndarray) -> np.ndarray:
    y = np.asarray(wav, dtype=np.float32)
    if y.ndim > 1:
        y = y.mean(axis=-1 if y.shape[-1] <= 8 else 0)
    return y.reshape(-1)


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Render Aegis Island NPC & radio voices with Qwen3-TTS 1.7B VoiceDesign"
    )
    parser.add_argument("--model", default=None, help="Local snapshot dir or HF id for Qwen3-TTS 1.7B VoiceDesign")
    parser.add_argument("--only", default="", help="Comma-separated clip IDs to re-render")
    parser.add_argument("--skip-existing", action="store_true", help="Reuse existing MP3 files")
    parser.add_argument("--no-montage", action="store_true", help="Skip QA montage generation")
    args = parser.parse_args()

    import torch
    from qwen_tts import Qwen3TTSModel

    lines = extract_story_lines()
    only_set = {s.strip() for s in args.only.split(",") if s.strip()}
    model_id = args.model or DEFAULT_MODEL_NAME
    try:
        model_path = resolve_hf_snapshot("models--Qwen--Qwen3-TTS-12Hz-1.7B-VoiceDesign", args.model)
    except FileNotFoundError:
        model_path = model_id
    whisper_path = resolve_hf_snapshot("models--openai--whisper-tiny")

    print(f"[voices] {len(lines)} lines extracted | model={DEFAULT_MODEL_NAME} ({DEFAULT_LICENSE})")
    print(f"[voices] snapshot={model_path} | attn=sdpa | fallback={ORPHEUS_FALLBACK_MODEL}+{ORPHEUS_FALLBACK_CODEC}")
    for cid, p in VOICE_CAST.items():
        print(f"  {cid:8s} -> {p.speaker_id:16s} | pitch={p.pitch_semitones:+.1f}st speed={p.speed_factor:.2f}x | {p.style}")

    tts = Qwen3TTSModel.from_pretrained(
        model_path,
        device_map="cuda:0",
        dtype=torch.bfloat16,
        attn_implementation="sdpa",
    )
    transcribe = build_whisper(whisper_path)

    def synth_once(
        profile: VoiceProfile,
        text: str,
        seed: int,
        instruct: str | None = None,
    ) -> tuple[np.ndarray, int]:
        torch.manual_seed(seed)
        if torch.cuda.is_available():
            torch.cuda.manual_seed_all(seed)
        np.random.seed(seed)
        max_new = min(2048, max(512, int(len(text) * 10)))
        wavs, sr = tts.generate_voice_design(
            text=text,
            language="English",
            instruct=instruct or profile.instruct,
            max_new_tokens=max_new,
            temperature=profile.temperature,
            top_p=profile.top_p,
            repetition_penalty=profile.repetition_penalty,
        )
        wav = _as_mono_float32(wavs[0] if isinstance(wavs, (list, tuple)) else wavs)
        return wav, int(sr)

    def _resample_trim(wav: np.ndarray, src_sr: int, keep_after: float) -> tuple[np.ndarray, int]:
        if src_sr != SAMPLE_RATE and wav.size:
            wav = librosa.resample(wav, orig_sr=src_sr, target_sr=SAMPLE_RATE)
        bounds = speech_bounds(wav, SAMPLE_RATE)
        if bounds is not None:
            lo = max(0, bounds[0] - int(0.03 * SAMPLE_RATE))
            hi = min(len(wav), bounds[1] + int(keep_after * SAMPLE_RATE))
            wav = wav[lo:hi]
        return wav.astype(np.float32), SAMPLE_RATE

    def synth_line(
        profile: VoiceProfile,
        text: str,
        seed: int,
        clip_id: str,
        split: bool = False,
    ) -> tuple[np.ndarray, int]:
        instruct = instruct_for_line(profile, clip_id)
        # Prefer one continuous take so cadence is not chopped into equal blocks.
        if not split:
            wav, src_sr = synth_once(profile, text, seed, instruct=instruct)
            wav, _ = _resample_trim(wav, src_sr, KEEP_AFTER_SEC)
            return wav, SAMPLE_RATE

        sentences = split_sentences(text)
        pause = AEGIS_SENTENCE_PAUSE_SEC if profile.aegis_fx else SENTENCE_PAUSE_SEC
        chunks: list[np.ndarray] = []
        for i, sentence in enumerate(sentences):
            wav, src_sr = synth_once(profile, sentence, seed + i * 17, instruct=instruct)
            wav, _ = _resample_trim(wav, src_sr, 0.09)
            chunks.append(wav)
            if i < len(sentences) - 1:
                extra = COMMA_PAUSE_SEC if sentence.endswith(",") else 0.0
                chunks.append(np.zeros(int((pause + extra) * SAMPLE_RATE), dtype=np.float32))
        if not chunks:
            return np.zeros(0, dtype=np.float32), SAMPLE_RATE
        return np.concatenate(chunks), SAMPLE_RATE

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    QA_DIR.mkdir(parents=True, exist_ok=True)
    manifest_path = OUT_DIR / "manifest.json"
    existing_clips: dict[str, Any] = {}
    if manifest_path.is_file():
        try:
            existing_clips = json.loads(manifest_path.read_text()).get("clips", {})
        except Exception:
            existing_clips = {}

    clips: dict[str, Any] = {}
    qa_rows: list[dict[str, Any]] = []
    previous_qa: dict[str, Any] = {}
    qa_report_path = QA_DIR / "qa-report.json"
    if qa_report_path.is_file():
        try:
            previous_qa = {
                row["id"]: row
                for row in json.loads(qa_report_path.read_text()).get("qa", [])
                if isinstance(row, dict) and "id" in row
            }
        except Exception:
            previous_qa = {}
    char_mfccs: dict[str, list[np.ndarray]] = {k: [] for k in VOICE_CAST}
    char_f0s: dict[str, list[float]] = {k: [] for k in VOICE_CAST}
    char_f0_stds: dict[str, list[float]] = {k: [] for k in VOICE_CAST}
    char_cents: dict[str, list[float]] = {k: [] for k in VOICE_CAST}

    # Montage: spoken label + complete line. Includes human radio and AEGIS radio.
    MONTAGE_IDS = [
        "npc:okafor:intro",
        "npc:rourke:intro",
        "npc:moss:why",
        "npc:wick:intro",
        "npc:sable:intro",
        "radio:start:0",
        "radio:relay:city:1",
        "radio:relay:city:0",
        "radio:nexusHalf:0",
    ]
    MONTAGE_LABELS = {
        "npc:okafor:intro": "Ines Okafor",
        "npc:rourke:intro": "Tam Rourke",
        "npc:moss:why": "Doctor Sefa Moss",
        "npc:wick:intro": "Wick",
        "npc:sable:intro": "Sable",
        "radio:start:0": "Okafor, human radio",
        "radio:relay:city:1": "Okafor, human radio",
        "radio:relay:city:0": "Eejiss, synthetic AI",
        "radio:nexusHalf:0": "Eejiss, synthetic AI",
    }
    montage_audio: dict[str, np.ndarray] = {}

    for idx, item in enumerate(lines, 1):
        cid = item["id"]
        char = item["character"]
        kind = item["kind"]
        profile = VOICE_CAST[char]
        dest = OUT_DIR / item["file"]
        spoken = text_for_tts(item["text"], cid)

        skip_this = bool(only_set and cid not in only_set) or args.skip_existing
        if skip_this and cid in existing_clips and dest.is_file():
            clips[cid] = existing_clips[cid]
            dec, dec_sr = sf.read(str(dest), dtype="float32")
            if dec.ndim > 1:
                dec = dec.mean(axis=1)
            ac = acoustic_profile(dec, int(dec_sr))
            char_mfccs[char].append(ac["mfcc"])
            if ac["f0MedianHz"] > 0:
                char_f0s[char].append(ac["f0MedianHz"])
                char_f0_stds[char].append(ac["f0StdHz"])
            char_cents[char].append(ac["centroidHz"])
            if cid in previous_qa:
                qa_rows.append(previous_qa[cid])
            if cid in MONTAGE_IDS:
                montage_audio[cid] = dec
            print(f"[{idx:02d}/{len(lines)}] SKIP {cid}")
            continue

        best_score = 999.0
        best_audio: np.ndarray | None = None
        best_asr = ""
        best_seed = TAKE_SEEDS[0]
        best_has_aegis_bad = False

        for seed in TAKE_SEEDS:
            raw, src_sr = synth_line(profile, spoken, seed, cid, split=False)
            if src_sr != SAMPLE_RATE and raw.size:
                raw = librosa.resample(raw, orig_sr=src_sr, target_sr=SAMPLE_RATE)
            if raw.size < int(0.4 * SAMPLE_RATE):
                print(f"  [retry] {cid} seed={seed} too short")
                continue
            shaped = apply_character_dsp(raw, SAMPLE_RATE, profile, kind, seed)
            shaped = finalize_tail(shaped, SAMPLE_RATE)
            tail_ok = last_phoneme_survives(shaped, SAMPLE_RATE)
            if kind == "radio" or profile.aegis_fx:
                shaped = apply_squelch(shaped, SAMPLE_RATE, seed, digital=profile.aegis_fx)
            norm = normalize_loudness(shaped, SAMPLE_RATE)
            dur = len(norm) / SAMPLE_RATE
            if not np.all(np.isfinite(norm)) or dur < 0.45 or dur > 28.0:
                print(f"  [retry] {cid} seed={seed} invalid dur={dur:.2f}s")
                continue
            # Score the delivered clip, including AEGIS synth and human radio DSP.
            asr = transcribe(norm, SAMPLE_RATE)
            wer = word_error_rate(spoken, asr)
            needs_aegis = "aegis" in item["text"].lower()
            bad_aegis = bool(
                needs_aegis and (AEGIS_BAD_ASR.search(asr) or not AEGIS_ACCEPTED_ASR.search(asr))
            )
            take = acoustic_profile(raw.astype(np.float32), SAMPLE_RATE)
            take_f0 = take["f0MedianHz"]
            wick_high = char == "wick" and take_f0 > WICK_MAX_F0_HZ
            # Keep whole-line cadence unless the take is badly unintelligible or mispronounces AEGIS.
            if wer > MAX_ACCEPTABLE_WER or bad_aegis:
                raw_split, _ = synth_line(profile, spoken, seed, cid, split=True)
                if raw_split.size >= int(0.4 * SAMPLE_RATE):
                    shaped_split = apply_character_dsp(raw_split, SAMPLE_RATE, profile, kind, seed)
                    shaped_split = finalize_tail(shaped_split, SAMPLE_RATE)
                    tail_split = last_phoneme_survives(shaped_split, SAMPLE_RATE)
                    if kind == "radio" or profile.aegis_fx:
                        shaped_split = apply_squelch(shaped_split, SAMPLE_RATE, seed, digital=profile.aegis_fx)
                    norm_split = normalize_loudness(shaped_split, SAMPLE_RATE)
                    asr_split = transcribe(norm_split, SAMPLE_RATE)
                    wer_split = word_error_rate(spoken, asr_split)
                    bad_split = bool(
                        needs_aegis
                        and (AEGIS_BAD_ASR.search(asr_split) or not AEGIS_ACCEPTED_ASR.search(asr_split))
                    )
                    # Require a clear WER win before replacing a whole-line take.
                    if wer_split + (0.45 if bad_split else 0.0) + 0.04 < wer + (0.45 if bad_aegis else 0.0):
                        raw, norm, asr, wer, bad_aegis, tail_ok = (
                            raw_split,
                            norm_split,
                            asr_split,
                            wer_split,
                            bad_split,
                            tail_split,
                        )
                        take = acoustic_profile(raw.astype(np.float32), SAMPLE_RATE)
                        take_f0 = take["f0MedianHz"]
                        wick_high = char == "wick" and take_f0 > WICK_MAX_F0_HZ
                        print(f"  [split] {cid} seed={seed} wer={wer:.2f}")
            # Prefer intelligible, complete, naturally varied takes. Always score every seed.
            monotone = 0.18 if take["f0StdHz"] < 8.0 and char != "aegis" else 0.0
            penalty = (
                wer
                + (0.45 if bad_aegis else 0.0)
                + (0.35 if wick_high else 0.0)
                + (0.40 if not tail_ok else 0.0)
                + monotone
            )
            print(
                f"  [take] {cid} seed={seed} wer={wer:.2f} f0={take_f0:.1f} "
                f"std={take['f0StdHz']:.1f} tail={tail_ok} score={penalty:.2f}"
            )
            if penalty < best_score:
                best_score, best_audio, best_asr, best_seed, best_has_aegis_bad = penalty, norm, asr, seed, bad_aegis

        if best_audio is None:
            raise RuntimeError(f"Failed to synthesize valid audio for {cid}")

        stats = encode_mp3_checked(best_audio, SAMPLE_RATE, dest)
        dec, dec_sr = sf.read(str(dest), dtype="float32")
        if dec.ndim > 1:
            dec = dec.mean(axis=1)
        ac = acoustic_profile(dec, int(dec_sr))
        char_mfccs[char].append(ac["mfcc"])
        if ac["f0MedianHz"] > 0:
            char_f0s[char].append(ac["f0MedianHz"])
            char_f0_stds[char].append(ac["f0StdHz"])
        char_cents[char].append(ac["centroidHz"])

        if cid in MONTAGE_IDS:
            montage_audio[cid] = dec

        clips[cid] = {
            "file": item["file"],
            "character": char,
            "speakerId": profile.speaker_id,
            "kind": kind,
            "radioBaked": True,
            "duration": stats["duration"],
            "bytes": stats["bytes"],
            "lufs": stats["lufs"],
            "peakDbfs": stats["peakDbfs"],
            "truePeakDbfs": stats["truePeakDbfs"],
            "rmsDbfs": stats["rmsDbfs"],
            "text": item["text"],
        }
        wer_clean = round(word_error_rate(spoken, best_asr), 3)
        qa_rows.append(
            {
                "id": cid,
                "character": char,
                "speakerId": profile.speaker_id,
                "kind": kind,
                "seed": best_seed,
                "wer": wer_clean,
                "aegisBadPronunciation": best_has_aegis_bad,
                "f0MedianHz": ac["f0MedianHz"],
                "f0StdHz": ac["f0StdHz"],
                "centroidHz": ac["centroidHz"],
                "asr": best_asr,
                "spoken": spoken,
                **stats,
            }
        )
        flag = " BAD_AEGIS" if best_has_aegis_bad else ""
        print(
            f"[{idx:02d}/{len(lines)}] {cid:26s} | {profile.speaker_id:16s} | {kind:8s} | "
            f"{stats['duration']:5.2f}s | {stats['lufs']:6.1f} LUFS | TP {stats['truePeakDbfs']:5.1f} | "
            f"F0 {ac['f0MedianHz']:5.1f}Hz | WER {wer_clean:.2f}{flag}"
        )

    # When --only is used, keep unrendered clips from the previous manifest so the
    # committed pack stays complete after a partial retake.
    if only_set:
        for cid, meta in existing_clips.items():
            clips.setdefault(cid, meta)

    # Compute speaker summary & pairwise MFCC[1:13] timbre cosine similarity
    speaker_metrics: dict[str, Any] = {}
    mean_mfcc: dict[str, np.ndarray] = {}
    for cid in VOICE_CAST:
        if char_mfccs[cid]:
            mean_mfcc[cid] = np.mean(np.stack(char_mfccs[cid], axis=0), axis=0)
        speaker_metrics[cid] = {
            "speakerId": VOICE_CAST[cid].speaker_id,
            "name": VOICE_CAST[cid].name,
            "f0MedianHz": round(float(np.median(char_f0s[cid])), 1) if char_f0s[cid] else 0.0,
            "f0StdHz": round(float(np.mean(char_f0_stds[cid])), 1) if char_f0_stds[cid] else 0.0,
            "centroidHz": round(float(np.mean(char_cents[cid])), 0) if char_cents[cid] else 0.0,
        }

    sim_matrix: dict[str, dict[str, float]] = {}
    order = list(VOICE_CAST.keys())
    for a in order:
        if a not in mean_mfcc:
            continue
        sim_matrix[a] = {}
        for b in order:
            if b not in mean_mfcc:
                continue
            va, vb = mean_mfcc[a], mean_mfcc[b]
            sim_matrix[a][b] = round(float(np.dot(va, vb) / (np.linalg.norm(va) * np.linalg.norm(vb) + 1e-12)), 3)

    total_bytes = sum(c["bytes"] for c in clips.values())
    total_dur = round(sum(c["duration"] for c in clips.values()), 2)
    manifest = {
        "version": 1,
        "model": DEFAULT_MODEL_NAME,
        "license": DEFAULT_LICENSE,
        "baseModelLicenseNote": BASE_MODEL_LICENSE_NOTE,
        "instructSupported": True,
        "expressiveTagsSupported": False,
        "fallbackModel": ORPHEUS_FALLBACK_MODEL,
        "radioBaked": True,
        "format": "mp3",
        "sampleRate": SAMPLE_RATE,
        "targetLufs": TARGET_LUFS,
        "truePeakLimitDbfs": TRUE_PEAK_LIMIT_DBFS,
        "totalClips": len(clips),
        "totalBytes": total_bytes,
        "totalDuration": total_dur,
        "speakers": {
            cid: {
                "speakerId": p.speaker_id,
                "name": p.name,
                "role": p.role,
                "style": p.style,
            }
            for cid, p in VOICE_CAST.items()
        },
        "clips": clips,
    }
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n")

    if not args.no_montage:
        gap = np.zeros(int(0.55 * SAMPLE_RATE), dtype=np.float32)
        label_gap = np.zeros(int(0.22 * SAMPLE_RATE), dtype=np.float32)
        parts: list[np.ndarray] = []
        included: list[str] = []
        label_profile = VOICE_CAST["okafor"]
        for mid in MONTAGE_IDS:
            seg = montage_audio.get(mid)
            if seg is None:
                dest = OUT_DIR / next(item["file"] for item in lines if item["id"] == mid)
                if dest.is_file():
                    seg, _ = sf.read(str(dest), dtype="float32")
                    if getattr(seg, "ndim", 1) > 1:
                        seg = seg.mean(axis=1)
            if seg is None:
                continue
            label = MONTAGE_LABELS.get(mid, mid)
            spoken_label, label_sr = synth_once(
                label_profile,
                label,
                91,
                instruct=label_profile.instruct + " Speak the speaker label clearly, then stop.",
            )
            if label_sr != SAMPLE_RATE and spoken_label.size:
                spoken_label = librosa.resample(spoken_label, orig_sr=label_sr, target_sr=SAMPLE_RATE)
            spoken_label = finalize_tail(spoken_label, SAMPLE_RATE)
            spoken_label = normalize_loudness(spoken_label, SAMPLE_RATE)
            parts.append(spoken_label.astype(np.float32))
            parts.append(label_gap)
            # Keep the complete line. Never hard-cap mid-phoneme.
            parts.append(np.asarray(seg, dtype=np.float32))
            parts.append(gap)
            included.append(mid)
        if parts:
            montage = np.concatenate(parts)
            montage_path = QA_DIR / "montage.mp3"
            sf.write(
                str(montage_path),
                montage,
                SAMPLE_RATE,
                format="MP3",
                subtype="MPEG_LAYER_III",
                compression_level=MP3_COMPRESSION_LEVEL,
            )
            print(f"[voices] QA montage saved -> {montage_path} ({len(montage)/SAMPLE_RATE:.1f}s, {len(included)} clips: {included})")

    bad_aegis_clips = [r["id"] for r in qa_rows if r.get("aegisBadPronunciation")]
    mean_wer = round(float(np.mean([r["wer"] for r in qa_rows])), 3) if qa_rows else 0.0
    report = {
        "manifest": {k: v for k, v in manifest.items() if k != "clips"},
        "speakerMetrics": speaker_metrics,
        "mfccTimbreCosineSimilarity": sim_matrix,
        "summary": {
            "meanWer": mean_wer,
            "badAegisClips": bad_aegis_clips,
            "montageClips": MONTAGE_IDS,
        },
        "qa": qa_rows,
    }
    qa_report_path.write_text(json.dumps(report, indent=2) + "\n")
    print("[voices] Speaker summary:")
    for cid, sm in speaker_metrics.items():
        print(f"  {cid:8s} ({sm['speakerId']:16s}): F0={sm['f0MedianHz']:5.1f}Hz (std {sm['f0StdHz']:4.1f}Hz) cent={sm['centroidHz']:4.0f}Hz")
    print(f"[voices] Mean WER={mean_wer:.3f} | badAegisClips={bad_aegis_clips}")
    print(f"[voices] DONE: {len(clips)} clips | {total_dur:.1f}s total | {total_bytes / (1024 * 1024):.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
