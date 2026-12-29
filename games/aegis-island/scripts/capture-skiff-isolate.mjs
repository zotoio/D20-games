#!/usr/bin/env node
/**
 * Diagnostic montage for the skiff runtime graph:
 *   (a) raw skiff_rpm_3_on.ogg
 *   (b) runtime engine bus with only band 3 held steady
 *   (c) full runtime drive mix at the same RPM
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createServer } from "vite";

const gameDir = path.resolve(import.meta.dirname, "..");
const qaDir = path.join(gameDir, "docs/qa");
const tmpDir = "/tmp/aegis-skiff-isolate";
fs.mkdirSync(qaDir, { recursive: true });
fs.mkdirSync(tmpDir, { recursive: true });

const SAMPLE_RATE = 48000;
const STEP_DT = 1 / 60;
const DURATION = 5;
const BAND3_RPM = 3100;
const IDLE_RPM = 1200;
const REDLINE_RPM = 9000;
const RPM_OVERRIDE = (BAND3_RPM - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM);

function writeWav(filePath, samples, sampleRate) {
  const dataBytes = samples.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function decodeMono(file, start = 0, dur = null) {
  const args = ["-v", "error"];
  if (start) args.push("-ss", String(start));
  if (dur != null) args.push("-t", String(dur));
  args.push("-i", file, "-ac", "1", "-ar", String(SAMPLE_RATE), "-f", "f32le", "-");
  const buf = spawnSync("ffmpeg", args, { maxBuffer: 32 * 1024 * 1024 });
  if (buf.status !== 0) throw new Error(buf.stderr.toString());
  return new Float32Array(buf.stdout.buffer, buf.stdout.byteOffset, Math.floor(buf.stdout.length / 4));
}

function peakCorr(a, b) {
  const n = Math.min(a.length, b.length);
  let best = 0;
  let bestLag = 0;
  const maxLag = Math.floor(0.04 * SAMPLE_RATE);
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    let dot = 0;
    let na = 0;
    let nb = 0;
    const a0 = lag < 0 ? -lag : 0;
    const b0 = lag > 0 ? lag : 0;
    const count = n - Math.abs(lag);
    for (let i = 0; i < count; i++) {
      const x = a[a0 + i];
      const y = b[b0 + i];
      dot += x * y;
      na += x * x;
      nb += y * y;
    }
    const corr = dot / (Math.sqrt(na) * Math.sqrt(nb) + 1e-12);
    if (corr > best) {
      best = corr;
      bestLag = lag;
    }
  }
  return { correlation: best, lagSamples: bestLag };
}

async function renderRuntime(page, mode) {
  return page.evaluate(
    async ({ mode, sr, dt, duration, rpmOverride }) => {
      const { VehicleAudioBank, makeTruePeakCurve } = await import("/src/audio/vehicle-audio.ts");
      const frames = Math.ceil(duration * sr);
      const ctx = new OfflineAudioContext(2, frames, sr);
      let dest = ctx.destination;
      if (mode === "full") {
        const comp = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 5, attack: 0.004, release: 0.18, knee: 10 });
        const limiter = new DynamicsCompressorNode(ctx, { threshold: -2.4, ratio: 20, attack: 0.001, release: 0.06, knee: 0 });
        const ceiling = new WaveShaperNode(ctx, { curve: makeTruePeakCurve(0.84), oversample: "4x" });
        const master = new GainNode(ctx, { gain: 0.85 });
        master.connect(comp).connect(limiter).connect(ceiling).connect(ctx.destination);
        const bus = new GainNode(ctx, { gain: 0.92 });
        bus.connect(master);
        dest = bus;
      }
      const bank = new VehicleAudioBank(ctx, dest, { onShift: () => undefined, onBlowoff: () => undefined });
      const loaded = await bank.whenLoaded();
      if (!loaded) throw new Error("VehicleAudioBank failed to decode assets");

      const steps = Math.floor(duration / dt);
      let simT = 0;
      Object.defineProperty(ctx, "currentTime", { get: () => simT, configurable: true });
      let snap = null;
      for (let s = 0; s < steps; s++) {
        simT = s * dt;
        bank.update(dt, [
          {
            id: "qa-skiff",
            kind: "skiff",
            speed: mode === "isolate" ? 0 : 18,
            forwardSpeed: mode === "isolate" ? 0 : 18,
            throttle: 0.9,
            brake: 0,
            boost: false,
            slipRatio: 0.1,
            surface: mode === "isolate" ? "grass" : "water",
            airborne: false,
            mine: true,
            distance: 0,
            relativeSpeed: 0,
            pan: 0,
            rpmOverride,
            skiffIsolateBand: mode === "isolate" ? 3 : undefined,
          },
        ]);
        if (simT >= 1.0 && !snap) snap = bank.debugSnapshot();
      }
      const rendered = await ctx.startRendering();
      const left = rendered.getChannelData(0);
      const right = rendered.getChannelData(1);
      const mono = new Float32Array(left.length);
      for (let i = 0; i < left.length; i++) mono[i] = 0.5 * (left[i] + right[i]);
      const bytes = new Uint8Array(mono.buffer);
      const chunks = [];
      for (let i = 0; i < bytes.length; i += 32768) {
        let bin = "";
        const end = Math.min(bytes.length, i + 32768);
        for (let j = i; j < end; j++) bin += String.fromCharCode(bytes[j]);
        chunks.push(btoa(bin));
      }
      bank.dispose();
      return { chunks, samples: mono.length, snap, osc: window.__OSC_VIOLATIONS__.length };
    },
    { mode, sr: SAMPLE_RATE, dt: STEP_DT, duration: DURATION, rpmOverride: RPM_OVERRIDE },
  );
}

function chunksToMono(result) {
  const raw = Buffer.concat(result.chunks.map((c) => Buffer.from(c, "base64")));
  return new Float32Array(raw.buffer, raw.byteOffset, result.samples);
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

  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    page.on("pageerror", (e) => console.error("[pageerror]", String(e)));
    await page.route(`${baseUrl}/play/`, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html><html><body></body></html>" }),
    );
    await page.goto(`${baseUrl}/play/`, { waitUntil: "domcontentloaded" });
    await page.evaluate(() => {
      window.__OSC_VIOLATIONS__ = [];
      const record = (kind) => {
        window.__OSC_VIOLATIONS__.push(kind);
        throw new Error(`OscillatorNode forbidden (${kind})`);
      };
      const origCreate = BaseAudioContext.prototype.createOscillator;
      if (origCreate) BaseAudioContext.prototype.createOscillator = () => record("createOscillator");
      const OrigOsc = window.OscillatorNode;
      window.OscillatorNode = class extends OrigOsc {
        constructor(...args) {
          record("new OscillatorNode");
          super(...args);
        }
      };
    });

    const isolate = await renderRuntime(page, "isolate");
    const full = await renderRuntime(page, "full");
    if (isolate.osc || full.osc) throw new Error("OscillatorNode tripwire fired");

    const raw = decodeMono(path.join(gameDir, "public/audio/vehicles/skiff_rpm_3_on.ogg"), 0.4, 4);
    const isoMono = chunksToMono(isolate).subarray(Math.floor(0.4 * SAMPLE_RATE), Math.floor(4.4 * SAMPLE_RATE));
    const fullMono = chunksToMono(full).subarray(Math.floor(0.4 * SAMPLE_RATE), Math.floor(4.4 * SAMPLE_RATE));
    const match = peakCorr(raw, isoMono);

    const rawWav = path.join(tmpDir, "a-raw.wav");
    const isoWav = path.join(tmpDir, "b-isolate.wav");
    const fullWav = path.join(tmpDir, "c-full.wav");
    const gapWav = path.join(tmpDir, "gap.wav");
    writeWav(rawWav, raw, SAMPLE_RATE);
    writeWav(isoWav, isoMono, SAMPLE_RATE);
    writeWav(fullWav, fullMono, SAMPLE_RATE);
    writeWav(gapWav, new Float32Array(Math.floor(0.35 * SAMPLE_RATE)), SAMPLE_RATE);

    const listFile = path.join(tmpDir, "list.txt");
    fs.writeFileSync(listFile, [rawWav, gapWav, isoWav, gapWav, fullWav].map((p) => `file '${p}'`).join("\n"));
    const outMp3 = path.join(qaDir, "skiff-isolate.mp3");
    const enc = spawnSync(
      "ffmpeg",
      ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", listFile, "-ac", "1", "-ar", "48000", "-c:a", "libmp3lame", "-b:a", "160k", outMp3],
      { encoding: "utf8" },
    );
    if (enc.status !== 0) throw new Error(enc.stderr);

    const report = {
      capturedAt: new Date().toISOString(),
      rpm: BAND3_RPM,
      rpmOverride: Number(RPM_OVERRIDE.toFixed(6)),
      parts: {
        a: "raw skiff_rpm_3_on.ogg, 0.4-4.4 s",
        b: "runtime engine bus, only band 3 held at 3100 RPM, dry, before master limiter",
        c: "full runtime drive mix at 3100 RPM on water, through the master chain",
      },
      isolateActiveBuffers: isolate.snap?.activeBuffers ?? {},
      fullActiveBuffers: full.snap?.activeBuffers ?? {},
      rawVsIsolateCorrelation: Number(match.correlation.toFixed(4)),
      rawVsIsolateLagSamples: match.lagSamples,
      montage: "games/aegis-island/docs/qa/skiff-isolate.mp3",
    };
    fs.writeFileSync(path.join(qaDir, "skiff-isolate.json"), `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify(report, null, 2));
    if (match.correlation < 0.9) {
      throw new Error(`Isolate correlation ${match.correlation.toFixed(4)} is below 0.9; the engine bus is altering the recording`);
    }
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
