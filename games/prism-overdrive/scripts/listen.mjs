// Plays each circuit's band without a speaker and measures it: `pnpm --filter prism-overdrive listen`.
// A bar of nothing, a loop held while the gauge fills, then Overdrive. Writes artifacts/listen.json.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { launch, serveKit } from "./lib.mjs";

const kit = await serveKit();
const browser = await launch();
let bad = 0;
const say = (name, pass, detail) => {
  if (!pass) bad++;
  console.log(pass ? "ok  " : "FAIL", name, JSON.stringify(detail));
};

/** Runs in the page. Renders one take and returns loudness by bar, whole and below 90 Hz. */
async function take({ circuit, playing, parked }) {
  const { Tone, Desk, Foley, Music, CIRCUITS, ACTS, tuneOf, LiveSession } = await import("/@offline-kit");
  const tune = tuneOf(CIRCUITS[circuit], CIRCUITS[circuit].seed);
  const bar = 240 / tune.bpm;
  const [DROP, BARS] = [9, 12];
  const presses = { 0: "accel", 3: "boost", 6: "brake", 11: "crystal", 16: "accel", 19: "boost", 22: "brake", 27: "ring" };
  const session = new LiveSession(tune);
  let fired = false;
  const buffer = await Tone.Offline(
    async ({ transport }) => {
      const desk = new Desk();
      desk.knob.gain.setValueAtTime(0.96, 0);
      const foley = new Foley(desk.input);
      foley.tune(tune);
      const music = new Music(tune, desk.input);
      music.session = session;
      const sound = music.sound.bind(music);
      music.play = (step, due) => sound(step, due);
      transport.stop();
      transport.position = 0;
      transport.start(0);
      let [step, last] = [-1, 0];
      transport.scheduleRepeat((time) => {
        const beats = (time * tune.bpm) / 60;
        const at = Math.floor(beats * 4 + 0.01);
        const over = playing && time >= DROP * bar;
        const gauge = playing && !over ? Math.min(1, time / (DROP * bar)) : 0;
        const hum = { speed: 0.9, throttle: 1, brake: 0, drifting: false, tier: 0, boost: over ? 1 : 0, airborne: false, draft: 0, still: false };
        session.update(time - last, beats, { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge });
        last = time;
        if (at !== step) {
          step = at;
          const id = playing && !over ? presses[at % 32] : undefined;
          if (id) {
            if (id === "accel" || id === "brake") {
              session.looper.capture(id, beats, 0.9);
              music.press(id);
            } else {
              session.act(ACTS[id], 0.9);
              foley.live = 0;
              foley.play(id, 0.8, 0, 1, beats);
            }
          }
          if (over && at === DROP * 16) {
            fired = session.unleash();
            music.drop(time, session.drop.strength);
          }
        }
        music.steer({ scene: "run", speed: 0.85, drift: 0, overdrive: over, lap: 1, laps: 3 }, false);
        music.hum = parked ? null : hum;
      }, 1 / 60);
      for (const n of music.all) if (n.ready) await n.ready;
      await Tone.loaded();
    },
    BARS * bar,
    2,
    44100,
  );
  const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)];
  const n = Math.floor(bar * 44100);
  const bars = Array.from({ length: BARS }, () => ({ all: 0, low: 0 }));
  let [peak, broken, a, b, prev] = [0, 0, 0, 0, 0];
  const k = 1 - Math.exp((-2 * Math.PI * 90) / 44100);
  let step = 0;
  for (let i = 0; i < Math.min(l.length, n * BARS); i++) {
    const v = (l[i] + r[i]) / 2;
    if (!Number.isFinite(v)) broken++;
    peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    // Two poles are enough to tell the bottom octave from the rest.
    a += k * (v - a);
    b += k * (a - b);
    const row = bars[Math.floor(i / n)];
    row.all += v * v;
    row.low += b * b;
    if (Math.abs(v - prev) > 0.9) step++;
    prev = v;
  }
  const db = (x) => Math.round(100 * Math.log10(x / n + 1e-12)) / 10;
  return { peak: Math.round(peak * 1000) / 1000, broken, clicks: step, fired, build: session.drop.strength, all: bars.map((x) => db(x.all)), low: bars.map((x) => db(x.low)) };
}

/**
 * Runs in the page. Renders the engine alone, on a track of any seed, while the pedals move at awkward moments. Returns when
 * each note can first be heard, whether the wave repeats at the pitch that was asked for, and how quiet the rests are.
 */
async function engine({ circuit, seed }) {
  const { Tone, Music, CIRCUITS, tuneOf } = await import("/@offline-kit");
  const tune = tuneOf(CIRCUITS[circuit], seed ?? CIRCUITS[circuit].seed);
  const RATE = 44100;
  const [sixteenth, BARS] = [15 / tune.bpm, 5];
  const asked = [];
  const buffer = await Tone.Offline(
    async ({ transport }) => {
      const music = new Music(tune, Tone.getDestination());
      const sound = music.sound.bind(music);
      music.play = (s, due) => {
        if (s.engine) asked.push({ due, ...s.engine });
        // One pitch at a time can be measured, so the sub and the top layer sit this out.
        // The kick still ducks the bus in a race. Here it would look like an attack of its own.
        sound({ ...s, engine: s.engine && { ...s.engine, sub: null, top: null }, kick: 0, snare: 0, hat: 0, bass: null, arp: null, chord: null, groove: null }, due);
      };
      transport.stop();
      transport.position = 0;
      transport.start(0);
      let was = true;
      transport.scheduleRepeat((time) => {
        const gas = (time * 0.73) % 1 < 0.6;
        if (gas !== was) music.press(gas ? "accel" : "brake");
        was = gas;
        const speed = 0.5 + 0.45 * Math.sin(time * 1.31);
        music.steer({ scene: "run", speed, drift: 0, overdrive: false, lap: 1, laps: 3 }, false);
        // The last bar is a pause, which has to be silent.
        music.hum = { speed, throttle: gas ? 1 : 0, brake: gas ? 0 : 1, drifting: false, tier: 0, boost: 0, airborne: false, draft: 0, still: time >= (BARS - 1) * 16 * sixteenth - 0.02 };
      }, 1 / 60);
      for (const n of music.all) if (n.ready) await n.ready;
    },
    BARS * 16 * sixteenth,
    1,
    RATE,
  );
  const x = buffer.getChannelData(0);
  const power = (from, to) => {
    const [a, b] = [Math.round(from * RATE), Math.min(x.length, Math.round(to * RATE))];
    let sum = 0;
    for (let i = a; i < b; i++) sum += x[i] * x[i];
    return sum / Math.max(1, b - a);
  };
  const db = (v) => Math.round(100 * Math.log10(v + 1e-12)) / 10;
  const mean = (list) => list.reduce((p, c) => p + c, 0) / Math.max(1, list.length);
  const starts = asked.map((n) => ({ ...n, step: Math.round(n.due / sixteenth) }));
  const covered = new Set(starts.flatMap((n) => Array.from({ length: n.length }, (_, k) => n.step + k)));
  const running = (BARS - 1) * 16;

  // The moment each note that follows a rest can first be heard, in milliseconds after its line of the grid.
  const onsets = starts
    .filter((n) => n.step > 0 && !covered.has(n.step - 1))
    .map((n) => {
      const from = Math.round((n.step * sixteenth - 0.02) * RATE);
      const cut = x.subarray(from, from + Math.round((0.02 + sixteenth * 0.8) * RATE));
      const top = cut.reduce((p, c) => Math.max(p, Math.abs(c)), 0);
      return (cut.findIndex((v) => Math.abs(v) > top * 0.2) / RATE - 0.02) * 1000;
    });
  // The pitch of the saw and pulse, from how long the wave takes to repeat, within half an octave of what was asked for.
  const wrong = starts.map((n) => {
    const from = Math.round((n.due + 0.006) * RATE);
    const size = Math.round((n.length * sixteenth * 0.8 - 0.006) * RATE);
    let best = [-1, 0];
    for (let off = -6; off <= 6; off += 0.1) {
      const lag = Math.round(RATE / (440 * 2 ** ((n.midi + off - 69) / 12)));
      let [ab, aa, bb] = [0, 0, 0];
      for (let i = from; i < from + size - lag; i++) {
        ab += x[i] * x[i + lag];
        aa += x[i] * x[i];
        bb += x[i + lag] * x[i + lag];
      }
      const like = ab / Math.sqrt(aa * bb + 1e-12);
      if (like > best[0]) best = [like, off];
    }
    return Math.abs(best[1]);
  });
  const rests = Array.from({ length: running }, (_, i) => i).filter((i) => !covered.has(i));
  return {
    bpm: tune.bpm,
    notes: starts.length,
    pitches: new Set(starts.map((n) => n.midi)).size,
    inChord: starts.every((n) => [0, 2, 4].some((d) => (n.midi - tune.root - tune.scale[(tune.chords[Math.floor(n.step / 16) % tune.chords.length] + d) % tune.scale.length]) % 12 === 0)),
    offGrid: Math.round(Math.max(...starts.map((n) => Math.abs(n.due - n.step * sixteenth))) * 1e6) / 1e3,
    onset: [Math.min(...onsets), Math.max(...onsets)].map((v) => Math.round(v * 10) / 10),
    inTune: Math.round((wrong.filter((w) => w < 0.5).length / wrong.length) * 100) / 100,
    rest: db(mean(rests.map((i) => power((i + 0.5) * sixteenth, (i + 0.95) * sixteenth))) / mean(starts.map((n) => power(n.due, n.due + sixteenth * 0.5)))),
    pause: db(power((running + 8) * sixteenth, (running + 16) * sixteenth)),
  };
}

/**
 * Runs in the page. Renders direct foley for engine surges, firing, hitting an opponent, and item pickups,
 * then captures them into a live session and verifies they replay audibly in the next loop cycle with no new input.
 */
async function loopReplay({ circuit }) {
  const { Tone, Desk, Foley, Music, CIRCUITS, ACTS, tuneOf, LiveSession } = await import("/@offline-kit");
  const tune = tuneOf(CIRCUITS[circuit], CIRCUITS[circuit].seed);
  const bar = 240 / tune.bpm;
  const meas = (buffer) => {
    const [l, r] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    let [peak, broken, sum] = [0, 0, 0];
    for (let i = 0; i < l.length; i++) {
      const v = (l[i] + r[i]) / 2;
      if (!Number.isFinite(v)) broken++;
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      sum += v * v;
    }
    const db = (x) => Math.round(100 * Math.log10(x + 1e-12)) / 10;
    return { peak: Math.round(peak * 1000) / 1000, peakDb: db(peak * peak), rmsDb: db(sum / Math.max(1, l.length)), broken };
  };
  const foley = {};
  for (const [id, gain] of [["accel", 0.9], ["brake", 0.85], ["shot", 0.95], ["hit", 0.95], ["crystal", 1], ["pad", 1], ["gate", 1]]) {
    const buf = await Tone.Offline(
      async ({ transport }) => {
        const desk = new Desk();
        desk.knob.gain.setValueAtTime(0.96, 0);
        const f = new Foley(desk.input);
        f.tune(tune);
        transport.stop();
        transport.position = 0;
        transport.start(0);
        f.play(id, gain, 0, 1, 0);
      },
      0.5,
      2,
      44100,
    );
    foley[id] = meas(buf);
  }
  const session = new LiveSession(tune);
  session.looper.capture("accel", 0, 0.85);
  session.update(1 / 60, 1, { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge: 0 });
  session.act(ACTS.shot, 0.8);
  session.update(1 / 60, 1.5, { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge: 0 });
  session.act(ACTS.hit, 0.95);
  session.update(1 / 60, 2.5, { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge: 0 });
  session.act(ACTS.crystal, 0.85);
  session.update(1 / 60, 3.5, { throttle: 1, brake: 0, drifting: false, engine: 0.9, chain: 0, gauge: 0 });
  session.act(ACTS.pad, 0.85);
  session.looper.capture("brake", 5, 0.85);
  // Advance past the first 2-bar cycle with no new input; render only the loop voice in cycle 2.
  session.looper.advance(8);
  const replayed = [];
  const loopBuf = await Tone.Offline(
    async ({ transport }) => {
      const desk = new Desk();
      desk.knob.gain.setValueAtTime(0.96, 0);
      const music = new Music(tune, desk.input);
      music.session = session;
      const sound = music.sound.bind(music);
      music.play = (s, due) => {
        if (s.groove?.loop) replayed.push(s.groove.loop.action);
        sound({ ...s, kick: 0, snare: 0, hat: 0, bass: null, arp: null, chord: null, engine: null, groove: s.groove ? { ...s.groove, roll: { hits: 0, strength: 0 }, sub: null } : null }, due);
      };
      transport.stop();
      transport.position = 0;
      transport.start(0);
      for (const n of music.all) if (n.ready) await n.ready;
    },
    2 * bar,
    2,
    44100,
  );
  return { foley, replay: { ...meas(loopBuf), actions: [...new Set(replayed)] } };
}

const results = {};
try {
  const one = async (circuit) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    page.on("pageerror", (e) => say("no errors", false, String(e)));
    await page.goto(`${kit.base}/@offline-kit`);
    const plain = await page.evaluate(take, { circuit, playing: false });
    const parked = await page.evaluate(take, { circuit, playing: false, parked: true });
    const played = await page.evaluate(take, { circuit, playing: true });
    await ctx.close();
    results[circuit] = { parked, plain, played };
    const mean = (xs) => xs.reduce((p, c) => p + c, 0) / xs.length;
    const adds = [mean(plain.all) - mean(parked.all), mean(plain.low) - mean(parked.low)].map((v) => Math.round(v * 10) / 10);
    say(`${circuit}: the engine is heard in the band, most of all at the bottom, and does not drown it`, adds[0] > 1 && adds[1] > 2 && adds[0] < 6, { whole: adds[0], low: adds[1] });
    say(`${circuit}: nothing broken, clipped or silent`, [plain, played].every((t) => t.broken === 0 && t.clicks === 0 && t.peak < 1 && Math.min(...t.all.slice(1)) > -40), { plain: plain.peak, played: played.peak });
    const lift = mean(played.low.slice(9, 11)) - mean(played.low.slice(6, 9));
    say(`${circuit}: the drop is heavier below 90 Hz than the build`, played.fired && lift > 2, { lift: Math.round(lift * 10) / 10, build: Math.round(played.build * 100) / 100 });
    const over = mean(played.all.slice(2, 7)) - mean(plain.all.slice(2, 7));
    say(`${circuit}: the player's loop sits under the band`, Math.abs(over) < 3, { change: Math.round(over * 10) / 10 });
  };
  const part = async (circuit, seed) => {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${kit.base}/@offline-kit`);
    const heard = await page.evaluate(engine, { circuit, seed });
    await ctx.close();
    results[`${circuit} engine, ${seed ?? "own"} seed`] = heard;
    say(`${circuit}, ${seed ?? "own"} seed: the engine alone keeps to the grid and the chord, and rests`, heard.notes > 20 && heard.pitches > 3 && heard.inChord && heard.offGrid < 0.1 && heard.onset[0] > -1 && heard.onset[1] < 15 && heard.inTune > 0.9 && heard.rest < -12 && heard.pause < -60, heard);
  };
  for (const seed of [undefined, 4242]) await Promise.all(["canyon", "mirage", "astral"].map((c) => part(c, seed)));
  await Promise.all(["canyon", "mirage", "astral"].map(one));
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on("pageerror", (e) => say("no errors", false, String(e)));
  await page.goto(`${kit.base}/@offline-kit`);
  const replay = await page.evaluate(loopReplay, { circuit: "canyon" });
  await ctx.close();
  results.loopReplay = replay;
  const foleyOk = Object.values(replay.foley).every((f) => f.broken === 0 && f.peak < 1 && f.peakDb > -18);
  const expected = ["accel", "brake", "shoot", "hit", "pickup", "boost"];
  const replayOk = replay.replay.broken === 0 && replay.replay.peak < 1 && replay.replay.peakDb > -16 && expected.every((a) => replay.replay.actions.includes(a));
  say("canyon: engine, shot, hit and pickup foley are clearly audible without clipping", foleyOk, Object.fromEntries(Object.entries(replay.foley).map(([k, v]) => [k, v.peakDb])));
  say("canyon: captured engine, shot, hit and pickup actions replay audibly in the next loop cycle", replayOk, replay.replay);
  await writeFile(path.resolve(import.meta.dirname, "../artifacts/listen.json"), `${JSON.stringify(results, null, 2)}\n`);
} finally {
  await browser.close();
  await kit.stop();
}
process.exitCode = bad ? 1 : 0;
