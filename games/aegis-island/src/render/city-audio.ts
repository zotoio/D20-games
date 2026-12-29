import type { World } from "../world/types.ts";

/**
 * Self-contained spatialized WebAudio ambience for the Citadel District:
 * - Fire crackle & low combustion rumble (nearest fire)
 * - Market chatter walla (non-verbal multi-formant filtered pink noise — no TTS)
 * - Radio static/chatter hum (near radio repair shop & café)
 * - Generator buzz (60/120 Hz harmonic near workshop/relay)
 * - Distant dog bark bursts at dusk/night
 * - Wind whistling in the overhead wires
 *
 * Kept strictly in `src/render/city-audio.ts` so `src/audio/*` stays free of merge conflicts.
 */
export class CityAudio {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private fireGain: GainNode | null = null;
  private wallaGain: GainNode | null = null;
  private genGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private wireGain: GainNode | null = null;
  private crackleTimer = 0;
  private barkTimer = 6;
  private readonly world: World;
  private unlocked = false;
  private readonly onGesture = () => this.unlock();

  constructor(world: World) {
    this.world = world;
    if (typeof window !== "undefined") {
      window.addEventListener("pointerdown", this.onGesture, { once: true, passive: true });
      window.addEventListener("keydown", this.onGesture, { once: true, passive: true });
    }
  }

  private unlock(): void {
    if (this.unlocked || typeof window === "undefined") return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    this.unlocked = true;
    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;
      const master = ctx.createGain();
      master.gain.value = 0;
      master.connect(ctx.destination);
      this.master = master;

      const noiseBuf = this.makeNoise(ctx, 3);

      // 1) Fire low rumble bed
      const fireSrc = ctx.createBufferSource();
      fireSrc.buffer = noiseBuf;
      fireSrc.loop = true;
      const fireLp = ctx.createBiquadFilter();
      fireLp.type = "lowpass";
      fireLp.frequency.value = 260;
      const fireGain = ctx.createGain();
      fireGain.gain.value = 0;
      fireSrc.connect(fireLp).connect(fireGain).connect(master);
      fireSrc.start();
      this.fireGain = fireGain;

      // 2) Market chatter walla (dual formant-filtered non-verbal murmur)
      const wallaSrc = ctx.createBufferSource();
      wallaSrc.buffer = noiseBuf;
      wallaSrc.loop = true;
      const bp1 = ctx.createBiquadFilter();
      bp1.type = "bandpass";
      bp1.frequency.value = 480;
      bp1.Q.value = 2.6;
      const bp2 = ctx.createBiquadFilter();
      bp2.type = "bandpass";
      bp2.frequency.value = 1120;
      bp2.Q.value = 3.2;
      const wallaGain = ctx.createGain();
      wallaGain.gain.value = 0;
      wallaSrc.connect(bp1).connect(wallaGain);
      wallaSrc.connect(bp2).connect(wallaGain);
      wallaGain.connect(master);
      wallaSrc.start();
      this.wallaGain = wallaGain;

      // 3) Generator hum (60 Hz + 120 Hz subtle industrial buzz)
      const genOsc = ctx.createOscillator();
      genOsc.type = "sawtooth";
      genOsc.frequency.value = 60;
      const genLp = ctx.createBiquadFilter();
      genLp.type = "lowpass";
      genLp.frequency.value = 190;
      const genGain = ctx.createGain();
      genGain.gain.value = 0;
      genOsc.connect(genLp).connect(genGain).connect(master);
      genOsc.start();
      this.genGain = genGain;

      // 4) Radio static bed near Shortwave Repair
      const radioSrc = ctx.createBufferSource();
      radioSrc.buffer = noiseBuf;
      radioSrc.loop = true;
      const radioBp = ctx.createBiquadFilter();
      radioBp.type = "bandpass";
      radioBp.frequency.value = 1950;
      radioBp.Q.value = 4.5;
      const radioGain = ctx.createGain();
      radioGain.gain.value = 0;
      radioSrc.connect(radioBp).connect(radioGain).connect(master);
      radioSrc.start();
      this.radioGain = radioGain;

      // 5) Wind whistling in overhead cables
      const wireSrc = ctx.createBufferSource();
      wireSrc.buffer = noiseBuf;
      wireSrc.loop = true;
      const wireBp = ctx.createBiquadFilter();
      wireBp.type = "bandpass";
      wireBp.frequency.value = 780;
      wireBp.Q.value = 9.0;
      const wireGain = ctx.createGain();
      wireGain.gain.value = 0;
      wireSrc.connect(wireBp).connect(wireGain).connect(master);
      wireSrc.start();
      this.wireGain = wireGain;
    } catch {
      // Ignore WebAudio restrictions in headless environments.
    }
  }

  private makeNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.04 * white) / 1.04;
      data[i] = last * 2.5;
    }
    return buf;
  }

  private triggerCrackle(gain: number): void {
    if (!this.ctx || !this.master || gain < 0.01) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(1200 + Math.random() * 2200, t);
    osc.frequency.exponentialRampToValueAtTime(220, t + 0.025);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain * 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.035);
  }

  private triggerBark(): void {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(230, t + 0.12);
    const bp = this.ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 620;
    bp.Q.value = 2.4;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.045, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    osc.connect(bp).connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  update(dt: number, eye: { x: number; y: number; z: number }, wind: number, night: number, under: number, volume = 0.5): void {
    const cd = this.world.cityData;
    if (!cd || !this.ctx || !this.master) return;
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => undefined);

    const t = this.ctx.currentTime;
    const cityDist = Math.hypot(eye.x - this.world.city.x, eye.z - this.world.city.z);
    const muffle = Math.max(0.08, 1 - under * 0.9);
    const cityGain = Math.max(0, 1 - Math.max(0, cityDist - 120) / 140) * muffle * volume;
    this.master.gain.setTargetAtTime(cityGain * 0.45, t, 0.25);

    // Distance to nearest fire
    let minFire = 999;
    for (const f of cd.fires) minFire = Math.min(minFire, Math.hypot(f.x - eye.x, f.z - eye.z));
    const fVol = Math.max(0, 1 - minFire / 32);
    this.fireGain?.gain.setTargetAtTime(fVol * 0.34, t, 0.18);

    // Market walla centred around Market Square
    const mDist = Math.hypot(cd.marketCenter.x - eye.x, cd.marketCenter.z - eye.z);
    const wVol = Math.max(0, 1 - mDist / 56) * (0.65 + 0.35 * (1 - night));
    this.wallaGain?.gain.setTargetAtTime(wVol * (0.22 + 0.08 * Math.sin(t * 1.4)), t, 0.35);

    // Generator hum near workshop shops & relay
    let minGen = 999;
    for (const s of cd.shops) if (s.kind === "workshop") minGen = Math.min(minGen, Math.hypot(s.x - eye.x, s.z - eye.z));
    this.genGain?.gain.setTargetAtTime(Math.max(0, 1 - minGen / 36) * 0.11, t, 0.25);

    // Radio static near radio repair shops
    let minRad = 999;
    for (const s of cd.shops) if (s.kind === "radio") minRad = Math.min(minRad, Math.hypot(s.x - eye.x, s.z - eye.z));
    this.radioGain?.gain.setTargetAtTime(Math.max(0, 1 - minRad / 26) * 0.09, t, 0.25);

    // Wind in wires
    this.wireGain?.gain.setTargetAtTime(Math.min(1, wind * 0.7) * 0.06, t, 0.35);

    // Occasional crackle pops
    this.crackleTimer -= dt;
    if (this.crackleTimer <= 0 && fVol > 0.05) {
      this.crackleTimer = 0.07 + Math.random() * 0.22;
      this.triggerCrackle(fVol);
    }

    // Distant dog bark at dusk/night
    this.barkTimer -= dt;
    if (this.barkTimer <= 0 && cityGain > 0.15 && night > 0.25) {
      this.barkTimer = 11 + Math.random() * 14;
      this.triggerBark();
    }
  }

  dispose(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("pointerdown", this.onGesture);
      window.removeEventListener("keydown", this.onGesture);
    }
    this.ctx?.close().catch(() => undefined);
    this.ctx = null;
  }
}
