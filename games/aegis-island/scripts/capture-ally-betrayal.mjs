import { mkdir, readFile, writeFile, stat, unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Films an 18 s friendly-fire betrayal beat with mixed bark audio and burned subtitles.
 * Usage: pnpm --filter aegis-island build && QA_GPU=1 node scripts/capture-ally-betrayal.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/ally-betrayal");
const frames = path.join(root, "artifacts/tmp/ally-betrayal");
const voices = path.join(root, "public/assets/audio/voices");
await mkdir(out, { recursive: true });
await mkdir(frames, { recursive: true });

const manifest = JSON.parse(await readFile(path.join(voices, "manifest.json"), "utf8"));
const clipBySpeakerText = new Map(
  Object.values(manifest.clips).map((c) => [`${String(c.character).toLowerCase()}|${c.text}`, c]),
);

const server = await serve(5197);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1280, height: 720 });
const H = (fn, arg) => hooks(page, fn, arg);
await waitScreen(page, "title");
await H((h) => {
  h.app.audio.start();
  h.settings({ quality: "ultra", infiniteAmmo: true, allyBots: 3, corsairBots: 0, pursuit: 0, grain: 0, showFps: true, radioText: true, radioPace: 0.6, godMode: true });
  h.setSeed(1977, "story", true);
});
await waitScreen(page, null, 600_000);
await H((h) => h.manual(true));
const targetId = await H((h) => {
  const g = h.app.game;
  const ally = g.sys.skirmish.bots.find((b) => b.homeTeam === "resistance" && b.alive);
  if (!ally) throw new Error("no allied Chaos Bot");
  g.player.place(ally.x + 4, ally.y, ally.z, Math.atan2(-(ally.x - (ally.x + 4)), -(ally.z - ally.z)));
  for (let i = 0; i < 80; i++) {
    h.step(0.1);
    if (!document.querySelector(".radio.on")) break;
  }
  h.step(0.3);
  return ally.id;
});

const log = [];
const cues = [];
const stills = { warning: false, threat: false, turn: false, hunt: false };
const FPS = 20;
const SECONDS = 18;
const total = FPS * SECONDS;
let lastRadio = "";
let shotAt = 0;
let shots = 0;
let lastShotAt = -10;

const tick = async (fire) =>
  H(
    (h, arg) => {
      const g = h.app.game;
      const ally = g.sys.skirmish.bots.find((b) => b.id === arg.id) ?? g.sys.skirmish.bots.find((b) => b.alive && (b.homeTeam === "resistance" || b.betrayed));
      if (ally) {
        g.player.yaw = Math.atan2(-(ally.x - g.player.x), -(ally.z - g.player.z));
        g.player.pitch = Math.atan2(ally.y + 1.05 - (g.player.y + 1.5), Math.hypot(ally.x - g.player.x, ally.z - g.player.z) || 1);
        if (!ally.betrayed) g.player.place(ally.x + 4, ally.y, ally.z, g.player.yaw);
      }
      h.app.input.fire = !!arg.fire;
      h.step(arg.fire ? 1 / 60 : 1 / 20, true);
      h.app.input.fire = false;
      if (arg.fire) h.step(1 / 20 - 1 / 60, true);
      const from = document.querySelector(".radio.on .from")?.textContent ?? "";
      const radio = document.querySelector(".radio.on .say")?.textContent ?? "";
      const mind = ally ? g.sys.betrayal.minds.get(ally.id) : null;
      return {
        radio,
        from,
        betrayed: !!ally?.betrayed,
        stage: mind?.grudge.stage ?? "calm",
        hp: ally?.hp ?? 0,
        hits: mind?.grudge.hits ?? 0,
        name: ally?.name ?? "",
      };
    },
    { id: targetId, fire },
  );

for (let i = 0; i < total; i++) {
  const t = i / FPS;
  const fire = shots < 8 && t - lastShotAt >= 2.6 && (shots === 0 ? t >= 0.3 : true) && !(log.at(-1)?.betrayed);
  if (fire) {
    shots += 1;
    lastShotAt = t;
  }
  const state = await tick(fire);
  log.push({ t, fire, ...state });
  const file = path.join(frames, `${String(i).padStart(5, "0")}.jpg`);
  await page.screenshot({ path: file, type: "jpeg", quality: 64 });
  if (state.radio && `${state.from}|${state.radio}` !== lastRadio) {
    const clip = clipBySpeakerText.get(`${state.from.toLowerCase()}|${state.radio}`) ?? clipBySpeakerText.get(`okafor|${state.radio}`);
    cues.push({ t, from: state.from, text: state.radio, clip: clip?.file ?? null, duration: clip?.duration ?? 2.2 });
    lastRadio = `${state.from}|${state.radio}`;
  }
  if (!stills.warning && state.stage === "warn") {
    await page.screenshot({ path: path.join(out, "warning.jpg"), type: "jpeg", quality: 82 });
    stills.warning = true;
  }
  if (!stills.threat && state.stage === "threat") {
    await page.screenshot({ path: path.join(out, "threat.jpg"), type: "jpeg", quality: 82 });
    stills.threat = true;
  }
  if (!stills.turn && state.betrayed) {
    await page.screenshot({ path: path.join(out, "turn.jpg"), type: "jpeg", quality: 82 });
    stills.turn = true;
  }
  if (!stills.hunt && state.betrayed && (t > 14 || /coward|hunter|district|finished|drop you|coming for/i.test(state.radio))) {
    await page.screenshot({ path: path.join(out, "hunt.jpg"), type: "jpeg", quality: 82 });
    stills.hunt = true;
  }
  shotAt = t;
}

const sampleFps = async (quality, width, height) => {
  await page.setViewportSize({ width, height });
  await H((h, q) => {
    h.manual(false);
    h.settings({ quality: q, showFps: true });
  }, quality);
  await page.waitForTimeout(1800);
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        let n = 0;
        const t0 = performance.now();
        const tickFps = () => {
          n += 1;
          if (performance.now() - t0 < 3000) requestAnimationFrame(tickFps);
          else resolve(Math.round((n * 1000) / (performance.now() - t0)));
        };
        requestAnimationFrame(tickFps);
      }),
  );
};

const fps = {
  ultra: await sampleFps("ultra", 1280, 720),
  mobile: await sampleFps("mobile", 390, 844),
};

await writeFile(path.join(out, "capture-log.json"), JSON.stringify({ seconds: shotAt, stills, cues, fps, errors, log }, null, 2));
await browser.close();
server.stop();

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${code}`))));
  });

const ffmpeg = process.env.FFMPEG ?? "ffmpeg";
const silent = path.join(frames, "betrayal-silent.mp4");
await run(ffmpeg, ["-y", "-framerate", String(FPS), "-i", path.join(frames, "%05d.jpg"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "32", "-movflags", "+faststart", silent]);

const assPath = path.join(frames, "betrayal.ass");
const assTime = (s) => {
  const cs = Math.max(0, Math.round(s * 100));
  const h = Math.floor(cs / 360000);
  const m = Math.floor((cs % 360000) / 6000);
  const sec = Math.floor((cs % 6000) / 100);
  const c = cs % 100;
  return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(c).padStart(2, "0")}`;
};
const escapeAss = (s) => s.replace(/\\/g, "\\\\").replace(/\{/g, "\\{").replace(/\}/g, "\\}");
const ass = [
  "[Script Info]",
  "ScriptType: v4.00+",
  "PlayResX: 1280",
  "PlayResY: 720",
  "",
  "[V4+ Styles]",
  "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
  "Style: Default,Arial,28,&H00FFFFFF,&H000000FF,&H00101010,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,40,40,36,1",
  "",
  "[Events]",
  "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
  ...cues.map((c, i) => {
    const end = cues[i + 1]?.t ?? Math.min(SECONDS, c.t + Math.max(1.8, c.duration));
    return `Dialogue: 0,${assTime(c.t)},${assTime(end)},Default,${escapeAss(c.from)},0,0,0,,${escapeAss(`${c.from}: ${c.text}`)}`;
  }),
  "",
].join("\n");
await writeFile(assPath, ass);

const inputs = ["-y", "-i", silent];
const filters = [];
const mix = [];
cues.forEach((c, i) => {
  if (!c.clip) return;
  inputs.push("-i", path.join(voices, c.clip));
  const idx = mix.length + 1;
  const delay = Math.round(c.t * 1000);
  filters.push(`[${idx}:a]adelay=${delay}|${delay},volume=1.15[a${i}]`);
  mix.push(`[a${i}]`);
});
const final = path.join(out, "betrayal.mp4");
if (mix.length) {
  filters.push(`${mix.join("")}amix=inputs=${mix.length}:duration=longest:dropout_transition=0:normalize=0,alimiter=limit=0.95,apad=whole_dur=${SECONDS}[aout]`);
  await run(ffmpeg, [
    ...inputs,
    "-filter_complex",
    `${filters.join(";")};[0:v]ass=${assPath}[vout]`,
    "-map",
    "[vout]",
    "-map",
    "[aout]",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    "32",
    "-c:a",
    "aac",
    "-b:a",
    "96k",
    "-t",
    String(SECONDS),
    "-movflags",
    "+faststart",
    final,
  ]);
} else {
  await run(ffmpeg, ["-y", "-i", silent, "-vf", `ass=${assPath}`, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "32", "-movflags", "+faststart", final]);
}

try {
  await unlink(path.join(out, "betrayal-silent.mp4"));
} catch {
  /* previous silent encode is optional */
}

const size = (await stat(final)).size;
console.log("captured", { out, stills, cues: cues.map((c) => `${c.t.toFixed(1)} ${c.from}: ${c.text}`), fps, bytes: size, errors });
if (size > 10 * 1024 * 1024) throw new Error(`clip is ${size} bytes, over 10 MB`);
if (!stills.warning || !stills.threat || !stills.turn || !stills.hunt) throw new Error(`missing stills ${JSON.stringify(stills)}`);
if (cues.filter((c) => c.clip?.startsWith("bark/")).length < 3) throw new Error("too few bark subtitle cues");
