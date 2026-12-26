// Films the shots of media/prism-overdrive-intro.mp4 from the production build, or takes the README stills.
// The clock is stepped one frame at a time, so every shot runs at exact 60 fps regardless of GPU frame time.
// Every shot records its live adaptive audio telemetry (mood, hum, dim, SFX) into sounds.json for scripts/cut.mjs.
//
// Usage:
//   QA_GPU=1 pnpm --filter prism-overdrive film          films all 11 intro shots and cuts media/prism-overdrive-intro.mp4
//   QA_GPU=1 node scripts/film.mjs open,canyon_drift     re-films specific shots only
//   FILM_DRAFT=1 QA_GPU=1 node scripts/film.mjs          fast 640x360 preview pass (every 15th frame)
//   QA_GPU=1 node scripts/film.mjs stills                takes the six README stills into artifacts/media/
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve } from "./lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const art = path.join(root, "artifacts");
const out = path.join(art, "tmp/film");
const stillsDir = path.join(art, "media");

const arg = process.argv[2];
const mode = arg === "stills" ? "stills" : "film";
const only = mode === "film" && arg && arg !== "film" ? arg.split(",") : null;

const draft = !!process.env.FILM_DRAFT;
const FPS = 60;
const EVERY = draft ? 15 : 1;
const [width, height] = draft ? [640, 360] : [1920, 1080];

/** README stills: circuit, comfort, seconds into the race, name. */
const STILLS = [
  ["canyon", "full", 42.86, "canyon-warp"],
  ["canyon", "balanced", 8.63, "canyon-pack"],
  ["mirage", "full", 58.66, "mirage-ring"],
  ["mirage", "balanced", 11.26, "mirage-causeway"],
  ["astral", "full", 16.53, "astral-loop"],
  ["astral", "full", 58.66, "astral-crimson"],
];

/**
 * Bar-aligned shot list (total 4,636 frames = 77.27 s at 60 fps).
 * Three continuous music stems (Canyon 132 BPM = 15 bars, Mirage 124 BPM = 9 bars, Astral 140 BPM = 19 bars)
 * keep every camera cut locked to a downbeat while each circuit plays its authentic scale, BPM, groove, and acid line.
 */
const PLAN = [
  { id: "open", circuit: "canyon", craft: "halcyon", stem: "canyon", bpm: 132, seed: 1968, frames: 327, stemFrame: 0 },
  { id: "grid", circuit: "canyon", craft: "halcyon", stem: "canyon", bpm: 132, seed: 1968, frames: 218, stemFrame: 327 },
  { id: "canyon_pack", circuit: "canyon", craft: "halcyon", stem: "canyon", bpm: 132, seed: 1968, frames: 436, stemFrame: 545 },
  { id: "canyon_drift", circuit: "canyon", craft: "morpho", stem: "canyon", bpm: 132, seed: 1968, frames: 655, stemFrame: 981 },
  { id: "mirage_skim", circuit: "mirage", craft: "quicksilver", stem: "mirage", bpm: 124, seed: 1973, frames: 465, stemFrame: 0 },
  { id: "mirage_rings", circuit: "mirage", craft: "quicksilver", stem: "mirage", bpm: 124, seed: 1973, frames: 581, stemFrame: 465 },
  { id: "astral_corkscrew", circuit: "astral", craft: "morpho", stem: "astral", bpm: 140, seed: 2001, frames: 514, stemFrame: 0 },
  { id: "astral_shatter", circuit: "astral", craft: "morpho", stem: "astral", bpm: 140, seed: 2001, frames: 309, stemFrame: 514 },
  { id: "astral_overdrive", circuit: "astral", craft: "morpho", stem: "astral", bpm: 140, seed: 2001, frames: 411, stemFrame: 823 },
  { id: "finale_finish", circuit: "astral", craft: "halcyon", stem: "astral", bpm: 140, seed: 2001, frames: 360, stemFrame: 1234 },
  { id: "finale_title", circuit: "canyon", craft: "halcyon", stem: "astral", bpm: 140, seed: 2001, frames: 360, stemFrame: 1594 },
];

/** Film crew injected into the page: camera lens override, overlays, audio telemetry recorder, and beat clock sync. */
function installCrew(fps) {
  const h = window.__GAME_TEST_HOOKS__;
  const { app } = h;
  const NS = "http://www.w3.org/2000/svg";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => {
    const x = clamp(t, 0, 1);
    return x * x * (3 - 2 * x);
  };
  const lerp = (a, b, t) => a + (b - a) * t;
  const lerp3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

  // ---- Clean title card & circuit badge overlays (DOM API only, no innerHTML) ----
  const style = document.createElement("style");
  style.textContent = `
    #film-card {
      position: fixed; inset: 0; pointer-events: none; z-index: 9990;
      display: grid; place-content: center; justify-items: center; gap: 18px;
      opacity: 0;
    }
    #film-card .film-veil {
      position: fixed; inset: 0; z-index: -1;
      background: radial-gradient(ellipse 68% 54% at 50% 48%, rgba(13, 10, 20, 0.72) 0%, rgba(13, 10, 20, 0.28) 58%, rgba(13, 10, 20, 0.0) 100%);
      opacity: 0;
    }
    #film-card svg {
      width: min(62vw, 1120px); height: auto; display: block;
      filter: drop-shadow(0 12px 36px rgba(13, 10, 20, 0.75));
    }
    #film-card svg text {
      font-family: var(--display); font-weight: 900;
    }
    #film-card .film-sub {
      font: 700 clamp(14px, 2.1vw, 28px)/1.2 var(--text);
      letter-spacing: 0.28em; text-transform: uppercase;
      color: var(--paper);
      text-shadow: 0 2px 14px rgba(13, 10, 20, 0.9), 0 0 24px rgba(13, 10, 20, 0.65);
      opacity: 0;
    }
    #film-badge {
      position: fixed; left: 32px; bottom: 104px; pointer-events: none; z-index: 9980;
      display: flex; align-items: baseline; gap: 14px;
      padding: 8px 18px 8px 14px;
      background: rgba(13, 10, 20, 0.72);
      border-left: 5px solid var(--rail);
      box-shadow: -5px 0 0 var(--ink), -9px 0 0 var(--accent), 0 8px 28px rgba(0, 0, 0, 0.45);
      border-radius: 0 6px 6px 0;
      opacity: 0;
      transform: translateX(-18px);
    }
    #film-badge strong {
      font: 800 22px/1.1 var(--display); letter-spacing: 0.06em; color: var(--paper);
      text-transform: uppercase;
    }
    #film-badge span {
      font: 700 18px/1.1 var(--text); letter-spacing: 0.14em; color: var(--sun);
      text-transform: uppercase;
    }
  `;
  document.head.append(style);

  const card = document.createElement("div");
  card.id = "film-card";
  const cardVeil = document.createElement("div");
  cardVeil.className = "film-veil";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 560 196");
  svg.setAttribute("aria-hidden", "true");
  const ECHO = [
    [46, "var(--accent)"],
    [40, "var(--ink)"],
    [32, "var(--rail)"],
    [26, "var(--ink)"],
    [18, "var(--sun)"],
    [11, "var(--ink)"],
  ];
  const LINES = [
    ["PRISM", 84, 400],
    ["OVERDRIVE", 158, 500],
  ];
  const addWords = (attrs) => {
    for (const [text, y, length] of LINES) {
      const t = document.createElementNS(NS, "text");
      t.setAttribute("x", "27");
      t.setAttribute("y", String(y));
      t.setAttribute("textLength", String(length));
      t.setAttribute("lengthAdjust", "spacingAndGlyphs");
      t.setAttribute("font-size", "68");
      for (const [k, v] of Object.entries(attrs)) t.setAttribute(k, String(v));
      t.textContent = text;
      svg.append(t);
    }
  };
  for (const [w, col] of ECHO) addWords({ fill: "none", stroke: col, "stroke-width": w, "stroke-linejoin": "round" });
  addWords({ fill: "var(--paper)" });
  const sub = document.createElement("p");
  sub.className = "film-sub";
  sub.textContent = "DRIFT TO CHARGE  ·  SHATTER THE LIGHT";
  card.append(cardVeil, svg, sub);
  document.body.append(card);

  const badge = document.createElement("div");
  badge.id = "film-badge";
  const badgeName = document.createElement("strong");
  const badgeMeta = document.createElement("span");
  badge.append(badgeName, badgeMeta);
  document.body.append(badge);

  // Sync CSS palette variables from #ui onto our overlays so the echo wordmark breathes with the road.
  const syncInks = () => {
    const ui = document.getElementById("ui");
    if (!ui) return;
    card.style.cssText = `${ui.style.cssText};opacity:${card.dataset.op ?? "0"};transform:scale(${card.dataset.sc ?? "1"})`;
    badge.style.cssText = `${ui.style.cssText};opacity:${badge.dataset.op ?? "0"};transform:translateX(${badge.dataset.tx ?? "-18"}px)`;
  };

  // ---- Audio telemetry tap (keeps visual beat engine running in exact lockstep) ----
  const film = {
    fps,
    frame: 0,
    recording: false,
    muteSfx: false,
    track: [],
    sfx: [],
    lens: null,
    each: null,
    pilot: null,
    audioOverride: null,
    hudOpacity: 1,
    allowResults: false,
    clamp,
    smooth,
    lerp,
    lerp3,
  };

  const origSound = app.audio.sound.bind(app.audio);
  app.audio.sound = (id, gain = 1, pan = 0, pitch = 1) => {
    // "drop" is made again from the rest when the soundtrack is rendered.
    if (id === "drop") return origSound(id, gain, pan, pitch);
    if (film.recording && !film.muteSfx) film.sfx.push({ f: film.frame, id, gain: +gain.toFixed(3), pan: +pan.toFixed(3), pitch: +pitch.toFixed(3) });
    return origSound(id, gain, pan, pitch);
  };

  const origUpdate = app.audio.update.bind(app.audio);
  app.audio.update = (dt, hum) => {
    let mood = { ...app.audio.mood };
    let dim = app.audio.dim;
    let hState = { ...hum };
    let shadeHz = null;
    let muteDrums = false;
    if (film.audioOverride) {
      const ov = film.audioOverride(film.frame / fps, film.frame, mood, hState);
      if (ov) {
        if (ov.mood) mood = { ...mood, ...ov.mood };
        if (ov.dim !== undefined) dim = ov.dim;
        if (ov.hum) hState = { ...hState, ...ov.hum };
        if (ov.shadeHz !== undefined) shadeHz = ov.shadeHz;
        if (ov.muteDrums !== undefined) muteDrums = ov.muteDrums;
      }
      app.audio.mood = mood;
      app.audio.dim = dim;
    }
    if (film.recording) {
      film.track.push({
        f: film.frame,
        mood: {
          scene: mood.scene,
          speed: +clamp(mood.speed, 0, 1).toFixed(3),
          drift: +clamp(mood.drift, 0, 4).toFixed(3),
          overdrive: !!mood.overdrive,
          lap: mood.lap,
          laps: mood.laps,
        },
        dim: !!dim,
        ...(shadeHz !== null ? { shadeHz: Math.round(shadeHz) } : {}),
        ...(muteDrums ? { muteDrums: true } : {}),
        hum: {
          speed: +clamp(hState.speed, 0, 1.5).toFixed(3),
          throttle: +clamp(hState.throttle, 0, 1).toFixed(3),
          brake: +clamp(app.race.player.controls.brake, 0, 1).toFixed(3),
          gauge: +clamp(app.race.player.gauge, 0, 1).toFixed(3),
          drifting: !!hState.drifting,
          tier: hState.tier | 0,
          boost: +clamp(hState.boost, 0, 1).toFixed(3),
          airborne: !!hState.airborne,
          draft: +clamp(hState.draft, 0, 1).toFixed(3),
          still: !!hState.still,
        },
      });
    }
    return origUpdate(dt, hState);
  };

  // ---- Camera lens override hook (re-attached whenever a new View is created) ----
  const hookRig = () => {
    const rig = app.view?.rig;
    if (!rig || rig.__filmHooked) return;
    rig.__filmHooked = true;
    const orig = rig.update.bind(rig);
    rig.update = (camera, centre, track, craft, at, levels, comfort, dt) => {
      orig(camera, centre, track, craft, at, levels, comfort, dt);
      if (!film.lens) return;
      const spec = film.lens(film.frame / fps, { track, craft, at, camera });
      if (!spec) return;
      const k = spec.blend === undefined ? 1 : smooth(spec.blend);
      if (k <= 0.001) return;
      const prevPos = camera.position.clone();
      const prevQuat = camera.quaternion.clone();
      const prevFov = camera.fov;
      camera.position.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      if (spec.up) camera.up.set(spec.up[0], spec.up[1], spec.up[2]);
      else camera.up.set(0, 1, 0);
      camera.lookAt(spec.look[0], spec.look[1], spec.look[2]);
      const targetQuat = camera.quaternion.clone();
      const targetPos = camera.position.clone();
      const targetFov = spec.fov ?? 60;
      if (k < 0.999) {
        camera.position.copy(prevPos).lerp(targetPos, k);
        camera.quaternion.copy(prevQuat).slerp(targetQuat, k);
        camera.fov = lerp(prevFov, targetFov, k);
      } else {
        camera.fov = targetFov;
      }
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      if (spec.centre) centre.set(lerp(centre.x, spec.centre[0], k), lerp(centre.y, spec.centre[1], k));
      else if (k > 0.5) centre.set(0.5, 0.5);
    };
  };

  Object.assign(film, {
    hookRig,
    card(opacity, { scale = 1, veil = 0, subOpacity = 0, subtitle } = {}) {
      card.dataset.op = String(clamp(opacity, 0, 1));
      card.dataset.sc = String(scale);
      cardVeil.style.opacity = String(clamp(veil, 0, 1));
      sub.style.opacity = String(clamp(subOpacity, 0, 1));
      if (subtitle !== undefined) sub.textContent = subtitle;
    },
    badge(title, meta, opacity) {
      badgeName.textContent = title;
      badgeMeta.textContent = meta;
      const op = clamp(opacity, 0, 1);
      badge.dataset.op = String(op);
      badge.dataset.tx = String(lerp(-18, 0, smooth(op)));
    },
    hud(opacity) {
      film.hudOpacity = clamp(opacity, 0, 1);
      if (app.hud) app.hud.root.style.opacity = String(film.hudOpacity);
    },
    clearVeil() {
      const v = document.getElementById("veil");
      if (v) {
        v.classList.remove("on");
        v.style.opacity = "0";
      }
      for (const a of document.getAnimations()) {
        if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
      }
    },
    resetOverlays() {
      film.lens = null;
      film.each = null;
      film.pilot = null;
      film.audioOverride = null;
      film.muteSfx = false;
      film.allowResults = false;
      film.card(0, { scale: 1, veil: 0, subOpacity: 0 });
      film.badge("", "", 0);
      film.hud(1);
      syncInks();
    },
    async beginRace(circuit, craft, comfort = "full", stemSeconds = 0) {
      film.recording = false;
      film.resetOverlays();
      app.known.add("drift");
      app.known.add("overdrive");
      await h.enter(circuit, "", craft);
      h.comfort(comfort);
      h.race(true);
      film.hookRig();
      film.clearVeil();
      app.audio.clock = stemSeconds;
      const race = app.race;
      const origPilots = race.sys.pilots.tick.bind(race.sys.pilots);
      race.sys.pilots.tick = (dt) => {
        origPilots(dt);
        if (film.pilot) film.pilot(film.frame / film.fps, dt, race);
      };
      return race;
    },
    startRecording(stemSeconds) {
      film.frame = 0;
      film.track = [];
      film.sfx = [];
      app.audio.clock = stemSeconds;
      // The loop on screen keeps time with the soundtrack that will be laid under it.
      app.race.sys.looping.hear(app.audio.beats);
      film.recording = true;
    },
    tick(drawn) {
      if (film.each) film.each(film.frame / fps, film.frame);
      if (!film.allowResults && app.race?.phase === "over") app.home = 0;
      for (const a of document.getAnimations()) {
        if (a.playState === "running") a.pause();
        a.currentTime = Number(a.currentTime ?? 0) + 1000 / fps;
      }
      h.step(1 / fps, drawn);
      if (app.hud) app.hud.root.style.opacity = String(film.hudOpacity);
      syncInks();
      film.frame++;
    },
    /** Place camera on track coordinates (s, x, y) looking at (ls, lx, ly). */
    trackShot(track, pos, look, fov = 58, blend = 1) {
      const a = track.place(pos[0], pos[1], pos[2]);
      const b = track.place(look[0], look[1], look[2]);
      return { pos: a.p, look: b.p, up: a.u, fov, blend };
    },
  });

  window.film = film;
}

/**
 * Each shot function sets up its live RTX 4090 scene on the production build and installs per-frame
 * choreography (`film.each`, `film.lens`, `film.audioOverride`).
 */
const SCENES = {
  // ---- ACT I: OPENING HOOK (0.00s -> 9.09s, 5 bars @ 132 BPM) ----
  open: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", 0);
    // Keep everyone hovering on the reflective starting grid throughout the 5.45s cinematic reveal.
    race.time = -9.2;
    h.step(0.6, false);
    race.time = -9.0;
    film.hud(0);
    film.muteSfx = true;
    const s0 = race.player.s;
    const x0 = race.player.pose.x;
    film.lens = (t, { track }) => {
      const u = film.smooth(t / 5.45);
      // Sweep low beside the iridescent tri-hull craft across the rival pack and lift toward the crystal arches & aurora.
      const camS = film.lerp(s0 + 17, s0 - 11, u);
      const camX = film.lerp(x0 - 6.8, x0 + 6.4, u);
      const camY = film.lerp(1.55, 3.6, u) + Math.sin(u * Math.PI) * 0.6;
      const lookS = film.lerp(s0 + 2, s0 + 48, u);
      const lookX = film.lerp(x0 + 1.2, 0, u);
      const lookY = film.lerp(1.3, 6.2, u);
      return film.trackShot(track, [camS, camX, camY], [lookS, lookX, lookY], film.lerp(52, 66, u), 1);
    };
    film.each = (t) => {
      // Subtle translucent echo-lettering tease over the aurora sky, dissolving cleanly before the countdown.
      const fadeIn = film.smooth((t - 0.9) / 0.75);
      const fadeOut = 1 - film.smooth((t - 3.5) / 0.8);
      const op = Math.min(fadeIn, fadeOut) * 0.9;
      film.card(op, { scale: film.lerp(0.94, 1.02, film.clamp((t - 0.9) / 3.4, 0, 1)), veil: op * 0.35, subOpacity: 0 });
    };
    // Adaptive opening audio: muffled warm pads & arp sweeping smoothly open into acid synth tension.
    film.audioOverride = (t) => {
      const u = film.smooth(t / 5.1);
      return {
        mood: { scene: "title", speed: film.lerp(0.15, 0.52, u), drift: film.lerp(0, 1.2, u), overdrive: false, lap: 0, laps: 3 },
        dim: false,
        shadeHz: 340 * 2 ** (u * 5.7),
        hum: { speed: film.lerp(0.08, 0.22, u), throttle: film.lerp(0.1, 0.35, u), still: t < 0.8 },
      };
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  grid: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Align 3-2-1-GO so GO hits at t = 3.05s, giving 0.58s of blazing full-pack thruster ignition before canyon_pack.
    race.time = -3.05;
    h.step(0.02, false);
    race.time = -3.05;
    film.hud(0);
    const s0 = race.player.s;
    const x0 = race.player.pose.x;
    film.lens = (t, { track }) => {
      const u = film.smooth(t / 2.6);
      const blend = 1 - film.smooth((t - 1.65) / 1.05);
      if (blend <= 0.001) return null;
      return film.trackShot(
        track,
        [film.lerp(s0 - 11.5, s0 - 7.8, u), film.lerp(x0 + 6.2, x0, u), film.lerp(3.4, 2.5, u)],
        [film.lerp(s0 + 38, s0 + 18, u), film.lerp(0, x0, u), film.lerp(4.4, 1.2, u)],
        film.lerp(66, 76, u),
        blend,
      );
    };
    film.each = (t) => {
      film.hud(film.smooth((t - 0.15) / 0.65));
    };
    // Adaptive pre-drop tension: kick drops out on grid, long 303 bass swells & hover engine revs up into the GO drop!
    film.audioOverride = (t, _f, mood, hum) => {
      if (race.phase === "grid") {
        const u = film.smooth(t / 3.05);
        return {
          mood: { ...mood, scene: "grid", speed: film.lerp(0.35, 0.9, u), drift: film.lerp(0.5, 2.8, u) },
          hum: { ...hum, speed: film.lerp(0.2, 0.58, u), throttle: film.lerp(0.35, 1.0, u), still: false },
        };
      }
      return { mood: { ...mood, scene: "run", speed: Math.max(mood.speed, 0.72) }, hum: { ...hum, still: false } };
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  // ---- ACT II: CHROMATIC CANYON (9.09s -> 27.27s, 10 bars @ 132 BPM) ----
  canyon_pack: async (h, film, meta) => {
    await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Continue seamlessly right off the starting launch into the full 7-craft pack battle under the canyon arches & Warp Ring #1!
    h.until((a) => a.race.time >= 0.58, 12);
    h.step(0.05, true);
    film.each = (t) => {
      const bIn = film.smooth((t - 0.35) / 0.45);
      const bOut = 1 - film.smooth((t - 2.65) / 0.55);
      film.badge("Chromatic Canyon", "132 BPM", Math.min(bIn, bOut));
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  canyon_drift: async (h, film, meta) => {
    await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Fast-forward into Lap 2 (hue-shifted canyon!) approaching the long sweeping canyon bend into Ramp 722 & Warp Ring 777.
    h.until((a) => a.race.player.lap >= 1 && a.race.player.s >= 490 && a.race.player.s < 560, 65);
    h.step(0.05, true);
    let stage = "wait";
    let driftDir = -1;
    let holdSince = 0;
    // Hook right after Pilots.tick (and before Driving.tick) so Morpho holds ONE unbroken chromatic sweep
    // through Cyan (1) -> Magenta (2) -> Solar Gold (3) -> Prismatic (4), then explodes into Prismatic boost!
    film.pilot = (t, _dt, r) => {
      if (!film.recording) return;
      const track = r.world.track;
      const c = r.player;
      if (stage === "wait" && t >= 0.35 && !c.airborne && c.ahead > 42) {
        stage = "drift";
        holdSince = t;
        const bend = track.sample(track.bend, c.s + 26);
        driftDir = Math.sign(bend) || -1;
        c.controls.throttle = 1;
        c.controls.brake = 0;
        c.controls.drift = true;
        c.controls.steer = driftDir * 0.85;
      } else if (stage === "drift") {
        const road = track.sample(track.bend, c.s) * Math.max(12, c.ahead);
        const targetX = -driftDir * 2.0;
        const nose = film.clamp((targetX - c.pose.x) * 0.06, -0.45, 0.45) + road / 2.6;
        const turn = (nose - c.pose.yaw) * 4.8 + road * 0.15;
        c.controls.throttle = 1;
        c.controls.brake = 0;
        c.controls.overdrive = false;
        if (!c.drift.on) {
          c.controls.drift = true;
          c.controls.steer = driftDir * 0.8;
        } else if (c.drift.tier < 4 && t - holdSince < 4.4) {
          // Hold clean sideways sweep across all 4 drift tiers (Cyan -> Magenta -> Solar Gold -> Prismatic).
          c.drift.charge += 0.0055;
          c.controls.drift = true;
          c.controls.steer = film.clamp((turn / c.def.driftTurn - c.drift.dir * 0.55) / 0.65, -0.82, 1);
        } else {
          // Release Tier 4 PRISMATIC BOOST right toward Ramp 722 & Warp Ring 777!
          c.controls.drift = false;
          stage = "done";
        }
      }
    };
    film.each = (t) => {
      // Brief energetic Hood cam flash after Warp Ring landing to showcase speed and canyon strata.
      if (t >= 8.2 && t < 9.6 && h.app.view.rig.id !== "hood") {
        h.app.view.rig.id = "hood";
        h.app.view.rig.cut();
      } else if (t >= 9.6 && h.app.view.rig.id !== "chase") {
        h.app.view.rig.id = "chase";
        h.app.view.rig.cut();
      }
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  // ---- ACT III: LIQUID MIRAGE (27.27s -> 44.69s, 9 bars @ 124 BPM) ----
  mirage_skim: async (h, film, meta) => {
    await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Advance Quicksilver onto the lowest water-skimming causeway (s = 540..900, y dips to 4.2m above the mercury sea!).
    h.until((a) => a.race.player.s >= 530 && a.race.player.s < 620, 30);
    h.step(0.05, true);
    film.lens = (t, { track, at }) => {
      // Glide cleanly beside and slightly behind chrome Quicksilver with the shimmering Gerstner mercury waves & lotus crystals gleaming beside the causeway!
      const blend = 1 - film.smooth((t - 2.6) / 1.15);
      if (blend <= 0.001) return null;
      const u = film.smooth(t / 3.4);
      const sideX = film.lerp(7.8, 1.8, u);
      const camY = film.lerp(3.6, 2.7, u);
      const back = film.lerp(6.4, 7.6, u);
      return film.trackShot(track, [at.s - back, at.x + sideX, camY], [at.s + 14, at.x - 1.2, at.y + 0.7], film.lerp(60, 76, u), blend);
    };
    film.each = (t) => {
      const bIn = film.smooth((t - 0.35) / 0.45);
      const bOut = 1 - film.smooth((t - 2.75) / 0.55);
      film.badge("Liquid Mirage", "124 BPM", Math.min(bIn, bOut));
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  mirage_rings: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    const { player } = race;
    // Start right before Ramp 386 -> Warp Ring 441 -> low mercury sea causeway (y=4.2m) -> Ramp 854 -> Warp Ring 909!
    h.until((a) => a.race.player.s >= 270 && a.race.player.s < 340, 25);
    h.step(0.05, true);
    film.each = (t) => {
      // Keep Quicksilver flying hot so both Warp Ring #1 (s=441) and Warp Ring #2 (s=909) hit with huge aerial flair.
      if (player.s > 340 && player.s < 460 && player.ahead < 98) player.kick(0.9, 14);
      if (player.s > 790 && player.s < 930 && player.ahead < 104) player.kick(1.2, 18);
      // Clean HUD + dramatic skyward momentum across the twin rings.
      if (t > 6.6 && player.gauge > 0.4 && player.overdrive <= 0) player.controls.overdrive = true;
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  // ---- ACT IV: ASTRAL MOBIUS (44.69s -> 65.26s, 12 bars @ 140 BPM) ----
  astral_corkscrew: async (h, film, meta) => {
    await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Approach the full 360-degree inverted corkscrew (s = 2150..2400, upY = -0.96!) with fractured moons & aurora tunnels!
    h.until((a) => a.race.player.s >= 1980 && a.race.player.s < 2060, 45);
    h.step(0.05, true);
    film.each = (t) => {
      const bIn = film.smooth((t - 0.35) / 0.45);
      const bOut = 1 - film.smooth((t - 2.6) / 0.55);
      film.badge("Astral Mobius", "140 BPM", Math.min(bIn, bOut));
      // Beat-synced 1-bar Hood cam flash right through the steepest upside-down corkscrew inversion!
      if (t >= 3.43 && t < 5.14 && h.app.view.rig.id !== "hood") {
        h.app.view.rig.id = "hood";
        h.app.view.rig.cut();
      } else if (t >= 5.14 && h.app.view.rig.id !== "chase") {
        h.app.view.rig.id = "chase";
        h.app.view.rig.cut();
      }
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  astral_shatter: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    const { player } = race;
    const track = race.world.track;
    // Tell Yuka's autopilot to plan the inside shortcut on Lap 0 and hold right-edge approach early (from s=2600)
    // so Morpho clears the s=2885 lane check and rockets straight through the glass barrier (s=2963) + 6 crystals (3035..3085)!
    const pilot = race.sys.pilots.list[0];
    pilot.short.fill(true);
    const fresh = race.sys.pilots.plan(pilot.way, pilot.short, 0);
    const applyShortcut = () => {
      pilot.short[0] = true;
      pilot.points.forEach((w, i) => {
        if (!fresh[i]) return;
        const ws = track.wrap(w.z);
        w.x = ws >= 2580 && ws <= 2905 ? track.half - 2.2 : fresh[i].x;
      });
    };
    applyShortcut();
    // Keep rivals on the main road on Lap 0 so the glass barrier & all 6 prism crystals stay 100% intact for Morpho!
    for (const r of race.sys.pilots.list.slice(1)) {
      r.short[0] = false;
      const alt = race.sys.pilots.plan(r.way, r.short, 0);
      r.points.forEach((w, i) => {
        if (alt[i]) w.x = alt[i].x;
      });
    }
    // Disable nose avoidance before fast-forwarding so Yuka commits cleanly to the right-edge line through the ramp & split!
    pilot.avoid.weight = 0;
    // Fast-forward right to the approach of the shortcut mouth (s=2835 -> glass barrier at s=2963 -> 6 crystals at 3035..3085).
    h.until((a) => {
      if (!pilot.short[0]) applyShortcut();
      return a.race.player.s >= 2830 && a.race.player.s < 2885;
    }, 55);
    h.step(0.05, true);
    let boosted = false;
    film.pilot = (_t, _dt, r) => {
      if (!pilot.short[0]) applyShortcut();
      const c = r.player;
      // While approaching or airborne into the split mouth, keep a steady rightward lean so we enter dead-center on x=19.4!
      if (c.s >= 2820 && c.s <= 2955 && c.pose.x < 17.5) {
        c.controls.steer = Math.max(c.controls.steer, 0.55);
        c.controls.drift = false;
      }
    };
    film.each = () => {
      const s = player.s;
      pilot.avoid.weight = s >= 2800 && s <= 3180 ? 0 : 6;
      // Fire boost heading into the glass barrier so Morpho obliterates it on first impact and rockets through all 6 crystals!
      if (!boosted && s >= 2880 && s <= 2970) {
        boosted = true;
        player.kick(2.6, 22);
      }
      // Gently steer waypoints right through each intact prism crystal along the shortcut straightaway!
      if (s >= 2985 && s <= 3095 && track.parted(s)) {
        const next = race.sys.breaking.targets.find((g) => g.kind === "crystal" && g.collider !== null && g.s > s - 1 && g.s < s + 42);
        if (next) {
          const cur = pilot.path.current();
          if (cur) cur.x = next.x;
        }
      }
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  astral_overdrive: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    const { player } = race;
    // Advance into Lap 2's iconic crimson/gold Astral palette right before Ramp 1742 & Warp Ring 1797!
    h.until((a) => a.race.player.lap >= 1 && a.race.player.s >= 1340 && a.race.player.s < 1420, 90);
    player.gauge = 1.0;
    h.step(0.05, true);
    let fired = false;
    film.each = (t) => {
      // Slam PRISM OVERDRIVE right on frame 0 (exact 140 BPM Bar 9 downbeat!) and keep it blazing across the whole climax shot!
      if (!fired) {
        fired = true;
        player.gauge = 1.0;
        player.controls.overdrive = true;
      }
      // Keep full overdrive energy alive through the Warp Ring & aurora tunnel climax.
      if (t > 1.0 && player.overdrive > 0 && player.overdrive < 1.8) {
        player.overdrive = 2.4;
      }
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  // ---- ACT V: FINALE (65.26s -> 77.26s, 7 bars @ 140 BPM = 12.00s exact) ----
  finale_finish: async (h, film, meta) => {
    const race = await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    const { player } = race;
    // Fast-forward to Final Lap (Lap 3/3) final sprint toward the checkered finish gantry!
    h.until((a) => a.race.player.lap >= 2 && a.race.player.s >= 3090 && a.race.player.s < 3160, 145);
    player.gauge = 1.0;
    h.step(0.05, true);
    let fired = false;
    film.each = (t) => {
      if (!fired && t >= 0.1) {
        fired = true;
        player.gauge = 1.0;
        player.controls.overdrive = true;
      }
      // Guarantee blazing supersonic speed across the finish gantry in 1st place around t ~ 5.0s!
      if (race.phase === "run") {
        if (player.ahead < 118) player.kick(0.8, 22);
        // Keep overdrive blazing right across the checkered line!
        if (player.overdrive > 0 && player.overdrive < 1.2) player.overdrive = 1.6;
      } else {
        // After crossing the finish line, gracefully pull out into cinematic celebration orbit!
        if (h.app.view.rig.id !== "orbit") {
          h.app.view.rig.id = "orbit";
          h.app.view.rig.cut();
        }
      }
    };
    film.startRecording(meta.stemFrame / film.fps);
  },

  finale_title: async (h, film, meta) => {
    await film.beginRace(meta.circuit, meta.craft, "full", meta.stemFrame / film.fps);
    // Bookend with Chromatic Canyon's luminous rainbow aurora vista as Halcyon cruises into the horizon under the title card.
    h.until((a) => a.race.player.lap >= 1 && a.race.player.s >= 180 && a.race.player.s < 260, 60);
    h.step(0.05, true);
    film.hud(0);
    film.muteSfx = true;
    film.lens = (t, { track, at }) => {
      const u = film.smooth(t / 6.0);
      const a = film.lerp(-0.55, 0.55, u);
      const dist = film.lerp(8.5, 16.5, u);
      const camS = at.s - Math.cos(a) * dist;
      const camX = at.x + Math.sin(a) * dist * 0.72;
      const camY = at.y + film.lerp(2.1, 5.2, u);
      return film.trackShot(track, [camS, camX, camY], [at.s + 22, at.x * 0.5, at.y + film.lerp(1.4, 3.8, u)], film.lerp(62, 52, u), 1);
    };
    film.each = (t) => {
      const op = film.smooth((t - 0.35) / 0.85);
      const subOp = film.smooth((t - 1.15) / 0.75);
      film.card(op, {
        scale: film.lerp(0.92, 1.0, film.smooth((t - 0.35) / 1.4)),
        veil: op * 0.88,
        subOpacity: subOp,
        subtitle: "DRIFT TO CHARGE  ·  SHATTER THE LIGHT",
      });
    };
    // Clean beat drop & musical resolution: drops cleanly to quiet "over" state for 1 bar, then mutes drums on the downbeat
    // so the final tonic chord pad + arpeggio delay + 3.6s hall reverb ring out cleanly into the fade.
    film.audioOverride = (t) => ({
      mood: { scene: "over", speed: 0.15, drift: 0, overdrive: false, lap: 2, laps: 3 },
      dim: false,
      muteDrums: t >= 1.65,
      hum: { speed: Math.max(0, 0.35 * (1 - t / 1.8)), throttle: 0, drifting: false, tier: 0, boost: 0, airborne: false, draft: 0, still: t >= 1.4 },
    });
    film.startRecording(meta.stemFrame / film.fps);
  },
};

const server = await serve(5206);
const browser = await launch();
const failures = [];

async function runStills() {
  await mkdir(stillsDir, { recursive: true });
  const { page, errors, ctx } = await open(browser, `${server.base}/?qa=1`, { width: 1920, height: 1080 });
  for (const [circuit, comfort, at, name] of STILLS) {
    await hooks(
      page,
      async (h, a) => {
        await h.enter(a.circuit);
        h.comfort(a.comfort);
        h.race(true);
        h.step(a.at, false);
        h.step(1 / 30);
      },
      { circuit, comfort, at },
    );
    await page.evaluate(() =>
      document.getAnimations().forEach((a) => {
        if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
      }),
    );
    await page.screenshot({ path: path.join(stillsDir, `${name}.png`) });
    console.log("still:", name);
  }
  failures.push(...errors);
  await ctx.close();
}

async function runFilm() {
  await mkdir(out, { recursive: true });
  const { page, errors, ctx } = await open(browser, `${server.base}/?qa=1`, { width, height });
  const cdp = await page.context().newCDPSession(page);
  const gpu = await hooks(page, (h) => {
    const gl = h.app.stage.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log(`Filming ${draft ? "DRAFT" : "1080p60"} on: ${gpu}`);
  await page.evaluate(installCrew, FPS);

  const started = Date.now();
  let failed = false;
  for (const meta of PLAN) {
    if (only && !only.includes(meta.id)) continue;
    const dir = path.join(out, meta.id);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    const t0 = Date.now();
    try {
      await page.evaluate(`(${SCENES[meta.id]})(window.__GAME_TEST_HOOKS__, window.film, ${JSON.stringify(meta)})`);
      for (let i = 0; i < meta.frames; i++) {
        const drawn = i % EVERY === 0;
        await page.evaluate(`window.film.tick(${drawn})`);
        if (!drawn) continue;
        const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 94 });
        await writeFile(path.join(dir, `${String(Math.floor(i / EVERY)).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
      }
      const audio = await page.evaluate(() => ({ track: window.film.track, sfx: window.film.sfx }));
      await writeFile(
        path.join(dir, "sounds.json"),
        JSON.stringify({
          id: meta.id,
          circuit: meta.circuit,
          stem: meta.stem,
          bpm: meta.bpm,
          seed: meta.seed,
          fps: FPS,
          every: EVERY,
          frames: meta.frames,
          stemFrame: meta.stemFrame,
          track: audio.track,
          sfx: audio.sfx,
        }),
      );
      const diag = await hooks(page, (h) => h.getDiagnostics());
      const sfxSummary = audio.sfx.reduce((m, e) => {
        m[e.id] = (m[e.id] ?? 0) + 1;
        return m;
      }, {});
      console.log(
        `${meta.id.padEnd(18)} ${String(meta.frames).padStart(4)}f (${(meta.frames / FPS).toFixed(2)}s) in ${((Date.now() - t0) / 1000).toFixed(1)}s | ` +
          `lap=${diag.lap + 1} place=${diag.place} spd=${Math.round(diag.speed * 3.6)}km/h od=${diag.overdrive} shards=${diag.shards} sfx=${JSON.stringify(sfxSummary)}`,
      );
    } catch (e) {
      failed = true;
      console.error("FAILED", meta.id, String(e?.stack ?? e).slice(0, 900));
    }
  }
  await writeFile(path.join(out, "film.json"), JSON.stringify({ shots: PLAN.map((p) => p.id), fps: FPS }, null, 2));
  console.log(`Total filming time: ${((Date.now() - started) / 1000).toFixed(1)}s`);
  failures.push(...errors);
  await ctx.close();
  if (failed) failures.push("one or more shots failed");
}

try {
  if (mode === "stills") await runStills();
  else await runFilm();
} finally {
  await browser.close();
  server.stop();
}
if (failures.length) console.error("Errors:", failures);
process.exit(failures.length ? 1 : 0);
