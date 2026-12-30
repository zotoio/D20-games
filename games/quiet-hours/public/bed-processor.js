class QuietHoursBedProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
    this.rain = 0.08;
    this.warmth = 0.22;
    this.breeze = 0.18;
    this.port.onmessage = (ev) => {
      const d = ev.data || {};
      if (typeof d.rain === "number") this.rain = d.rain;
      if (typeof d.warmth === "number") this.warmth = d.warmth;
      if (typeof d.breeze === "number") this.breeze = d.breeze;
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0];
    if (!out?.[0]) return true;
    const left = out[0];
    const right = out[1] || out[0];
    const sr = sampleRate;
    for (let i = 0; i < left.length; i++) {
      this.phase += 1 / sr;
      const t = this.phase;
      const n = Math.sin(t * 12.9898) * 43758.5453;
      const noise = (n - Math.floor(n)) * 2 - 1;
      const wind = Math.sin(t * 0.37) * 0.5 + Math.sin(t * 0.11) * 0.5;
      const drone = Math.sin(t * Math.PI * 2 * 73.42) * 0.045 * (0.55 + this.warmth);
      const fifth = Math.sin(t * Math.PI * 2 * 110.0) * 0.028 * this.warmth;
      const air = noise * 0.018 * this.breeze * (0.6 + wind * 0.4);
      const rain = noise * 0.03 * this.rain;
      const sampleL = drone + fifth + air + rain;
      const sampleR = drone * 0.96 + fifth * 1.04 + air * 0.92 + rain * 1.05;
      left[i] = sampleL;
      right[i] = sampleR;
    }
    return true;
  }
}

registerProcessor("quiet-hours-bed", QuietHoursBedProcessor);
