/**
 * Deterministic procedural WebAudio buffer generators:
 * - Warm coastal stone hall stereo impulse response
 * - Long foggy sea-cave stereo impulse response
 * - Seamless stereo pink/brown coastal breeze noise
 * - Tactile mechanical click transient burst
 * - Time-reversed pocket-watch chime buffer for Borrowed Hours rewinds
 */

import { bloodKernels } from "@demos/blood-wasm";

function nextRand(state: { seed: number }): number {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
  return (state.seed / 4294967296) * 2 - 1;
}

/** Warm coastal stone hall impulse response (~2.1s, early mortar reflections + warm diffused bloom). */
export function buildStoneHallImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 2.1;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  const prng = { seed: 20261228 };
  const earlyTaps = [0.017, 0.031, 0.049, 0.073, 0.112];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const white = nextRand(prng);
      const t = i / len;
      const decay = Math.pow(1 - t, 2.45);
      // Warm low-mid coastal stone absorption
      lp = lp * 0.74 + white * 0.26;
      data[i] = lp * decay * 0.58;
    }
    // Distinct stereo early stone reflections
    for (let k = 0; k < earlyTaps.length; k++) {
      const offset = Math.floor((earlyTaps[k]! + ch * 0.0045) * ctx.sampleRate);
      if (offset < len) {
        data[offset] = (data[offset] ?? 0) + (0.28 / (k + 1)) * (k % 2 === 0 ? 1 : -1);
      }
    }
  }
  return impulse;
}

/** Long foggy sea-cave impulse response (~4.3s, cavernous early water-wall slaps + lush dark diffuse tail). */
export function buildSeaCaveImpulse(ctx: AudioContext): AudioBuffer {
  const seconds = 4.3;
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
  const prng = { seed: 19840230 };
  const caveTaps = [0.042, 0.095, 0.168, 0.265, 0.39];

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    for (let i = 0; i < len; i++) {
      const white = nextRand(prng);
      const t = i / len;
      // Slow bloom-in over first 45ms so the cave tail washes in like sea-fog
      const swellIn = Math.min(1, i / Math.max(1, ctx.sampleRate * 0.045));
      const decay = Math.pow(1 - t, 2.05) * swellIn;
      lp = lp * 0.84 + white * 0.16;
      lp2 = lp2 * 0.78 + lp * 0.22;
      data[i] = lp2 * decay * 0.72;
    }
    for (let k = 0; k < caveTaps.length; k++) {
      const offset = Math.floor((caveTaps[k]! + ch * 0.013) * ctx.sampleRate);
      if (offset < len) {
        data[offset] = (data[offset] ?? 0) + (0.24 / (k + 1.2)) * (ch === 0 ? 1 : -0.85);
      }
    }
  }
  return impulse;
}

/** Seamless 4-second stereo decorrelated pink/brown coastal breeze buffer. */
export function buildPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 4));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const accelerated = bloodKernels()?.fillPink(ctx.sampleRate);
  if (accelerated && accelerated[0].length === len && accelerated[1].length === len) {
    buf.getChannelData(0).set(accelerated[0]);
    buf.getChannelData(1).set(accelerated[1]);
    return buf;
  }
  const prng = { seed: 13374182 };

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = nextRand(prng);
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.025) * 1.15;
    }
    // Crossfade last 256 samples into first 256 for click-free looping
    const fade = Math.min(256, Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      data[len - fade + i] = data[len - fade + i]! * (1 - w) + data[i]! * w;
    }
  }
  return buf;
}

/** Crisp 55ms filtered noise transient for brass switchboard plugs, rotary dials, ticks, and woodblocks. */
export function buildClickNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.055));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 774182 };
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = Math.pow(1 - t, 3.8);
    data[i] = nextRand(prng) * env;
  }
  return buf;
}

/** Soft 32ms wool-felt hammer transient for intimate upright felt-piano notes. */
export function buildFeltHammerBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.036));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 91827364 };
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const attack = Math.min(1, t / 0.14);
    const decay = Math.pow(1 - t, 2.8);
    lp = lp * 0.82 + nextRand(prng) * 0.18;
    data[i] = lp * attack * decay * 1.4;
  }
  return buf;
}

/** Warm damped wooden pencil-tap / key-body transient (~48ms) with subtle micro-bounce. */
export function buildWoodTapBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.048));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 55102938 };
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const primary = Math.exp(-t * 14.5) * Math.min(1, t / 0.05);
    const bounce = t > 0.24 ? Math.exp(-(t - 0.24) * 20) * 0.34 : 0;
    const body = Math.sin(2 * Math.PI * 365 * (i / ctx.sampleRate)) * primary * 0.55;
    lp = lp * 0.68 + nextRand(prng) * 0.32;
    data[i] = (body + lp * (primary + bounce) * 0.72) * 0.95;
  }
  return buf;
}

/** Vintage cotton-rag ledger page-turn / linen flutter buffer (~240ms) with organic fiber ripples. */
export function buildPaperRustleBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.24));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 31415926 };
  let lp = 0;
  let hpPrev = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const arch = Math.sin(Math.PI * Math.pow(t, 0.78));
    // Soft crinkle bursts mimicking cotton paper fibers flexing as a page turns
    const fiber =
      0.58 +
      0.24 * Math.sin(t * Math.PI * 9.5) +
      0.18 * Math.sin(t * Math.PI * 23 + 0.8);
    const white = nextRand(prng);
    lp = lp * 0.64 + white * 0.36;
    const hp = lp - hpPrev * 0.58;
    hpPrev = lp;
    data[i] = hp * arch * fiber * 1.45;
  }
  return buf;
}

/** Seamless looping stereo willow-charcoal-on-cotton-paper grain texture (~2.4s). */
export function buildCharcoalGrainBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 2.4));
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  const prng = { seed: 60418277 };

  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let grainHold = 0;
    let grainSteps = 0;
    for (let i = 0; i < len; i++) {
      const white = nextRand(prng);
      // Pink-warm foundation mixed with cold-pressed paper tooth micro-facets
      b0 = 0.985 * b0 + white * 0.085;
      b1 = 0.88 * b1 + white * 0.24;
      if (grainSteps <= 0) {
        grainSteps = 6 + Math.floor(((white + 1) * 0.5) * 14);
        grainHold = 0.55 + Math.abs(white) * 0.85;
      }
      grainSteps--;
      const t = i / len;
      const tooth = 0.72 + 0.28 * Math.sin(2 * Math.PI * (t * 17 + ch * 0.31));
      data[i] = (b0 * 0.85 + b1 * 0.52) * grainHold * tooth * 1.15;
    }
    const fade = Math.min(256, Math.floor(len / 8));
    for (let i = 0; i < fade; i++) {
      const w = i / fade;
      data[len - fade + i] = data[len - fade + i]! * (1 - w) + data[i]! * w;
    }
  }
  return buf;
}

/** Rounded sea-pebble / ceramic lantern tap transient (~42ms). */
export function buildPebbleTapBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.042));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 84201955 };
  const sr = ctx.sampleRate;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    const s = i / sr;
    const env = Math.exp(-t * 11.5) * Math.min(1, t / 0.04);
    const stone =
      Math.sin(2 * Math.PI * 1180 * s) * 0.52 +
      Math.sin(2 * Math.PI * 1940 * s) * 0.28 * Math.exp(-t * 18);
    data[i] = (stone + nextRand(prng) * 0.22 * Math.exp(-t * 24)) * env * 0.9;
  }
  return buf;
}

/** Organic stick-slip impulse train for wooden harbour pier & stair creaks (~420ms). */
export function buildWoodCreakBuffer(ctx: AudioContext): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * 0.42));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  const prng = { seed: 29481023 };
  let phase = 0;
  const sr = ctx.sampleRate;
  let lp = 0;
  for (let i = 0; i < len; i++) {
    const t = i / len;
    // Slow uneven stick-slip rate (like damp oak shifting against a rusted bolt)
    const rate = 44 + 28 * Math.sin(Math.PI * t) + 12 * Math.sin(Math.PI * t * 5.2);
    phase += rate / sr;
    if (phase >= 1) phase -= 1;
    const slip = phase < 0.14 ? Math.sin((phase / 0.14) * Math.PI) : 0;
    const grain = nextRand(prng) * 0.35 + 0.65;
    const env = Math.sin(Math.PI * Math.pow(t, 0.85));
    lp = lp * 0.72 + slip * grain * 0.28;
    data[i] = lp * env * 2.1;
  }
  return buf;
}

/**
 * Genuine time-reversed pocket-watch bell buffer:
 * Synthesizes a multi-partial metallic chime and stores it backwards so the sound
 * swells eerily into a sharp brass snap at the end of the buffer.
 */
export function buildReverseChimeBuffer(
  ctx: AudioContext,
  freqHz: number,
  durationSeconds: number,
  dissonance: number,
): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * Math.max(0.15, durationSeconds)));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  // Metallic bell ratios warp slightly out of tune as Nora's déjà vu deepens
  const warp = 1 + dissonance * 0.065;
  const partials = [
    { ratio: 1, amp: 0.52, decay: 3.1 },
    { ratio: 2.01 * warp, amp: 0.28, decay: 4.2 },
    { ratio: 2.97 / warp, amp: 0.16, decay: 5.5 },
    { ratio: 4.18 * warp, amp: 0.09, decay: 6.8 },
  ];
  const sr = ctx.sampleRate;
  for (let i = 0; i < len; i++) {
    const tForward = i / sr;
    const norm = i / len;
    // Smooth micro-fade at the reversed release edge to eliminate clicks
    const edgeFade = norm < 0.015 ? norm / 0.015 : 1;
    let sample = 0;
    for (const p of partials) {
      const env = Math.exp(-norm * p.decay);
      sample += Math.sin(2 * Math.PI * freqHz * p.ratio * tForward) * env * p.amp;
    }
    // Write time-reversed into buffer!
    data[len - 1 - i] = sample * edgeFade;
  }
  return buf;
}
