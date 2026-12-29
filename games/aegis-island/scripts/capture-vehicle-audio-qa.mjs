import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const gameDir = path.resolve(import.meta.dirname, "..");
const qaDir = path.join(gameDir, "docs/qa");
const tmpDir = "/tmp/aegis-audio-runtime-qa";
fs.mkdirSync(qaDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const SAMPLE_RATE = 48000;
const STEP_DT = 1 / 60;
const EXPECTED_ASSETS = 50;
const skiffOnly = process.argv.includes("--skiff-only") || process.env.SKIFF_ONLY === "1";

/**
 * Generates deterministic driving telemetry frames matching real game physics envelopes.
 * Every clip runs through the ACTUAL VehicleAudioBank + SampleVehicleVoice WebAudio graph
 * inside Chromium's OfflineAudioContext, with an OscillatorNode tripwire enabled.
 */
const ALL_CLIPS = [
  {
    id: "vehicle-rover-drive-qa",
    label: "Rover 25s drive (road, gravel, grass, sand, skid, impacts, cave reverb)",
    duration: 25,
    kind: "rover",
    logAt: [1.0, 4.0, 6.5, 11.0, 15.0, 18.5, 20.6, 23.8],
  },
  {
    id: "vehicle-rover-pull-qa",
    label: "Rover 10s WOT gear pull (gears 1-4, clutch, blow-off, lift-off overrun)",
    duration: 10,
    kind: "rover",
    logAt: [0.5, 2.2, 4.2, 6.2, 7.8, 9.1],
  },
  {
    id: "vehicle-skiff-drive-qa",
    label: "Skiff 25s drive (grass idle, water wake, boost, impact, cave reverb)",
    duration: 25,
    kind: "skiff",
    logAt: [1.2, 5.0, 9.0, 12.0, 14.5, 18.2, 22.8],
  },
  {
    id: "vehicle-skiff-boost-qa",
    label: "Skiff 10s water boost surge (sustained boost, broadband rush, wind)",
    duration: 10,
    kind: "skiff",
    logAt: [1.0, 3.5, 5.8, 8.6],
  },
  {
    id: "skiff-rev",
    label: "Skiff 20s sweep: idle, accel, cruise, boost, decel",
    duration: 20,
    kind: "skiff",
    logAt: [0.6, 3.5, 7.0, 10.5, 13.5, 16.5, 19.2],
  },
];
const CLIPS = skiffOnly ? ALL_CLIPS.filter((c) => c.kind === "skiff") : ALL_CLIPS;

function writeWav(filePath, left, right, sampleRate) {
  const numSamples = left.length;
  const numChannels = 2;
  const dataBytes = numSamples * numChannels * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(numChannels, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * numChannels * 2, 28);
  buf.writeUInt16LE(numChannels * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  let off = 44;
  for (let i = 0; i < numSamples; i++) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    buf.writeInt16LE(Math.round(l * 32767), off);
    buf.writeInt16LE(Math.round(r * 32767), off + 2);
    off += 4;
  }
  fs.writeFileSync(filePath, buf);
}

function measureClip(oggPath) {
  const eb = spawnSync("ffmpeg", ["-nostats", "-i", oggPath, "-af", "ebur128=peak=true:framelog=verbose", "-f", "null", "-"], { encoding: "utf8" });
  const lufsMatch = eb.stderr.match(/Summary:[\s\S]*?I:\s*([-+\d.]+)\s*LUFS[\s\S]*?LRA:\s*([-+\d.]+)\s*LU/);
  const tpMatch = eb.stderr.match(/True peak:[\s\S]*?Peak:\s*([-+\d.]+)\s*dBFS/);
  const lowRms = spawnSync("ffmpeg", ["-nostats", "-i", oggPath, "-af", "lowpass=f=6000,astats=metadata=0:reset=0", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/RMS level dB:\s*([-+\d.]+)/g)?.at(-1);
  const hiRms = spawnSync("ffmpeg", ["-nostats", "-i", oggPath, "-af", "highpass=f=8000,astats=metadata=0:reset=0", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/RMS level dB:\s*([-+\d.]+)/g)?.at(-1);
  const hiPeak = spawnSync("ffmpeg", ["-nostats", "-i", oggPath, "-af", "highpass=f=8000,astats=metadata=0:reset=0", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/Peak level dB:\s*([-+\d.]+)/g)?.at(-1);
  return {
    sizeBytes: fs.statSync(oggPath).size,
    lufs: lufsMatch ? Number(lufsMatch[1]) : null,
    lra: lufsMatch ? Number(lufsMatch[2]) : null,
    truePeakDb: tpMatch ? Number(tpMatch[1]) : null,
    below6kRmsDb: lowRms ? Number(lowRms.split(":")[1].trim()) : null,
    above8kRmsDb: hiRms ? Number(hiRms.split(":")[1].trim()) : null,
    above8kPeakDb: hiPeak ? Number(hiPeak.split(":")[1].trim()) : null,
  };
}

function encodeAndPlot(rawWav, outOgg, outSpec) {
  const enc = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i", rawWav,
      "-af", "loudnorm=I=-17.0:TP=-2.2:LRA=10,volume=-2.8dB,alimiter=limit=0.78:attack=1:release=45",
      "-c:a", "libopus",
      "-b:a", "80k",
      "-vbr", "on",
      "-ar", String(SAMPLE_RATE),
      outOgg,
    ],
    { encoding: "utf8" },
  );
  if (enc.status !== 0) throw new Error(`ffmpeg encode failed: ${enc.stderr}`);

  const plot = spawnSync(
    "ffmpeg",
    [
      "-y",
      "-i", outOgg,
      "-lavfi", "showspectrumpic=s=1024x360:mode=combined:color=intensity:scale=log:legend=1",
      outSpec,
    ],
    { encoding: "utf8" },
  );
  if (plot.status !== 0) throw new Error(`ffmpeg spectrogram failed: ${plot.stderr}`);
}

async function main() {
  const server = await createServer({
    root: gameDir,
    server: { host: "127.0.0.1", port: 0, strictPort: false },
    logLevel: "error",
  });
  await server.listen();
  const addr = server.httpServer.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const chromePath = process.env.CHROME_PATH || "/usr/bin/google-chrome";
  const browser = await chromium.launch({
    executablePath: fs.existsSync(chromePath) ? chromePath : undefined,
    args: ["--autoplay-policy=no-user-gesture-required", "--no-sandbox"],
  });

  const manifest = {
    capturedAt: new Date().toISOString(),
    gitHead: spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: gameDir, encoding: "utf8" }).stdout.trim(),
    captureMethod: "Chromium OfflineAudioContext (48 kHz stereo) driving live VehicleAudioBank + SampleVehicleVoice + master limiter/ceiling",
    oscillatorTripwire: "strict (fails immediately if createOscillator or new OscillatorNode is invoked)",
    totalOscillatorAttempts: 0,
    clips: [],
  };

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("console", (m) => {
      if (m.type() === "error") console.error("[browser error]", m.text());
    });
    page.on("pageerror", (e) => console.error("[pageerror]", String(e)));

    // Serve minimal /play/ HTML so `../audio/vehicles/` resolves identically to production without WebGL load.
    await page.route(`${baseUrl}/play/`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body></body></html>" }),
    );
    await page.goto(`${baseUrl}/play/`, { waitUntil: "domcontentloaded" });

    // Install strict OscillatorNode tripwire before importing audio modules.
    await page.evaluate(() => {
      window.__OSC_VIOLATIONS__ = [];
      const record = (kind) => {
        window.__OSC_VIOLATIONS__.push({ kind, stack: new Error(kind).stack || "" });
        throw new Error(`OscillatorNode forbidden for vehicle audio (${kind})`);
      };
      const origCreate = BaseAudioContext.prototype.createOscillator;
      if (origCreate) {
        BaseAudioContext.prototype.createOscillator = () => {
          record("createOscillator");
        };
      }
      const OrigOsc = window.OscillatorNode;
      window.OscillatorNode = class extends OrigOsc {
        constructor(...args) {
          record("new OscillatorNode");
          super(...args);
        }
      };
    });

    for (const clip of CLIPS) {
      console.log(`\nCapturing ${clip.id} (${clip.duration}s) from real VehicleAudioBank...`);
      const result = await page.evaluate(
        async ({ clipDef, sr, dt }) => {
          const { VehicleAudioBank, makeTruePeakCurve } = await import("/src/audio/vehicle-audio.ts");

          const frames = Math.ceil(clipDef.duration * sr);
          const ctx = new OfflineAudioContext(2, frames, sr);

          // Exact master chain from src/audio/audio.ts
          const comp = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 5, attack: 0.004, release: 0.18, knee: 10 });
          const limiter = new DynamicsCompressorNode(ctx, { threshold: -2.4, ratio: 20, attack: 0.001, release: 0.06, knee: 0 });
          const ceiling = new WaveShaperNode(ctx, { curve: makeTruePeakCurve(0.84), oversample: "4x" });
          const master = new GainNode(ctx, { gain: 0.85 });
          master.connect(comp).connect(limiter).connect(ceiling).connect(ctx.destination);

          const bus = new GainNode(ctx, { gain: 0.92 });
          bus.connect(master);

          const bank = new VehicleAudioBank(ctx, bus, {
            onShift: () => undefined,
            onBlowoff: (v, intensity) => {
              if (v.mine) bank.playBlowoff(intensity, 0);
            },
          });

          const loaded = await bank.whenLoaded();
          if (!loaded) throw new Error("VehicleAudioBank failed to decode real OGG/Opus assets");

          const fired = new Set();
          const once = (key, cond) => {
            if (!cond || fired.has(key)) return false;
            fired.add(key);
            return true;
          };

          const stepTelemetry = (id, t) => {
            if (id === "vehicle-rover-drive-qa") {
              let speed = 0;
              let throttle = 0;
              let brake = 0;
              const boost = false;
              let slip = 0;
              let surface = "road";
              let cave = false;
              if (t < 1.2) { speed = 0.2; throttle = 0.1; surface = "road"; }
              else if (t < 5.0) { const k = (t - 1.2) / 3.8; speed = k * 19; throttle = 0.88; surface = "road"; }
              else if (t < 9.0) { speed = 17 + Math.sin((t - 5) * 1.4) * 3; throttle = 0.72; slip = 0.22; surface = "rock"; }
              else if (t < 13.0) { speed = 18 + Math.sin((t - 9) * 1.1) * 3.5; throttle = 0.78; slip = 0.26; surface = "grass"; }
              else if (t < 17.0) { speed = 16 + Math.sin((t - 13) * 1.3) * 3; throttle = 0.85; slip = 0.34; surface = "sand"; }
              else if (t < 19.8) { const k = (t - 17) / 2.8; speed = 22 * (1 - k * 0.55); throttle = 0.05; brake = 0.85; slip = t > 17.2 && t < 19.2 ? 0.82 : 0.18; surface = "road"; }
              else if (t < 22.5) { speed = Math.max(2, 10 - (t - 19.8) * 3.2); throttle = 0; brake = 0.4; surface = "road"; }
              else { speed = Math.max(0.1, 2 - (t - 22.5) * 0.8); throttle = 0.08; surface = "road"; cave = true; }
              return {
                input: { id: "qa-rover", kind: "rover", speed, forwardSpeed: speed, throttle, brake, boost, slipRatio: slip, surface, airborne: false, mine: true, distance: 0, relativeSpeed: 0, pan: 0 },
                cave,
                crash: once("r-heavy", t >= 20.1) ? 0.88 : once("r-cave", t >= 23.2) ? 0.48 : 0,
                manualBlowoff: once("r-blow", t >= 17.1) ? 0.78 : 0,
              };
            }
            if (id === "vehicle-rover-pull-qa") {
              let speed = 0;
              let throttle = 0;
              let brake = 0;
              let boost = false;
              if (t < 0.8) { speed = 0.1; throttle = 0.05; }
              else if (t < 8.1) { const k = (t - 0.8) / 7.3; speed = 33 * (k ** 0.85); throttle = 1.0; boost = t > 5.8; }
              else { const k = (t - 8.1) / 1.9; speed = 33 * (1 - k * 0.55); throttle = 0; brake = 0.18; }
              return {
                input: { id: "qa-rover", kind: "rover", speed, forwardSpeed: speed, throttle, brake, boost, slipRatio: t < 1.8 ? 0.2 : 0.08, surface: "road", airborne: false, mine: true, distance: 0, relativeSpeed: 0, pan: 0 },
                cave: false,
                crash: 0,
                manualBlowoff: once("p-blow", t >= 8.15) ? 0.85 : 0,
              };
            }
            if (id === "vehicle-skiff-drive-qa") {
              let speed = 0;
              let throttle = 0;
              let boost = false;
              let surface = "grass";
              let cave = false;
              // Idle → on-load accel → coast/burble → boost → rock skim → cave cruise → soft stop.
              if (t < 2.2) { speed = 1.5; throttle = 0.12; surface = "grass"; }
              else if (t < 7.0) { const k = (t - 2.2) / 4.8; speed = 3 + k * 24; throttle = 0.9; surface = "water"; }
              else if (t < 10.2) { speed = 26; throttle = 0.04; surface = "water"; } // off-load burble, steady RPM
              else if (t < 13.5) { boost = t >= 10.4 && t <= 12.8; speed = boost ? 42 : 28; throttle = boost ? 1.0 : 0.82; surface = "water"; }
              else if (t < 16.5) { speed = 22 * (1 - (t - 13.5) / 5); throttle = 0.18; surface = "rock"; }
              else if (t < 20.5) { speed = 15; throttle = 0.55; surface = "water"; cave = true; }
              else { speed = Math.max(0.5, 15 - (t - 20.5) * 3.4); throttle = 0.08; surface = "water"; cave = false; }
              return {
                input: { id: "qa-skiff", kind: "skiff", speed, forwardSpeed: speed, throttle, brake: 0, boost, slipRatio: 0.14, surface, airborne: false, mine: true, distance: 0, relativeSpeed: 0, pan: 0 },
                cave,
                crash: once("s-med", t >= 14.1) ? 0.34 : 0,
                manualBlowoff: 0,
              };
            }
            if (id === "skiff-rev") {
              // 20 s sweep: idle, accel, cruise, boost, decel.
              let throttle = 0.08;
              let speed = 1.2;
              let boost = false;
              let surface = "grass";
              let rpmOverride = 0;
              if (t < 3.0) { throttle = 0.16; speed = 1.2; surface = "grass"; rpmOverride = 0; }
              else if (t < 8.0) { const k = (t - 3.0) / 5.0; throttle = 0.16 + k * 0.7; speed = 1.2 + k * 22; surface = "water"; rpmOverride = k * 0.62; }
              else if (t < 12.0) { throttle = 0.7; speed = 24; surface = "water"; rpmOverride = 0.58; }
              else if (t < 16.0) { throttle = 1.0; speed = 38; boost = true; surface = "water"; rpmOverride = 0.94; }
              else { const k = (t - 16.0) / 4.0; throttle = 1.0 - k * 0.84; speed = 38 - k * 36.8; boost = false; surface = k < 0.7 ? "water" : "grass"; rpmOverride = 0.94 * (1 - k); }
              return {
                input: { id: "qa-skiff", kind: "skiff", speed, forwardSpeed: speed, throttle, brake: 0, boost, slipRatio: 0.05, surface, airborne: false, mine: true, distance: 0, relativeSpeed: 0, pan: 0, rpmOverride },
                cave: false,
                crash: 0,
                manualBlowoff: 0,
              };
            }
            // vehicle-skiff-boost-qa
            let speed = 18;
            let throttle = 0.55;
            let boost = false;
            if (t < 2.0) { speed = 18; throttle = 0.55; boost = false; }
            else if (t < 7.2) { const k = Math.min(1, (t - 2.0) / 1.4); speed = 18 + k * 28; throttle = 1.0; boost = true; }
            else { const k = (t - 7.2) / 2.8; speed = 46 - k * 21; throttle = 0.12; boost = false; }
            return {
              input: { id: "qa-skiff", kind: "skiff", speed, forwardSpeed: speed, throttle, brake: 0, boost, slipRatio: 0.1, surface: "water", airborne: false, mine: true, distance: 0, relativeSpeed: 0, pan: 0 },
              cave: false,
              crash: 0,
              manualBlowoff: 0,
            };
          };

          const snapshots = [];
          const logTargets = [...clipDef.logAt];
          const rateRanges = {};
          const steps = Math.floor(clipDef.duration / dt);

          // Drive the real VehicleAudioBank synchronously across [0, duration] at exact 60 Hz
          // so every AudioParam.setTargetAtTime, ConvolverNode, BiquadFilterNode, StereoPannerNode,
          // DynamicsCompressorNode, and 4x WaveShaperNode executes natively in Chromium's WebAudio DSP.
          let simT = 0;
          const origTimeDesc = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, "currentTime");
          Object.defineProperty(ctx, "currentTime", { get: () => simT, configurable: true });
          try {
            for (let s = 0; s < steps; s++) {
              simT = s * dt;
              const st = stepTelemetry(clipDef.id, simT);
              bank.setCave(st.cave);
              bank.update(dt, [st.input]);
              const live = bank.debugSnapshot().activeBuffers;
              for (const [file, layer] of Object.entries(live)) {
                if (!file.startsWith("skiff_") || layer.gain <= 0.02) continue;
                const row = rateRanges[file] || { min: layer.rate, max: layer.rate, samples: 0 };
                row.min = Math.min(row.min, layer.rate);
                row.max = Math.max(row.max, layer.rate);
                row.samples += 1;
                rateRanges[file] = row;
              }
              if (st.crash > 0) bank.playCrash(st.crash, st.crash > 0.7 ? 0.2 : -0.15, 0.92);
              if (st.manualBlowoff > 0) bank.playBlowoff(st.manualBlowoff, 0);
              if (logTargets.length > 0 && simT >= logTargets[0]) {
                logTargets.shift();
                snapshots.push({ t: Number(simT.toFixed(2)), surface: st.input.surface, speed: Number(st.input.speed.toFixed(1)), boost: st.input.boost, snap: bank.debugSnapshot() });
              }
            }
          } finally {
            if (origTimeDesc) delete ctx.currentTime;
          }

          const rendered = await ctx.startRendering();
          const finalSnap = bank.debugSnapshot();
          bank.dispose();

          const left = rendered.getChannelData(0);
          const right = rendered.getChannelData(1);
          // Transfer base64 Float32 interleaved chunked to keep IPC compact and exact.
          const interleaved = new Float32Array(left.length * 2);
          for (let i = 0; i < left.length; i++) {
            interleaved[i * 2] = left[i];
            interleaved[i * 2 + 1] = right[i];
          }
          const bytes = new Uint8Array(interleaved.buffer);
          let peak = 0;
          for (let i = 0; i < interleaved.length; i++) {
            const a = Math.abs(interleaved[i]);
            if (a > peak) peak = a;
          }
          // Chunk into base64 strings (32 KB per chunk avoids call-stack limits).
          const chunks = [];
          const chunkSize = 32768;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            let bin = "";
            const end = Math.min(bytes.length, i + chunkSize);
            for (let j = i; j < end; j++) bin += String.fromCharCode(bytes[j]);
            chunks.push(btoa(bin));
          }

          return {
            loadedFilesCount: finalSnap.loadedFiles.length,
            loadedFiles: finalSnap.loadedFiles,
            oscillatorNodesCreated: finalSnap.oscillatorNodesCreated,
            oscViolations: window.__OSC_VIOLATIONS__.length,
            rawPeak: peak,
            snapshots,
            rateRanges,
            recentOneShots: finalSnap.recentOneShots,
            pcmChunks: chunks,
            numSamples: left.length,
          };
        },
        { clipDef: clip, sr: SAMPLE_RATE, dt: STEP_DT },
      );

      if (result.oscViolations > 0 || result.oscillatorNodesCreated > 0) {
        throw new Error(`FAIL: OscillatorNode detected in ${clip.id}! violations=${result.oscViolations}, bank=${result.oscillatorNodesCreated}`);
      }
      if (result.loadedFilesCount !== EXPECTED_ASSETS) {
        throw new Error(`FAIL: Expected ${EXPECTED_ASSETS} decoded assets, got ${result.loadedFilesCount}`);
      }

      const rawBuf = Buffer.concat(result.pcmChunks.map((c) => Buffer.from(c, "base64")));
      const interleaved = new Float32Array(rawBuf.buffer, rawBuf.byteOffset, result.numSamples * 2);
      const left = new Float32Array(result.numSamples);
      const right = new Float32Array(result.numSamples);
      for (let i = 0; i < result.numSamples; i++) {
        left[i] = interleaved[i * 2];
        right[i] = interleaved[i * 2 + 1];
      }

      const rawWav = path.join(tmpDir, `${clip.id}.wav`);
      const outOgg = path.join(qaDir, `${clip.id}.ogg`);
      const outSpec = path.join(qaDir, `${clip.id}-spec.png`);
      writeWav(rawWav, left, right, SAMPLE_RATE);
      encodeAndPlot(rawWav, outOgg, outSpec);
      if (clip.id === "skiff-rev") {
        const mp3 = path.join(qaDir, "skiff-rev.mp3");
        const enc = spawnSync("ffmpeg", ["-y", "-v", "error", "-i", rawWav, "-ac", "1", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "160k", mp3], { encoding: "utf8" });
        if (enc.status !== 0) throw new Error(`skiff-rev mp3 encode failed: ${enc.stderr}`);
      }
      const metrics = measureClip(outOgg);
      const rateReport = Object.entries(result.rateRanges || {}).map(([file, row]) => ({
        file,
        min: Number(row.min.toFixed(4)),
        max: Number(row.max.toFixed(4)),
        span: Number((row.max - row.min).toFixed(4)),
        samples: row.samples,
      }));
      if (rateReport.length) {
        console.log(`  rate ranges: ${rateReport.map((r) => `${r.file} ${r.min}-${r.max}`).join(", ")}`);
      }

      console.log(`  OK rawPeak=${result.rawPeak.toFixed(3)} | I=${metrics.lufs} LUFS | LRA=${metrics.lra} | TP=${metrics.truePeakDb} dBTP | <6k=${metrics.below6kRmsDb} dB | >8k=${metrics.above8kRmsDb} dB (peak ${metrics.above8kPeakDb} dB)`);
      for (const s of result.snapshots) {
        const names = Object.entries(s.snap.activeBuffers)
          .sort((a, b) => b[1].gain - a[1].gain)
          .slice(0, 6)
          .map(([k, v]) => `${k}(${v.gain}@${v.rate}x)`)
          .join(", ");
        console.log(`  t=${String(s.t).padStart(4)}s [${s.surface}, ${s.speed}m/s${s.boost ? ", BOOST" : ""}, reverb=${s.snap.reverbMode}] -> ${names}`);
      }
      if (result.recentOneShots.length > 0) {
        console.log(`  one-shots: ${result.recentOneShots.map((o) => `${o.file}@${o.at}s`).join(", ")}`);
      }

      manifest.clips.push({
        id: clip.id,
        label: clip.label,
        path: `games/aegis-island/docs/qa/${clip.id}.ogg`,
        spectrogramPath: `games/aegis-island/docs/qa/${clip.id}-spec.png`,
        durationSec: clip.duration,
        loadedAssets: result.loadedFilesCount,
        oscillatorViolations: result.oscViolations,
        rawPeak: Number(result.rawPeak.toFixed(4)),
        metrics,
        snapshots: result.snapshots.map((s) => ({
          t: s.t,
          surface: s.surface,
          speed: s.speed,
          boost: s.boost,
          reverbMode: s.snap.reverbMode,
          activeBuffers: s.snap.activeBuffers,
        })),
        oneShots: result.recentOneShots,
        rateRanges: rateReport,
      });
    }

    const manifestPath = path.join(qaDir, "vehicle-audio-qa-manifest.json");
    if (skiffOnly && fs.existsSync(manifestPath)) {
      // Preserve prior rover clip entries when re-capturing skiff only.
      const prior = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const kept = (prior.clips || []).filter((c) => !String(c.id).includes("skiff"));
      manifest.clips = [...kept, ...manifest.clips];
      manifest.skiffOnlyPass = true;
      manifest.priorCapturedAt = prior.capturedAt;
    }
    fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
    console.log(`\nWrote manifest: ${manifestPath}`);
    await context.close();
  } finally {
    await browser.close();
    await server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
