// Joins the shots recorded by scripts/film.mjs into media/prism-overdrive-intro.mp4 and extracts media/prism-overdrive-poster.png.
// The soundtrack is Prism Overdrive's real procedural Tone.js adaptive music + foley engine, rendered offline at 48 kHz stereo
// from the exact per-frame gameplay telemetry recorded in each shot's sounds.json.
//
// Usage:
//   node scripts/cut.mjs [shot,shot]      FFMPEG names an ffmpeg binary if not on PATH
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "vite";
import { z } from "zod";
import { launch } from "./lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp/film");
const mediaDir = path.join(root, "media");
const mp4 = path.join(mediaDir, "prism-overdrive-intro.mp4");
const poster = path.join(mediaDir, "prism-overdrive-poster.png");

/** Target max file size (~42 MB) so the 1080p60 MP4 stays crisp and pushes cleanly to GitHub without LFS. */
const LIMIT = 42e6;
const RATE = 48_000;
const TAIL = 3.2;

const localFfmpeg = path.join(root, "artifacts/tmp/bin/ffmpeg");
const FFMPEG = process.env.FFMPEG ?? (existsSync(localFfmpeg) ? localFfmpeg : "ffmpeg");

const num = z.number();
const frameInt = num.int().nonnegative();
const Mood = z.strictObject({
  scene: z.enum(["title", "grid", "run", "over"]),
  speed: num,
  drift: num,
  overdrive: z.boolean(),
  lap: num.int(),
  laps: num.int().positive(),
});
const Hum = z.strictObject({
  speed: num,
  throttle: num,
  drifting: z.boolean(),
  tier: num.int().nonnegative(),
  boost: num,
  airborne: z.boolean(),
  draft: num,
  still: z.boolean(),
});
const TrackFrame = z.strictObject({
  f: frameInt,
  mood: Mood,
  dim: z.boolean(),
  shadeHz: num.positive().optional(),
  muteDrums: z.boolean().optional(),
  hum: Hum,
});
const SfxEvent = z.strictObject({
  f: frameInt,
  id: z.string().min(1),
  gain: num,
  pan: num,
  pitch: num,
});
const Shot = z.strictObject({
  id: z.string().regex(/^[a-z_]+$/),
  circuit: z.enum(["canyon", "mirage", "astral"]),
  stem: z.enum(["canyon", "mirage", "astral"]),
  bpm: num.positive(),
  seed: num.int(),
  fps: num.int().positive(),
  every: num.int().positive(),
  frames: num.int().positive(),
  stemFrame: frameInt,
  track: z.array(TrackFrame),
  sfx: z.array(SfxEvent),
});
const FilmManifest = z.strictObject({
  shots: z.array(z.string().regex(/^[a-z_]+$/)).min(1),
  fps: num.int().positive(),
});

const readJson = async (schema, ...parts) => schema.parse(JSON.parse(await readFile(path.join(tmp, ...parts), "utf8")));

const manifest = await readJson(FilmManifest, "film.json");
const only = process.argv[2]?.split(",");
const names = manifest.shots.filter((s) => !only || only.includes(s));
if (!names.length) throw new Error(`no matching shots; available: ${manifest.shots.join(", ")}`);

const takes = await Promise.all(names.map((s) => readJson(Shot, s, "sounds.json")));
const [{ fps, every }] = takes;
const odd = names.filter((_, i) => takes[i].fps !== fps || takes[i].every !== every);
if (odd.length) throw new Error(`mixed draft/full takes cannot be joined: re-film ${odd.join(", ")}`);

// Group consecutive shots sharing a musical stem so each circuit plays continuously across cuts with overlapping reverb tails.
const stems = [];
let totalFrames = 0;
for (const shot of takes) {
  const prev = stems.at(-1);
  if (prev && prev.stem === shot.stem && prev.seed === shot.seed) {
    const base = prev.frames;
    for (const row of shot.track) prev.track.push({ ...row, f: row.f + base });
    for (const ev of shot.sfx) prev.sfx.push({ ...ev, f: ev.f + base });
    prev.frames += shot.frames;
  } else {
    stems.push({
      stem: shot.stem,
      seed: shot.seed,
      bpm: shot.bpm,
      startFrame: totalFrames,
      frames: shot.frames,
      track: shot.track.map((row) => ({ ...row })),
      sfx: shot.sfx.map((ev) => ({ ...ev })),
    });
  }
  totalFrames += shot.frames;
}
const seconds = totalFrames / fps;

/**
 * Renders one continuous circuit stem through Prism Overdrive's authentic Tone.js Desk, Music, and Foley
 * using Tone.Offline at 48 kHz stereo. Runs inside headless Chromium via Vite's loopback dev server.
 */
async function renderStemInPage({ stem, seed, frames, fps: rateFps, track, sfx, sampleRate, tail }) {
  const { Tone, Desk, Foley, Music, CIRCUITS } = await import("/@offline-kit");
  const def = CIRCUITS[stem];
  const stemSec = frames / rateFps;
  const dur = stemSec + tail;
  const sfxByFrame = new Map();
  for (const e of sfx) {
    let list = sfxByFrame.get(e.f);
    if (!list) {
      list = [];
      sfxByFrame.set(e.f, list);
    }
    list.push(e);
  }

  const buf = await Tone.Offline(
    async ({ transport }) => {
      const desk = new Desk();
      desk.knob.gain.setValueAtTime(0.96, 0);
      const foley = new Foley(desk.input);
      foley.tune(def.root);
      const music = new Music(def, seed, desk.input);

      // In Tone.Offline, Tone.immediate() reflects the global context clock; schedule each 16th-note at exact `due`.
      let drumsMuted = false;
      const origSound = music.sound.bind(music);
      music.play = (step, due) => {
        if (due >= stemSec - 0.01) return;
        const s = drumsMuted ? { ...step, kick: 0, snare: 0, hat: 0, bass: null } : step;
        origSound(s, due);
      };

      // Reset transport cleanly to t = 0 so bar 1 downbeat aligns with frame 0.
      transport.stop();
      transport.position = 0;
      transport.bpm.value = def.bpm;
      transport.start(0);

      // Drive adaptive music parameters and live gameplay foley at exact offline sample times.
      const acidCutoffHz = (m) => {
        if (m.scene === "title" || m.scene === "over") return 420;
        const spd = Math.max(0, Math.min(1, m.speed));
        const open = Math.max(0, Math.min(1, 0.62 * spd ** 1.4 + 0.11 * Math.min(4, Math.max(0, m.drift)) + (m.overdrive ? 0.4 : 0)));
        return 160 * 2 ** (open * 5);
      };
      const applyAt = (time, row) => {
        drumsMuted = !!row.muteDrums;
        music.mood = row.mood;
        const targetShade = row.shadeHz ?? (row.dim ? 480 : 18000);
        music.shade.frequency.setTargetAtTime(targetShade, time, row.shadeHz ? 0.03 : row.dim ? 0.08 : 0.15);
        music.acid.filterEnvelope.baseFrequency = acidCutoffHz(row.mood);
        const targetQ = 5 + Math.min(4, Math.max(0, row.mood.drift)) * 1.4 + (row.mood.overdrive ? 3 : 0);
        music.acid.filter.Q.setTargetAtTime(targetQ, time, 0.04);
        const targetCrunch = row.mood.overdrive ? 0.95 : 0.35 + Math.max(0, Math.min(1, row.mood.speed)) * 0.3;
        music.crunch.wet.setTargetAtTime(targetCrunch, time, 0.06);
        foley.update(row.hum);
      };

      // Apply initial mood immediately at t = 0 before the first 16th-note triggers.
      if (track[0]) {
        const initShade = track[0].shadeHz ?? (track[0].dim ? 480 : 18000);
        music.shade.frequency.setValueAtTime(initShade, 0);
        applyAt(0, track[0]);
      }

      // Schedule every filmed frame's adaptive mood, engine hum, and one-off foley hits.
      for (const row of track) {
        const t = row.f / rateFps;
        const events = sfxByFrame.get(row.f);
        transport.schedule((time) => {
          applyAt(time, row);
          if (events) {
            for (const ev of events) {
              // OfflineAudioContext never fires node.onended mid-render; reset the realtime voice counter before each hit.
              foley.live = 0;
              foley.play(ev.id, ev.gain, ev.pan, ev.pitch);
            }
          }
        }, t);
      }

      // Stop continuous engine hum & transport right at stem end so Reverb + FeedbackDelay tails carry seamlessly across the cut.
      transport.schedule((time) => {
        drumsMuted = true;
        foley.update({ speed: 0, throttle: 0, drifting: false, tier: 0, boost: 0, airborne: false, draft: 0, still: true });
        music.bus.gain.setValueAtTime(0.9, time);
        music.bus.gain.linearRampToValueAtTime(0.0001, time + tail - 0.15);
      }, stemSec);

      // Wait for Tone.Reverb's impulse response to finish generating before offline rendering begins.
      for (const n of music.all) {
        if (n.ready) await n.ready;
      }
      await Tone.loaded();
    },
    dur,
    2,
    sampleRate,
  );

  const l = buf.getChannelData(0);
  const r = buf.getChannelData(1);
  const interleaved = new Float32Array(l.length * 2);
  let peak = 0;
  let sumSq = 0;
  for (let i = 0; i < l.length; i++) {
    const lv = Number.isFinite(l[i]) ? l[i] : 0;
    const rv = Number.isFinite(r[i]) ? r[i] : 0;
    interleaved[i * 2] = lv;
    interleaved[i * 2 + 1] = rv;
    peak = Math.max(peak, Math.abs(lv), Math.abs(rv));
    sumSq += lv * lv + rv * rv;
  }
  const rmsDb = +(10 * Math.log10(sumSq / (2 * l.length) + 1e-12)).toFixed(1);
  const url = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.readAsDataURL(new Blob([interleaved]));
  });
  return { pcm: url.slice(url.indexOf(",") + 1), samples: l.length, peak: +peak.toFixed(4), rmsDb };
}

/** Composes a crisp 1920x1080 poster PNG with an anti-aliased centered Play ring over a hero RTX 4090 frame. */
async function buildPoster(page, heroJpg) {
  const b64 = (await readFile(heroJpg)).toString("base64");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.setContent(`<!doctype html><html><body style="margin:0;overflow:hidden;background:#0d0a14">
    <img src="data:image/jpeg;base64,${b64}" style="position:fixed;inset:0;width:1920px;height:1080px;object-fit:cover" />
    <svg viewBox="0 0 1920 1080" style="position:fixed;inset:0;width:1920px;height:1080px">
      <defs>
        <filter id="glow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="8" stdDeviation="18" flood-color="#0d0a14" flood-opacity="0.82"/>
        </filter>
      </defs>
      <g filter="url(#glow)">
        <circle cx="960" cy="540" r="106" fill="rgba(13,10,20,0.52)" stroke="#f4ecd8" stroke-width="9"/>
        <polygon points="928,486 928,594 1020,540" fill="#f4ecd8"/>
      </g>
    </svg>
  </body></html>`);
  await page.waitForTimeout(100);
  await page.screenshot({ path: poster, type: "png" });
}

// ---- Step 1: Offline render the adaptive Tone.js soundtrack ----
const vite = await createServer({
  root,
  server: { host: "127.0.0.1", port: 0 },
  logLevel: "error",
  plugins: [
    {
      name: "prism-offline-kit",
      resolveId: (id) => (id === "/@offline-kit" ? "\0prism-offline-kit" : null),
      load: (id) =>
        id === "\0prism-offline-kit"
          ? `export * as Tone from "tone";\nexport { Desk, Foley, Music } from "/src/audio/kit.ts";\nexport { CIRCUITS } from "/src/content/circuits.ts";\n`
          : null,
    },
  ],
});
await vite.listen();
const addr = vite.httpServer.address();
const viteBase = `http://127.0.0.1:${addr.port}`;

const browser = await launch();
const totalSamples = Math.ceil(seconds * RATE);
const master = new Float32Array(totalSamples * 2);

try {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 180 } });
  const page = await ctx.newPage();
  await page.goto(`${viteBase}/index.html`);

  for (const st of stems) {
    const t0 = Date.now();
    const res = await page.evaluate(renderStemInPage, { ...st, fps, sampleRate: RATE, tail: TAIL });
    const raw = Buffer.from(res.pcm, "base64");
    const floats = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    const offsetSamples = Math.round((st.startFrame / fps) * RATE);
    const count = Math.min(floats.length / 2, totalSamples - offsetSamples);
    for (let i = 0; i < count; i++) {
      master[(offsetSamples + i) * 2] += floats[i * 2];
      master[(offsetSamples + i) * 2 + 1] += floats[i * 2 + 1];
    }
    console.log(
      `stem ${st.stem.padEnd(7)} ${(st.frames / fps).toFixed(2)}s @ ${st.bpm} BPM rendered in ${((Date.now() - t0) / 1000).toFixed(1)}s | peak=${res.peak} rms=${res.rmsDb} dB`,
    );
  }

  // Pick a crisp hero frame from the Prism Overdrive climax (unobstructed rainbow kaleidoscope burst, zero banner text).
  await mkdir(mediaDir, { recursive: true });
  const heroShot = names.includes("astral_overdrive") ? "astral_overdrive" : names[Math.floor(names.length / 2)];
  const heroTake = takes[names.indexOf(heroShot)];
  const heroIdx = Math.min(Math.floor((heroTake.frames * 0.86) / every), Math.max(0, Math.floor((heroTake.frames - 1) / every)));
  const heroPath = path.join(tmp, heroShot, `${String(heroIdx).padStart(5, "0")}.jpg`);
  await buildPoster(page, heroPath);
  console.log("poster:", poster, `(${heroShot} frame ${heroIdx})`);
  await ctx.close();
} finally {
  await browser.close();
  await vite.close();
}

// Soft-clip safety guard on summed overlap tails before writing 48 kHz stereo float32 PCM.
let masterPeak = 0;
let masterSq = 0;
for (let i = 0; i < master.length; i++) {
  const v = Math.tanh(master[i]);
  master[i] = v;
  masterPeak = Math.max(masterPeak, Math.abs(v));
  masterSq += v * v;
}
const masterRms = +(10 * Math.log10(masterSq / master.length + 1e-12)).toFixed(1);
console.log(`master audio: ${seconds.toFixed(2)}s 48kHz stereo | peak=${masterPeak.toFixed(4)} rms=${masterRms} dB`);
if (masterPeak < 0.05) throw new Error(`rendered master audio is silent (peak=${masterPeak})`);

const pcmFile = path.join(tmp, "sound.f32");
await writeFile(pcmFile, Buffer.from(master.buffer, master.byteOffset, master.byteLength));

// ---- Step 2: Two-pass H.264 + AAC 1080p60 encode under LIMIT ----
const inputs = names.flatMap((s) => ["-framerate", String(fps / every), "-i", path.join(tmp, s, "%05d.jpg")]);
const n = names.length;
const picture = `${names.map((_, i) => `[${i}:v]`).join("")}concat=n=${n}:v=1,fade=in:st=0:d=0.6,fade=out:st=${(seconds - 1.0).toFixed(3)}:d=1.0,scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]`;
const sound = `[${n}:a]loudnorm=I=-15:TP=-1.5:LRA=11,aresample=48000,afade=in:d=0.25,afade=out:st=${(seconds - 1.5).toFixed(3)}:d=1.5[a]`;
const colour = ["-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv"];
const audioKbps = 192;
const videoKbps = Math.min(4400, Math.round((LIMIT * 8) / seconds / 1000 - audioKbps));
const x264 = [
  "-c:v", "libx264",
  "-preset", every > 1 ? "veryfast" : "slow",
  "-b:v", `${videoKbps}k`,
  "-maxrate", `${Math.round(videoKbps * 1.9)}k`,
  "-bufsize", `${Math.round(videoKbps * 3.8)}k`,
  "-profile:v", "high",
  "-level:v", "4.2",
  "-g", "120",
  "-passlogfile:v", path.join(tmp, "x264"),
];

const runFfmpeg = async (...args) => {
  const proc = spawn(FFMPEG, ["-y", "-loglevel", "error", ...inputs, ...args], { stdio: "inherit" });
  const [code] = await once(proc, "close");
  if (code) throw new Error(`ffmpeg exited with code ${code}`);
};

console.log(`Encoding ${seconds.toFixed(2)}s @ ${fps / every} fps (${videoKbps}k video + ${audioKbps}k AAC)...`);
await runFfmpeg("-filter_complex", picture, "-map", "[v]", ...x264, "-pass:v", "1", "-f", "null", "-");
await runFfmpeg(
  "-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", pcmFile,
  "-filter_complex", `${picture};${sound}`,
  "-map", "[v]", "-map", "[a]",
  ...colour,
  ...x264, "-pass:v", "2",
  "-c:a", "aac", "-b:a", `${audioKbps}k`,
  "-t", String(seconds),
  "-movflags", "+faststart",
  mp4,
);

const sizeMb = ((await stat(mp4)).size / 1e6).toFixed(2);
console.log(`Done: ${mp4} (${seconds.toFixed(2)} s, ${sizeMb} MB)`);
