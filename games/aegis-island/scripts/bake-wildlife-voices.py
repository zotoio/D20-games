#!/usr/bin/env python3
"""Cut CC0 BigSoundBank recordings into short wildlife calls.

Each source page is checked for the CC0 deed before the wav is used.
Output: public/assets/wildlife/voice/<voice>-<event>-<n>.ogg
"""
from __future__ import annotations

import json
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WAV = Path("/var/tmp/aegis-w/wav")
OUT = ROOT / "public" / "assets" / "wildlife" / "voice"
QA = ROOT / "docs" / "qa" / "wildlife"

# id, page slug, role
SOURCES = {
    1549: ("donkey-braying-1", "grunt"),
    2382: ("cow-moos-2", "grunt"),
    845: ("moo", "grunt"),
    288: ("barking-dogs", "growl"),
    1060: ("small-dogs-bark-growl", "growl"),
    1544: ("dogs-barking-and-crying-1", "growl"),
    1545: ("dogs-barking-and-crying-2", "growl"),
    279: ("bleating-goat-1", "bleat"),
    2343: ("sheep-1", "bleat"),
    2344: ("sheep-2", "bleat"),
    459: ("mouse-squeaks", "squeak"),
    458: ("cries-of-bats", "squeak"),
    1667: ("robin-1", "chirp"),
    1668: ("robin-2", "chirp"),
    2764: ("crow-1", "screech"),
    1762: ("screaming-piha", "screech"),
    819: ("one-frog", "croak"),
    1053: ("song-of-the-common-midwife-toad-1", "croak"),
    1885: ("growling-cat-1", "hiss"),
    1400: ("barn-owl", "hiss"),
    1020: ("field-cricket", "click"),
    2396: ("cicada-1-short", "buzz"),
    1000: ("bumblebee-1", "buzz"),
    797: ("bumblebee-against-a-window", "hum"),
}

# voice -> idle source ids, pain source ids
BANK = {
    "grunt": ([1549, 1549, 2382], [1544, 1545, 1549]),
    "growl": ([288, 1060, 1544], [1544, 1545, 288]),
    "bleat": ([279, 2343, 2344], [1544, 1545, 279]),
    "squeak": ([459, 458, 1544], [1544, 458, 1545]),
    "chirp": ([1667, 1668, 1762], [1762, 1544, 1668]),
    "screech": ([2764, 1762, 2764], [1762, 1544, 2764]),
    "croak": ([819, 1053, 819], [819, 1544, 1053]),
    "hiss": ([1885, 1400, 1885], [1400, 1885, 1544]),
    "click": ([1020, 2396, 1020], [1020, 1544, 2396]),
    "buzz": ([2396, 1000, 2396], [1000, 1544, 2396]),
    "hum": ([797, 1000, 797], [797, 1544, 1000]),
}

EVENTS = {
    "idle": (0.95, 1.0, False),
    "alert": (0.42, 1.08, False),
    "flee": (0.48, 1.14, False),
    "threat": (0.7, 0.92, False),
    "attack": (0.55, 0.88, False),
    "painLight": (0.42, 1.12, True),
    "painHeavy": (0.7, 1.16, True),
    "distress": (0.95, 1.08, True),
    "death": (1.15, 0.9, True),
    "herd": (0.6, 1.02, False),
}


def fetch_licence(sid: int, slug: str) -> str:
    url = f"https://bigsoundbank.com/{slug}-s{sid:04d}.html"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=40) as res:
        html = res.read().decode("utf-8", "replace")
    if "CC0 (public domain)" not in html:
        raise RuntimeError(f"{url} is not marked CC0")
    return url


def decode_mono(src: Path, rate: int = 8000):
    raw = subprocess.check_output(
        ["ffmpeg", "-i", str(src), "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"],
        stderr=subprocess.DEVNULL,
    )
    import array
    samples = array.array("f")
    samples.frombytes(raw)
    return samples


def loudest_start(src: Path, seconds: float) -> float:
    """Start of a window that opens on a call, not a flat drone or a silent gap."""
    samples = decode_mono(src)
    win = max(1, int(seconds * 8000))
    if len(samples) <= win:
        return 0.0
    step = max(1, win // 6)
    hop = max(1, win // 8)
    best_i = 0
    best = -1.0
    for i in range(0, len(samples) - win, step):
        energy = 0.0
        peak = 0.0
        onset = 0.0
        prev = 0.0
        for j in range(i, i + win, hop):
            chunk = samples[j : j + hop : 4]
            local = 0.0
            for s in chunk:
                local += s * s
                peak = max(peak, abs(s))
            energy += local
            onset += max(0.0, local - prev)
            prev = local
        # A real call rises and falls. A steady tone has energy but almost no onset.
        score = (energy * 0.25 + onset * 2.4) * (0.3 + peak)
        if score > best:
            best = score
            best_i = i
    return best_i / 8000


def bake(src: Path, dest: Path, seconds: float, pitch: float, pain: bool, offset: float = 0.0) -> None:
    rate = 48000
    tempo = 1.0 / pitch
    start = loudest_start(src, seconds)
    # Keep the cut inside the recording. A late variant offset must not run off the end.
    duration = len(decode_mono(src)) / 8000
    if duration > seconds:
        start = min(start + offset, max(0.0, duration - seconds - 0.02))
    else:
        start = 0.0
        seconds = max(0.2, duration - 0.02)
    filters = [
        f"atrim=start={start:.3f}:duration={seconds:.2f}",
        "asetpts=PTS-STARTPTS",
        f"asetrate={rate}*{pitch:.4f}",
        f"aresample={rate}",
        f"atempo={tempo:.4f}",
        "highpass=f=90",
        "lowpass=f=8500",
        "afade=t=in:st=0:d=0.008",
        f"afade=t=out:st={max(0.05, seconds - 0.05):.2f}:d=0.05",
        "alimiter=limit=0.89",
    ]
    if pain:
        filters.insert(0, "acompressor=threshold=-18dB:ratio=2.4:attack=3:release=60")
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.check_call(
        ["ffmpeg", "-y", "-i", str(src), "-ac", "1", "-ar", str(rate), "-af", ",".join(filters), "-c:a", "libvorbis", "-q:a", "5", str(dest)],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    # Peak-normalise every cut so pain and death yelps sit with the idle calls.
    probe = subprocess.check_output(
        ["ffmpeg", "-hide_banner", "-i", str(dest), "-af", "volumedetect", "-f", "null", "-"],
        stderr=subprocess.STDOUT,
        text=True,
    )
    peak = -60.0
    for line in probe.splitlines():
        if "max_volume:" in line:
            peak = float(line.split("max_volume:")[1].split("dB")[0])
    if peak < -1.6:
        gain = min(16.0, -1.4 - peak)
        boosted = dest.with_suffix(".boost.ogg")
        subprocess.check_call(
            ["ffmpeg", "-y", "-i", str(dest), "-af", f"volume={gain:.2f}dB,alimiter=limit=0.89", "-c:a", "libvorbis", "-q:a", "5", str(boosted)],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        boosted.replace(dest)


def main() -> None:
    WAV.mkdir(parents=True, exist_ok=True)
    licences = []
    for sid, (slug, role) in SOURCES.items():
        page = fetch_licence(sid, slug)
        wav = WAV / f"{sid}.wav"
        if not wav.exists() or wav.read_bytes()[:4] != b"RIFF":
            raise RuntimeError(f"missing wav {sid}")
        licences.append({"id": sid, "page": page, "file": f"UPLOAD/bwf-en/{sid}.wav", "licence": "CC0-1.0", "role": role, "author": "BigSoundBank / LaSonotheque"})
        print("LICENCE", sid, page, flush=True)
    manifest = {"licence": "CC0-1.0", "sources": licences, "clips": []}
    for voice, (idle_ids, pain_ids) in BANK.items():
        for event, (seconds, pitch, pain) in EVENTS.items():
            ids = pain_ids if pain else idle_ids
            for n in range(3):
                sid = ids[n % len(ids)]
                # Nudge pitch and the cut point so repeats are not identical.
                variant_pitch = pitch * (0.94 + 0.05 * n)
                name = f"{voice}-{event}-{n}.ogg"
                bake(WAV / f"{sid}.wav", OUT / name, seconds, variant_pitch, pain, offset=n * 0.35)
                manifest["clips"].append({"file": name, "voice": voice, "event": event, "variant": n, "source": sid})
                print("CLIP", name, flush=True)
    (OUT / "manifest.json").write_text(json.dumps(manifest, indent=2))
    (QA / "voice-sources.json").write_text(json.dumps(licences, indent=2))
    print("DONE", len(manifest["clips"]), flush=True)


if __name__ == "__main__":
    main()
