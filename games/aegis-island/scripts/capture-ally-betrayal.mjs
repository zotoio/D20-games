import { mkdir, writeFile, stat, unlink, readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";
import { hooks, launch, serve, waitScreen } from "./lib.mjs";

/**
 * Films an 18–20 s friendly-fire betrayal beat with the live game mix.
 * Usage: pnpm --filter aegis-island build && QA_GPU=1 node scripts/capture-ally-betrayal.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/ally-betrayal");
const frames = path.join(root, "artifacts/tmp/ally-betrayal");
await mkdir(out, { recursive: true });
await mkdir(frames, { recursive: true });

const server = await serve(5197);
const browser = await launch();
const bootAt = Date.now();
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 720 },
  recordVideo: { dir: frames, size: { width: 1280, height: 720 } },
});
const page = await ctx.newPage();
const errors = [];
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e.stack ?? e)));
await page.goto(`${server.base}/play/?qa=1&seed=1977`);
const H = (fn, arg) => hooks(page, fn, arg);
await waitScreen(page, "title");
await H((h) => {
  h.app.audio.start();
  h.settings({
    quality: "ultra",
    infiniteAmmo: true,
    allyBots: 2,
    corsairBots: 0,
    pursuit: 0,
    grain: 0,
    showFps: true,
    radioText: true,
    radioPace: 0.85,
    godMode: false,
    damageTaken: 0.7,
    enemyAim: 1.6,
    enemyDamage: 1.2,
  });
  h.setSeed(1977, "story", true);
});
await waitScreen(page, null, 600_000);
await page.waitForTimeout(400);
const playOffset = (Date.now() - bootAt) / 1000;

const setup = await H((h) => {
  const g = h.app.game;
  const ally = g.sys.skirmish.bots.find((b) => b.homeTeam === "resistance" && b.alive);
  if (!ally) throw new Error("no allied Chaos Bot");
  g.player.place(ally.x + 3.8, ally.y, ally.z + 0.2, Math.atan2(-(ally.x - (ally.x + 3.8)), -(ally.z - (ally.z + 0.2))));
  h.app.hud.clear();
  h.app.audio.stopRadioLine();
  h.app.audio.start();
  const stream = h.app.audio.captureStream();
  if (!stream) throw new Error("game audio capture stream missing");
  window.__betrayalRec = { chunks: [], rec: null, started: 0 };
  const rec = new MediaRecorder(stream, { mimeType: MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm" });
  rec.ondataavailable = (e) => {
    if (e.data.size) window.__betrayalRec.chunks.push(e.data);
  };
  rec.start(100);
  window.__betrayalRec.rec = rec;
  window.__betrayalRec.started = performance.now();
  return { id: ally.id, name: ally.name, audio: h.app.audio.running, barkReady: h.app.audio.barkReady("bark:halloran:warning:0") };
});

if (!setup.audio) throw new Error("game audio is not running");

const readyUntil = Date.now() + 20_000;
while (Date.now() < readyUntil) {
  const ready = await H((h) => h.app.audio.barkReady("bark:halloran:warning:0") && h.app.audio.barkReady("bark:halloran:threat:0") && h.app.audio.barkReady("bark:halloran:turn:0"));
  if (ready) break;
  await page.waitForTimeout(100);
}
if (!(await H((h) => h.app.audio.barkReady("bark:halloran:warning:0")))) throw new Error("bark clips were not decoded before the beat");

const face = (id, hold) =>
  H(
    (h, arg) => {
      const g = h.app.game;
      const ally = g.sys.skirmish.bots.find((b) => b.id === arg.id);
      if (!ally) return { los: false, dist: 99 };
      const los = g.stage.collision.lineOfSight(g.player.x, g.player.y + 1.5, g.player.z, ally.x, ally.y + 1.4, ally.z);
      const dist = Math.hypot(ally.x - g.player.x, ally.z - g.player.z);
      if (ally.betrayed) {
        for (const other of g.sys.skirmish.bots) {
          if (other.id === ally.id || other.homeTeam !== "resistance" || !other.alive) continue;
          other.x = ally.x + 70;
          other.z = ally.z + 70;
          other.target = null;
          other.cool = 8;
        }
        ally.hp = Math.max(ally.hp, 70);
      }
      if (!arg.hold || !los || dist > 12 || dist < 3.2) {
        const reach = ally.betrayed ? 7.4 : 3.8;
        const spots = [
          [reach, 0.3],
          [-reach, 0.3],
          [0.3, reach],
          [0.3, -reach],
          [reach * 0.7, reach * 0.7],
          [-reach * 0.7, reach * 0.7],
        ];
        for (const [dx, dz] of spots) {
          const x = ally.x + dx;
          const z = ally.z + dz;
          if (g.stage.collision.lineOfSight(x, ally.y + 1.5, z, ally.x, ally.y + 1.4, ally.z)) {
            g.player.place(x, ally.y, z, Math.atan2(-(ally.x - x), -(ally.z - z)));
            break;
          }
        }
      }
      g.player.yaw = Math.atan2(-(ally.x - g.player.x), -(ally.z - g.player.z));
      g.player.pitch = Math.atan2(ally.y + 1.15 - (g.player.y + 1.5), Math.hypot(ally.x - g.player.x, ally.z - g.player.z) || 1);
      return {
        los: g.stage.collision.lineOfSight(g.player.x, g.player.y + 1.5, g.player.z, ally.x, ally.y + 1.4, ally.z),
        dist: Math.hypot(ally.x - g.player.x, ally.z - g.player.z),
      };
    },
    { id, hold },
  );

const log = [];
const stills = { warning: false, threat: false, turn: false, hunt: false };
const SECONDS = 19;
const t0 = Date.now();
let shots = 0;
let lastShotAt = -10;
let lastRadio = "";
let betrayAt = -1;
let minPlayerHp = 100;
let minShield = 50;
const cues = [];
const barkLatencyMs = [];

const sample = () =>
  H((h, id) => {
    const g = h.app.game;
    const ally = g.sys.skirmish.bots.find((b) => b.id === id) ?? g.sys.skirmish.bots.find((b) => b.alive && (b.homeTeam === "resistance" || b.betrayed));
    const from = document.querySelector(".radio.on .from")?.textContent ?? "";
    const radio = document.querySelector(".radio.on .say")?.textContent ?? "";
    const mind = ally ? g.sys.betrayal.minds.get(ally.id) : null;
    const perf = document.querySelector("[data-perf]")?.textContent ?? "";
    return {
      radio,
      from,
      betrayed: !!ally?.betrayed,
      stage: mind?.grudge.stage ?? "calm",
      hp: ally?.hp ?? 0,
      hits: mind?.grudge.hits ?? 0,
      name: ally?.name ?? "",
      barkLatency: g.sys.betrayal.lastBarkAt - g.sys.betrayal.lastTriggerAt,
      playerHp: g.player.hp,
      shield: g.player.shield,
      perf,
      firing: !!ally?.betrayed,
    };
  }, setup.id);

while ((Date.now() - t0) / 1000 < SECONDS) {
  const t = (Date.now() - t0) / 1000;
  const fire = shots < 3 && t - lastShotAt >= 2.4 && (shots === 0 ? t >= 0.45 : true);
  if (fire) {
    shots += 1;
    lastShotAt = t;
    const triggerAt = Date.now();
    await H((h) => {
      h.app.input.fire = true;
    });
    await page.waitForTimeout(90);
    await H((h) => {
      h.app.input.fire = false;
    });
    const expect = shots === 1 ? "warn" : shots === 2 ? "threat" : "hostile";
    const deadline = Date.now() + 400;
    while (Date.now() < deadline) {
      const seen = await sample();
      if (seen.stage === expect || (expect === "hostile" && seen.betrayed)) {
        if (seen.radio) barkLatencyMs.push(Date.now() - triggerAt);
        break;
      }
      await page.waitForTimeout(8);
    }
  }
  const framed = await face(setup.id, betrayAt < 0 || t - betrayAt > 1.2);
  const state = await sample();
  minPlayerHp = Math.min(minPlayerHp, state.playerHp);
  minShield = Math.min(minShield, state.shield);
  if (state.betrayed && betrayAt < 0) betrayAt = t;
  log.push({ t, fire, los: framed.los, dist: framed.dist, ...state });
  if (state.radio && `${state.from}|${state.radio}` !== lastRadio) {
    cues.push({ t, from: state.from, text: state.radio, barkLatency: state.barkLatency });
    lastRadio = `${state.from}|${state.radio}`;
  }
  if (!stills.warning && state.stage === "warn" && framed.los) {
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(out, "warning.jpg"), type: "jpeg", quality: 82 });
    stills.warning = true;
  }
  if (!stills.threat && state.stage === "threat" && framed.los) {
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(out, "threat.jpg"), type: "jpeg", quality: 82 });
    stills.threat = true;
  }
  if (!stills.turn && state.betrayed && framed.los) {
    await page.waitForTimeout(160);
    await page.screenshot({ path: path.join(out, "turn.jpg"), type: "jpeg", quality: 82 });
    stills.turn = true;
  }
  if (!stills.hunt && state.betrayed && betrayAt >= 0 && t > betrayAt + 3.4 && framed.los && framed.dist > 4.5 && framed.dist < 12) {
    await page.screenshot({ path: path.join(out, "hunt.jpg"), type: "jpeg", quality: 82 });
    stills.hunt = true;
  }
  await page.waitForTimeout(40);
}

const audioB64 = await page.evaluate(async () => {
  const bag = window.__betrayalRec;
  if (!bag?.rec) return null;
  await new Promise((resolve) => {
    bag.rec.onstop = resolve;
    bag.rec.stop();
  });
  const blob = new Blob(bag.chunks, { type: bag.rec.mimeType || "audio/webm" });
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
});

const sampleFps = async (quality, width, height) => {
  await page.setViewportSize({ width, height });
  await H((h, q) => {
    h.settings({ quality: q, showFps: true });
  }, quality);
  await page.waitForTimeout(1800);
  return page.evaluate(
    () =>
      new Promise((resolve) => {
        let n = 0;
        const tStart = performance.now();
        const tickFps = () => {
          n += 1;
          if (performance.now() - tStart < 3000) requestAnimationFrame(tickFps);
          else resolve(Math.round((n * 1000) / (performance.now() - tStart)));
        };
        requestAnimationFrame(tickFps);
      }),
  );
};

const ultra = await sampleFps("ultra", 1280, 720);
const ultraHud = await page.evaluate(() => document.querySelector("[data-perf]")?.textContent ?? "");
const fps = {
  ultra,
  mobile: await sampleFps("mobile", 390, 844),
  hud: ultraHud,
};

await writeFile(path.join(out, "capture-log.json"), JSON.stringify({ seconds: SECONDS, playOffset, stills, cues, barkLatencyMs, minPlayerHp, minShield, fps, errors, log, setup }, null, 2));
const video = page.video();
await page.close();
await ctx.close();
await browser.close();
server.stop();

const run = (cmd, args) =>
  new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: "inherit" });
    child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${code}`))));
  });

const ffmpeg = process.env.FFMPEG ?? "/home/andrewv/.local/bin/ffmpeg";
const rawVideo = await video.path();
const mixPath = path.join(frames, "mix.webm");
if (!audioB64) throw new Error("capture recorded no game audio");
await writeFile(mixPath, Buffer.from(audioB64, "base64"));

const final = path.join(out, "betrayal.mp4");
const encode = (crf) =>
  run(ffmpeg, [
    "-y",
    "-i",
    rawVideo,
    "-i",
    mixPath,
    "-filter_complex",
    `[0:v]trim=${playOffset.toFixed(3)}:${(playOffset + SECONDS).toFixed(3)},setpts=PTS-STARTPTS[v];[1:a]atrim=0:${SECONDS},asetpts=PTS-STARTPTS,aresample=48000,loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${SECONDS}[a]`,
    "-map",
    "[v]",
    "-map",
    "[a]",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-crf",
    String(crf),
    "-c:a",
    "aac",
    "-ar",
    "48000",
    "-b:a",
    "128k",
    "-t",
    String(SECONDS),
    "-movflags",
    "+faststart",
    final,
  ]);

await encode(30);
let size = (await stat(final)).size;
if (size > 10 * 1024 * 1024) {
  await encode(33);
  size = (await stat(final)).size;
}
const barkCues = cues.filter((c) => c.text);
console.log("captured", { out, playOffset, stills, minPlayerHp, barkLatencyMs, cues: barkCues.map((c) => `${c.t.toFixed(2)} ${c.from}: ${c.text} lat=${c.barkLatency}`), fps, bytes: size, errors });
if (size > 10 * 1024 * 1024) throw new Error(`clip is ${size} bytes, over 10 MB`);
if (!stills.warning || !stills.threat || !stills.turn || !stills.hunt) throw new Error(`missing stills ${JSON.stringify(stills)}`);
if (minPlayerHp >= 100 && minShield >= 50) throw new Error("betrayed ally never hit the player");
if (log.some((row) => row.betrayed && row.hp <= 0 && row.t < 16)) throw new Error("betrayed ally died before the hunt finished");
if (cues.filter((c) => /watch|muzzle|warning|idiot|fire|drop|traitor|friendly/i.test(c.text)).length < 3) throw new Error("too few bark subtitle cues");

try {
  await unlink(mixPath);
} catch {
  /* mix scratch is optional */
}
for (const name of await readdir(frames)) {
  if (name.endsWith(".webm")) await unlink(path.join(frames, name)).catch(() => undefined);
}
