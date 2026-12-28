// Sample-accurate 48 kHz stereo sequenced soundtrack + synchronized SFX for the Beach Cows pitch trailer.
// Exact 120 BPM @ 30 FPS => 15 frames/beat, 60 frames/bar, 18 bars = 36.0 seconds (zero drift).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export const RATE = 48_000;
export const BPM = 120;
export const FPS = 20;
export const BARS = 18;
export const BEAT_SEC = 60 / BPM; // 0.5 s
export const BAR_SEC = BEAT_SEC * 4; // 2.0 s
export const DURATION_SEC = BARS * BAR_SEC; // 36.0 s
export const TOTAL_FRAMES = BARS * 4 * (FPS * BEAT_SEC); // 720 frames (exact 10 frames/beat, 40 frames/bar!)

const TAU = Math.PI * 2;
const midiHz = (m) => 440 * 2 ** ((m - 69) / 12);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// Sunny D Major / Lydian coastal chord voicings (MIDI notes).
const CHORDS = {
  Dmaj7: [50, 57, 61, 66, 69],
  Aadd9: [45, 52, 57, 61, 64, 71],
  Bm7: [47, 54, 57, 62, 66],
  Gmaj7: [43, 50, 55, 59, 62, 66],
  Em9: [40, 47, 55, 59, 62, 66],
  A13: [45, 55, 57, 61, 66, 69],
  Dmaj9: [50, 57, 61, 64, 66, 74],
};

// Bar-by-bar arrangement map synced directly to the 7 trailer shots.
const ARRANGEMENT = [
  // Shot 1 (Bars 0–2): Golden-hour farmyard dawn & title reveal
  { chord: CHORDS.Dmaj7, bass: 38, drums: 0, arp: 1, lead: 0, bright: 1200, pad: 0.72 },
  { chord: CHORDS.Gmaj7, bass: 43, drums: 0, arp: 1, lead: 0, bright: 1700, pad: 0.78 },
  // Shot 2 (Bars 2–4): Seagull raid & dash down the coastal trail (riser into drop!)
  { chord: CHORDS.Bm7, bass: 47, drums: 1, arp: 2, lead: 0, bright: 2300, pad: 0.76 },
  { chord: CHORDS.A13, bass: 45, drums: 2, arp: 2, lead: 1, bright: 3200, pad: 0.82, riser: true },
  // Shot 3 (Bars 4–8): Beach Photo-Gloss brushing DROP!
  { chord: CHORDS.Dmaj7, bass: 38, drums: 3, arp: 3, lead: 2, bright: 4200, pad: 0.85 },
  { chord: CHORDS.Aadd9, bass: 45, drums: 3, arp: 3, lead: 2, bright: 4500, pad: 0.85 },
  { chord: CHORDS.Bm7, bass: 47, drums: 3, arp: 3, lead: 2, bright: 4600, pad: 0.86 },
  { chord: CHORDS.Gmaj7, bass: 43, drums: 3, arp: 3, lead: 2, bright: 4800, pad: 0.88 },
  // Shot 4 (Bars 8–11): Gen 2 Calf Birth & Family Tree showcase (lush half-time shimmer)
  { chord: CHORDS.Dmaj9, bass: 38, drums: 1, arp: 2, lead: 3, bright: 3400, pad: 0.94 },
  { chord: CHORDS.Gmaj7, bass: 43, drums: 1, arp: 2, lead: 3, bright: 3600, pad: 0.94 },
  { chord: CHORDS.Aadd9, bass: 45, drums: 2, arp: 2, lead: 3, bright: 4000, pad: 0.9, riser: true },
  // Shot 5 (Bars 11–14): Rival Farmers, Seaweed & Shotgun Dodge Scramble!
  { chord: CHORDS.Em9, bass: 40, drums: 4, arp: 3, lead: 2, bright: 5200, pad: 0.82 },
  { chord: CHORDS.Gmaj7, bass: 43, drums: 4, arp: 3, lead: 2, bright: 5400, pad: 0.84 },
  { chord: CHORDS.A13, bass: 45, drums: 4, arp: 3, lead: 2, bright: 5600, pad: 0.86 },
  // Shot 6 (Bars 14–16): Painted Cattle Truck & Lantern-Lit Gate Escort
  { chord: CHORDS.Bm7, bass: 47, drums: 3, arp: 3, lead: 4, bright: 5000, pad: 0.92 },
  { chord: CHORDS.Aadd9, bass: 45, drums: 3, arp: 3, lead: 4, bright: 5400, pad: 0.95, riser: true },
  // Shot 7 (Bars 16–18): Golden Bell Finale & End Card
  { chord: CHORDS.Dmaj9, bass: 38, drums: 0, arp: 1, lead: 5, bright: 3200, pad: 1.0 },
  { chord: CHORDS.Dmaj9, bass: 38, drums: 0, arp: 0, lead: 0, bright: 1800, pad: 0.65 },
];

// Deterministic PRNG for snare/hat/surf textures.
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

class OnePoleLowpass {
  y = 0;
  run(x, cutoff) {
    const a = clamp((TAU * cutoff) / (TAU * cutoff + RATE), 0.001, 0.98);
    this.y += a * (x - this.y);
    return this.y;
  }
}

function addStereo(bufL, bufR, startSample, durSamples, fn, pan = 0) {
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  const end = Math.min(bufL.length, startSample + durSamples);
  for (let i = Math.max(0, startSample); i < end; i++) {
    const s = fn(i - startSample, durSamples);
    bufL[i] += s * gL;
    bufR[i] += s * gR;
  }
}

// Warm Rhodes / coastal electric-piano tone with subtle bell tine attack.
function playPadChord(bufL, bufR, startSec, durSec, notes, gain, brightHz) {
  const start = Math.floor(startSec * RATE);
  const dur = Math.floor(durSec * RATE);
  const lpL = new OnePoleLowpass();
  const lpR = new OnePoleLowpass();
  const freqs = notes.map(midiHz);
  const norm = gain / Math.sqrt(notes.length);
  const end = Math.min(bufL.length, start + dur);
  for (let i = Math.max(0, start); i < end; i++) {
    const k = i - start;
    const t = k / RATE;
    const env = Math.min(1, t / 0.14) * Math.min(1, (dur - k) / (RATE * 0.25)) * Math.exp(-t * 0.22);
    let sL = 0;
    let sR = 0;
    for (let n = 0; n < freqs.length; n++) {
      const f = freqs[n];
      const detune = (n % 2 === 0 ? 1 : -1) * 0.0022;
      const p1 = TAU * f * (1 + detune) * t;
      const p2 = TAU * f * (1 - detune) * t;
      const tine = Math.sin(TAU * f * 3 * t) * Math.exp(-t * 7.5) * 0.18;
      const wL = Math.sin(p1) * 0.68 + Math.sin(p1 * 2) * 0.2 + tine;
      const wR = Math.sin(p2) * 0.68 + Math.sin(p2 * 2) * 0.2 + tine;
      sL += wL;
      sR += wR;
    }
    bufL[i] += lpL.run(sL * norm * env, brightHz);
    bufR[i] += lpR.run(sR * norm * env, brightHz);
  }
}

// Bouncy round coastal bassline.
function playBassNote(bufL, bufR, startSec, durSec, midi, gain) {
  const f = midiHz(midi);
  const lp = new OnePoleLowpass();
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor(durSec * RATE),
    (k, len) => {
      const t = k / RATE;
      const env = Math.min(1, t / 0.008) * Math.exp(-t * 4.2) * Math.min(1, (len - k) / (RATE * 0.03));
      const raw = Math.sin(TAU * f * t) * 0.78 + Math.sin(TAU * f * 2 * t) * 0.28 + Math.sin(TAU * f * 3 * t) * 0.1;
      return lp.run(raw * env * gain, 460 + 620 * Math.exp(-t * 14));
    },
    0,
  );
}

// Sparkling coastal marimba / acoustic pluck (routed into stereo echo bus).
function playPluck(dryL, dryR, fxL, fxR, startSec, midi, gain, pan) {
  const f = midiHz(midi);
  const start = Math.floor(startSec * RATE);
  const dur = Math.floor(0.42 * RATE);
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  const end = Math.min(dryL.length, start + dur);
  for (let i = Math.max(0, start); i < end; i++) {
    const t = (i - start) / RATE;
    const env = Math.min(1, t / 0.003) * Math.exp(-t * 9.5);
    const overtone = Math.sin(TAU * f * 4 * t) * Math.exp(-t * 24) * 0.24;
    const s = (Math.sin(TAU * f * t) + Math.sin(TAU * f * 2 * t) * 0.22 + overtone) * env * gain;
    dryL[i] += s * gL;
    dryR[i] += s * gR;
    fxL[i] += s * gL * 0.55;
    fxR[i] += s * gR * 0.55;
  }
}

// Bright golden brass-bell melodic lead.
function playLeadNote(dryL, dryR, fxL, fxR, startSec, durSec, midi, gain, pan = 0.08) {
  const f = midiHz(midi);
  const start = Math.floor(startSec * RATE);
  const dur = Math.floor(durSec * RATE);
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  const end = Math.min(dryL.length, start + dur);
  for (let i = Math.max(0, start); i < end; i++) {
    const k = i - start;
    const t = k / RATE;
    const vib = 1 + Math.sin(TAU * 5.2 * t) * 0.003 * Math.min(1, t / 0.12);
    const env = Math.min(1, t / 0.015) * Math.exp(-t * 2.1) * Math.min(1, (dur - k) / (RATE * 0.06));
    const s =
      (Math.sin(TAU * f * vib * t) * 0.65 +
        Math.sin(TAU * f * 2 * vib * t) * 0.28 +
        Math.sin(TAU * f * 3 * vib * t) * 0.12 * Math.exp(-t * 6)) *
      env *
      gain;
    dryL[i] += s * gL;
    dryR[i] += s * gR;
    fxL[i] += s * gL * 0.48;
    fxR[i] += s * gR * 0.48;
  }
}

// Resonant brass Golden Bell chime (inharmonic bell partials).
function playGoldenBell(dryL, dryR, fxL, fxR, startSec, midi, gain) {
  const f = midiHz(midi);
  const start = Math.floor(startSec * RATE);
  const dur = Math.floor(3.6 * RATE);
  const partials = [
    [1.0, 1.0, 1.1],
    [2.0, 0.45, 1.8],
    [2.76, 0.28, 2.6],
    [4.07, 0.16, 4.2],
  ];
  const end = Math.min(dryL.length, start + dur);
  for (let i = Math.max(0, start); i < end; i++) {
    const t = (i - start) / RATE;
    const atk = Math.min(1, t / 0.004);
    let s = 0;
    for (const [ratio, amp, dec] of partials) {
      s += Math.sin(TAU * f * ratio * t) * amp * Math.exp(-t * dec);
    }
    const out = s * atk * gain;
    dryL[i] += out * 0.72;
    dryR[i] += out * 0.72;
    fxL[i] += out * 0.65;
    fxR[i] += out * 0.65;
  }
}

// Tight acoustic-electronic drum kit.
function playKick(bufL, bufR, startSec, gain) {
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor(0.24 * RATE),
    (k) => {
      const t = k / RATE;
      const freq = 48 + 115 * Math.exp(-t * 36);
      const env = Math.min(1, t / 0.002) * Math.exp(-t * 13.5);
      const click = Math.sin(TAU * 900 * t) * Math.exp(-t * 140) * 0.2;
      return (Math.sin(TAU * freq * t) + click) * env * gain;
    },
    0,
  );
}

function playSnare(bufL, bufR, startSec, gain, rng) {
  const lp = new OnePoleLowpass();
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor(0.18 * RATE),
    (k) => {
      const t = k / RATE;
      const body = Math.sin(TAU * (185 + 60 * Math.exp(-t * 40)) * t) * Math.exp(-t * 24) * 0.52;
      const noise = (rng() * 2 - 1) * Math.exp(-t * 18) * 0.72;
      return lp.run((body + noise) * gain, 4600);
    },
    0.05,
  );
}

function playHat(bufL, bufR, startSec, gain, open, rng) {
  let prev = 0;
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor((open ? 0.14 : 0.055) * RATE),
    (k) => {
      const t = k / RATE;
      const n = rng() * 2 - 1;
      const hp = n - prev * 0.88;
      prev = n;
      return hp * Math.exp(-t * (open ? 18 : 62)) * gain;
    },
    -0.18,
  );
}

// Left-field essential: punchy disco-surf COWBELL (dual square partials through resonant bandpass)!
function playCowbell(bufL, bufR, startSec, gain, pan = 0.24) {
  const lp = new OnePoleLowpass();
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor(0.2 * RATE),
    (k) => {
      const t = k / RATE;
      const sq1 = Math.sin(TAU * 560 * t) >= 0 ? 1 : -1;
      const sq2 = Math.sin(TAU * 845 * t) >= 0 ? 1 : -1;
      const env = Math.min(1, t / 0.002) * (0.45 * Math.exp(-t * 44) + 0.55 * Math.exp(-t * 14));
      return lp.run((sq1 * 0.55 + sq2 * 0.45) * env * gain, 2100);
    },
    pan,
  );
}

// Playful Scottish Highland chanter-reed / surf-brass grace-note riff!
function playHighlandHook(dryL, dryR, fxL, fxR, startSec, durSec, midi, gain, pan = -0.14) {
  const f = midiHz(midi);
  const fGrace = midiHz(midi + 2);
  const start = Math.floor(startSec * RATE);
  const dur = Math.floor(durSec * RATE);
  const lp = new OnePoleLowpass();
  const gL = Math.cos(((pan + 1) * Math.PI) / 4);
  const gR = Math.sin(((pan + 1) * Math.PI) / 4);
  const end = Math.min(dryL.length, start + dur);
  for (let i = Math.max(0, start); i < end; i++) {
    const k = i - start;
    const t = k / RATE;
    const freq = t < 0.032 ? fGrace : f * (1 + Math.sin(TAU * 6.2 * t) * 0.0035);
    const env = Math.min(1, t / 0.01) * Math.min(1, (dur - k) / (RATE * 0.05)) * Math.exp(-t * 1.4);
    const reed =
      Math.sin(TAU * freq * t) * 0.52 +
      Math.sin(TAU * freq * 2 * t) * 0.34 +
      Math.sin(TAU * freq * 3 * t) * 0.22 +
      Math.sin(TAU * freq * 5 * t) * 0.1;
    const s = lp.run(reed * env * gain, 2600);
    dryL[i] += s * gL;
    dryR[i] += s * gR;
    fxL[i] += s * gL * 0.4;
    fxR[i] += s * gR * 0.4;
  }
}

// Synchronized diegetic brush stroke (soft bristle swish + shimmering gloss sparkle arpeggio!).
function playBrushSfx(dryL, dryR, fxL, fxR, startSec, sparkleLift, rng) {
  const lp = new OnePoleLowpass();
  addStereo(
    dryL,
    dryR,
    Math.floor(startSec * RATE),
    Math.floor(0.32 * RATE),
    (k) => {
      const t = k / RATE;
      const env = Math.sin(Math.min(1, t / 0.3) * Math.PI) * 0.22;
      const swish = lp.run((rng() * 2 - 1) * env, 1400 + Math.sin(t * 12) * 700);
      return swish;
    },
    0.15,
  );
  const notes = [74, 78, 81, 86].map((n) => n + sparkleLift);
  for (let i = 0; i < notes.length; i++) {
    playPluck(dryL, dryR, fxL, fxR, startSec + 0.05 + i * 0.045, notes[i], 0.15, -0.25 + i * 0.16);
  }
}

// Synchronized cartoon shotgun telegraph ping + punchy non-graphic comic thump!
function playShotgunSfx(bufL, bufR, startSec, rng) {
  // Telegraph alert ping 0.45s before blast.
  addStereo(
    bufL,
    bufR,
    Math.floor(Math.max(0, startSec - 0.45) * RATE),
    Math.floor(0.18 * RATE),
    (k) => {
      const t = k / RATE;
      return Math.sin(TAU * 880 * t) * Math.exp(-t * 18) * 0.16;
    },
    -0.25,
  );
  // Stylized punchy boom.
  const lp = new OnePoleLowpass();
  addStereo(
    bufL,
    bufR,
    Math.floor(startSec * RATE),
    Math.floor(0.28 * RATE),
    (k) => {
      const t = k / RATE;
      const thump = Math.sin(TAU * (52 + 95 * Math.exp(-t * 28)) * t) * Math.exp(-t * 11) * 0.52;
      const puff = lp.run((rng() * 2 - 1) * Math.exp(-t * 16) * 0.42, 1100);
      return thump + puff;
    },
    -0.18,
  );
}

/** Synthesizes the complete 36s beat-locked stereo soundtrack + synchronized trailer SFX. */
export async function renderPitchMusic(outWavPath, events = {}) {
  const totalSamples = Math.ceil(DURATION_SEC * RATE);
  const dryL = new Float32Array(totalSamples);
  const dryR = new Float32Array(totalSamples);
  const fxL = new Float32Array(totalSamples);
  const fxR = new Float32Array(totalSamples);
  const rng = makeRng(20261228);

  // Subtle warm coastal ocean surf ambience across the full trailer.
  const surfLpL = new OnePoleLowpass();
  const surfLpR = new OnePoleLowpass();
  for (let i = 0; i < totalSamples; i++) {
    const t = i / RATE;
    const swell = 0.018 + 0.014 * Math.sin(TAU * 0.16 * t);
    const fadeOut = clamp((DURATION_SEC - t) / 1.4, 0, 1);
    dryL[i] += surfLpL.run((rng() * 2 - 1) * swell * fadeOut, 420 + 260 * Math.sin(TAU * 0.16 * t));
    dryR[i] += surfLpR.run((rng() * 2 - 1) * swell * fadeOut, 450 + 260 * Math.sin(TAU * 0.16 * t + 0.5));
  }

  // Opening gentle Golden Bell shimmer at t=0.1s.
  playGoldenBell(dryL, dryR, fxL, fxR, 0.12, 74, 0.22);

  // Melodic motifs in D Major for lead phrases.
  const LEAD_PHRASES = {
    1: [
      [0, 69, 0.35],
      [1, 71, 0.35],
      [2, 74, 0.6],
      [3, 76, 0.4],
    ],
    2: [
      [0, 78, 0.45],
      [0.75, 76, 0.32],
      [1.5, 74, 0.45],
      [2.5, 73, 0.35],
      [3.0, 74, 0.5],
    ],
    3: [
      [0, 81, 0.85],
      [1.5, 78, 0.65],
      [2.5, 76, 0.65],
      [3.5, 74, 0.45],
    ],
    4: [
      [0, 78, 0.42],
      [0.5, 81, 0.42],
      [1.0, 86, 0.72],
      [2.0, 85, 0.42],
      [2.5, 81, 0.42],
      [3.0, 83, 0.68],
    ],
    5: [[0, 86, 1.8]],
  };

  for (let bar = 0; bar < BARS; bar++) {
    const spec = ARRANGEMENT[bar];
    const barStart = bar * BAR_SEC;

    // 1. Warm Rhodes pad chord on beat 1.
    playPadChord(dryL, dryR, barStart, BAR_SEC * 1.04, spec.chord, 0.23 * spec.pad, spec.bright);

    // 2. Bouncy bassline.
    if (bar >= 2 && bar < 17) {
      const bassHits =
        spec.drums >= 4
          ? [0, 0.75, 1.5, 2.0, 2.75, 3.25]
          : spec.drums >= 3
            ? [0, 0.75, 1.5, 2.0, 3.0, 3.5]
            : [0, 2.0];
      for (let h = 0; h < bassHits.length; h++) {
        const oct = h % 3 === 2 ? 12 : 0;
        playBassNote(dryL, dryR, barStart + bassHits[h] * BEAT_SEC, 0.32, spec.bass + oct, 0.28);
      }
    } else if (bar === 16) {
      playBassNote(dryL, dryR, barStart, 1.8, 38, 0.32);
    }

    // 3. Sparkling marimba/guitar arpeggio.
    if (spec.arp > 0) {
      const stepDiv = spec.arp >= 3 ? 4 : spec.arp === 2 ? 2 : 1; // 16ths, 8ths, or quarters
      const totalSteps = 4 * stepDiv;
      for (let s = 0; s < totalSteps; s++) {
        const note = spec.chord[(s + bar) % spec.chord.length] + (s % 4 === 3 ? 12 : 0);
        const vel = s % 2 === 0 ? 0.14 : 0.095;
        const pan = ((s % 4) - 1.5) * 0.24;
        playPluck(dryL, dryR, fxL, fxR, barStart + (s / stepDiv) * BEAT_SEC, note, vel, pan);
      }
    }

    // 4. Uplifting brass-bell melodic lead + playful Highland chanter-reed counter-hook!
    if (spec.lead > 0 && LEAD_PHRASES[spec.lead]) {
      for (const [beatOff, midi, durBeats] of LEAD_PHRASES[spec.lead]) {
        if (spec.lead === 2 && bar % 2 === 1) {
          playHighlandHook(dryL, dryR, fxL, fxR, barStart + beatOff * BEAT_SEC, durBeats * BEAT_SEC, midi, 0.15);
        } else {
          playLeadNote(dryL, dryR, fxL, fxR, barStart + beatOff * BEAT_SEC, durBeats * BEAT_SEC, midi, 0.16);
        }
      }
    }

    // 5. Punchy drums, syncopated surf-disco cowbell & risers.
    if (spec.drums >= 1) {
      playKick(dryL, dryR, barStart, 0.42);
      if (spec.drums >= 3) {
        playKick(dryL, dryR, barStart + 2 * BEAT_SEC, 0.4);
        if (spec.drums >= 4) playKick(dryL, dryR, barStart + 2.75 * BEAT_SEC, 0.32);
        // Syncopated coastal cowbell groove on the drop & scramble!
        for (const cbBeat of spec.drums >= 4 ? [0.5, 1.5, 2.25, 3.5] : [0.5, 2.5, 3.5]) {
          playCowbell(dryL, dryR, barStart + cbBeat * BEAT_SEC, 0.13);
        }
      }
      if (spec.drums >= 2) {
        playSnare(dryL, dryR, barStart + 1 * BEAT_SEC, 0.28, rng);
        playSnare(dryL, dryR, barStart + 3 * BEAT_SEC, 0.3, rng);
      } else {
        playSnare(dryL, dryR, barStart + 2 * BEAT_SEC, 0.22, rng);
      }
      const hatDiv = spec.drums >= 4 ? 4 : 2;
      for (let h = 0; h < 4 * hatDiv; h++) {
        const isOpen = h === 4 * hatDiv - 1 && spec.drums >= 3;
        playHat(dryL, dryR, barStart + (h / hatDiv) * BEAT_SEC, isOpen ? 0.15 : h % 2 === 0 ? 0.11 : 0.06, isOpen, rng);
      }
    }

    // Escalating snare/shaker riser into section drops.
    if (spec.riser) {
      for (let r = 0; r < 8; r++) {
        playSnare(dryL, dryR, barStart + (2 + r * 0.25) * BEAT_SEC, 0.1 + r * 0.025, rng);
      }
    }
  }

  // Synchronized trailer SFX events (brush strokes, calf birth fanfare, rival shotgun dodge, Golden Bell finale!).
  const brushTimes = events.brushTimes ?? [8.5, 10.5, 12.5, 14.5];
  brushTimes.forEach((sec, idx) => playBrushSfx(dryL, dryR, fxL, fxR, sec, idx * 2, rng));

  const calfTime = events.calfTime ?? 16.5;
  for (const [i, n] of [74, 78, 81, 86, 90].entries()) {
    playPluck(dryL, dryR, fxL, fxR, calfTime + i * 0.09, n, 0.22, -0.3 + i * 0.15);
  }
  playGoldenBell(dryL, dryR, fxL, fxR, calfTime + 0.36, 86, 0.2);

  const shotgunTime = events.shotgunTime ?? 25.0;
  playShotgunSfx(dryL, dryR, shotgunTime, rng);

  // Triumphant Golden Bell finale toll right on Bar 16 (32.0s)!
  playGoldenBell(dryL, dryR, fxL, fxR, 32.0, 74, 0.42);
  playGoldenBell(dryL, dryR, fxL, fxR, 32.5, 81, 0.28);

  // Stereo dotted-8th ping-pong delay + warm multi-tap room reverb.
  const delaySamplesL = Math.floor(BEAT_SEC * 0.75 * RATE);
  const delaySamplesR = Math.floor(BEAT_SEC * 1.5 * RATE);
  const revTaps = [0.031, 0.053, 0.079, 0.113].map((s) => Math.floor(s * RATE));
  const outL = new Float32Array(totalSamples);
  const outR = new Float32Array(totalSamples);

  for (let i = 0; i < totalSamples; i++) {
    const dL = i >= delaySamplesL ? fxR[i - delaySamplesL] * 0.38 : 0;
    const dR = i >= delaySamplesR ? fxL[i - delaySamplesR] * 0.34 : 0;
    fxL[i] += dL * 0.45;
    fxR[i] += dR * 0.45;

    let rL = 0;
    let rR = 0;
    for (let t = 0; t < revTaps.length; t++) {
      const tap = revTaps[t];
      if (i >= tap) {
        const g = 0.11 / (t + 1);
        rL += fxL[i - tap] * g;
        rR += fxR[i - tap] * g;
      }
    }

    // Gentle fade-in (0.08s) and clean fade-out (1.2s at end).
    const sec = i / RATE;
    const env = clamp(sec / 0.08, 0, 1) * clamp((DURATION_SEC - sec) / 1.2, 0, 1);
    // Warm soft-knee mastering limiter.
    outL[i] = Math.tanh((dryL[i] + dL + rL) * 1.15) * 0.92 * env;
    outR[i] = Math.tanh((dryR[i] + dR + rR) * 1.15) * 0.92 * env;
  }

  await mkdir(path.dirname(outWavPath), { recursive: true });
  await writeWav16Stereo(outWavPath, outL, outR, RATE);
  return { duration: DURATION_SEC, bpm: BPM, sampleRate: RATE };
}

async function writeWav16Stereo(filePath, left, right, sampleRate) {
  const numSamples = left.length;
  const dataBytes = numSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20); // format = 1
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.round(clamp(left[i], -1, 1) * 32767);
    const r = Math.round(clamp(right[i], -1, 1) * 32767);
    buf.writeInt16LE(l, off);
    buf.writeInt16LE(r, off + 2);
    off += 4;
  }
  await writeFile(filePath, buf);
}

// Allow standalone CLI test: `node scripts/pitch-music.mjs`
if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(import.meta.dirname, "..");
  const out = path.join(root, "artifacts/tmp/pitch-music.wav");
  const info = await renderPitchMusic(out);
  console.log("Rendered pitch soundtrack:", out, info);
}
