import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/**
 * Films the shots of videos/gameplay-trailer.mp4 from the production build. The clock is stepped one frame at a time, so
 * a shot runs at the game's own speed however long a frame takes to draw. A script plays: it walks, drives and shoots
 * through the game's own controls, and where a shot starts is set through the test hooks.
 *
 * Writes artifacts/tmp/film/<shot>/00000.jpg and on, with every sound the game asked for in sounds.json beside them.
 * scripts/cut.mjs joins them.
 * Usage: pnpm build && QA_GPU=1 pnpm film        films every shot and joins them
 *        QA_GPU=1 node scripts/film.mjs shot,shot  takes some again
 *        FILM_DRAFT=1 pnpm film      small, on Low, two pictures a second: quick enough without a graphics card
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "artifacts/tmp/film");
const draft = !!process.env.FILM_DRAFT;
const FPS = 60;
const EVERY = draft ? 30 : 1;
const [width, height] = draft ? [640, 360] : [1920, 1080];
const only = process.argv[2]?.split(",");

const server = await serve(5193);
const browser = await launch();
const { page, errors } = await open(browser, `${server.base}/?qa=1&seed=1977`, { width, height });
const H = (fn, arg) => hooks(page, fn, arg);
const cdp = await page.context().newCDPSession(page);
await waitScreen(page, "title");
await H((h, quality) => {
  h.settings({ quality, shadows: true, autoScale: false, startKit: "all", infiniteAmmo: true, autosave: 300, pursuit: 0, damageTaken: 0.3, enemyHealth: 0.5, healthRegen: 10, grain: 0, fringe: 0.5, showClock: false });
  h.setSeed(1977);
}, draft ? "low" : "ultra");
await page.waitForTimeout(500);
await waitScreen(page, null, 600_000);
console.log(await H((h) => {
  const gl = h.app.renderer.getContext();
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
}));
await H((h) => h.manual(true));
await page.evaluate(crew, FPS);

/** The film's clock, its ears, and a pair of hands for the player. Runs in the page. */
function crew(FPS) {
  const h = window.__GAME_TEST_HOOKS__;
  const { app } = h;
  const g = app.game;
  const { player: p, sys, stage } = g;
  const { world } = stage;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const smooth = (t) => t * t * (3 - 2 * t);
  const film = { frame: 0, heard: [], now: 0, due: [], lens: null, kills: 0 };
  g.bus.on("machineDown", () => film.kills++);

  // Notices leave the screen on a timer, and that has to be the film's clock too.
  window.setTimeout = (run, ms = 0) => film.due.push({ at: film.now + ms, run });

  const { audio } = app;
  const place = (q) => q && { x: q.x, y: q.y, z: q.z };
  const hear = (name, ...args) => film.heard.push({ f: film.frame, name, args });
  audio.play = (sound, q, ...how) => hear("play", sound, place(q), ...how);
  audio.listener = (q, yaw) => hear("listener", place(q), yaw);
  audio.update = (dt, scene) => hear("update", dt, structuredClone(scene));

  // A shot may take the camera away from the player.
  const view = sys.camera.frame.bind(sys.camera);
  sys.camera.frame = (f) => {
    if (!film.lens) return view(f);
    const cam = stage.camera;
    const { at, to, fov = 55 } = film.lens(film.frame / FPS);
    cam.position.set(...at);
    cam.fov = fov;
    cam.updateProjectionMatrix();
    cam.lookAt(...to);
    cam.updateMatrixWorld();
  };
  const draw = sys.screen.frame.bind(sys.screen);
  sys.screen.frame = (f) => {
    draw(f);
    if (film.lens) stage.showView = false;
  };

  const title = document.createElement("div");
  title.style.cssText = "position:fixed;inset:0;display:grid;place-content:center;text-align:center;pointer-events:none;opacity:0;color:#ece7da;font:600 13vh/0.95 'Barlow Condensed',sans-serif;letter-spacing:0.05em;text-shadow:0 0 4vh rgba(0,0,0,.55)";
  title.innerHTML = "<div>Isle of Aegis</div>";
  document.body.append(title);

  const { ammo } = sys.arsenal.weapons.inv;
  const full = Object.entries(ammo).map(([id, a]) => [id, a.mag]);
  let turn = [0, 0];
  let step = 0;
  Object.assign(film, {
    tick(drawn) {
      film.each?.(film.frame / FPS, film.frame);
      h.step(1 / FPS, drawn);
      film.now += 1000 / FPS;
      const ready = film.due.filter((d) => d.at <= film.now);
      film.due = film.due.filter((d) => d.at > film.now);
      for (const d of ready) d.run();
      for (const a of document.getAnimations()) {
        if (a.playState === "running") a.pause();
        a.currentTime = Number(a.currentTime ?? 0) + 1000 / FPS;
      }
      film.frame++;
    },
    /** Back to an empty stage: on foot, nobody about, nothing on the screen. */
    clear() {
      if (app.screens.view) app.resume();
      sys.garage.leave();
      sys.garage.cockpit = false;
      film.release();
      film.lens = film.each = null;
      Object.assign(g.input, { fire: false, aim: false });
      sys.lamp.on = false;
      sys.arsenal.weapons.equip("rifle");
      for (const [id, mag] of full) ammo[id].mag = mag;
      Object.assign(p, { hp: 100, shield: 100, invulnerable: 0, pitch: 0 });
      g.story.alert = 0;
      app.hud.root.style.opacity = "1";
      title.style.opacity = "0";
      turn = [0, 0];
      step = 0;
    },
    /** Lets the place fill up, unseen, and then forgets what was said meanwhile. */
    settle(seconds) {
      p.invulnerable = 1e6;
      const { x, y, z, yaw, pitch } = p;
      const riding = sys.garage.riding;
      const { time } = stage.sky;
      h.step(0.5, false);
      for (const e of [...sys.machines.list]) sys.machines.drop(e);
      h.step(seconds, false);
      h.setState(riding ? { time } : { x, y, z, yaw, pitch, time });
      p.invulnerable = 0;
      app.hud.clear();
      Object.assign(film, { frame: 0, heard: [], due: [], kills: 0, foe: null });
    },
    hold(...keys) {
      for (const k of keys) g.input.simulate(k, true);
    },
    release(...keys) {
      for (const k of keys.length ? keys : ["forward", "back", "left", "right", "sprint", "jump", "crouch"]) g.input.simulate(k, false);
    },
    tap(k) {
      g.input.simulate(k, true);
      g.input.simulate(k, false);
    },
    /** Turns the head the way a hand on a mouse does: it speeds up, slows down and never snaps. */
    look(yaw, pitch, quick = 6) {
      const pull = (now, want, v) => clamp(v + (quick * quick * wrap(want - now) - 2 * quick * v) / FPS, -7, 7);
      turn = [pull(p.yaw, yaw, turn[0]), pull(p.pitch, pitch, turn[1])];
      p.yaw += turn[0] / FPS;
      p.pitch += turn[1] / FPS;
    },
    aimAt(q, quick) {
      const eye = p.y + p.eye;
      const flat = Math.hypot(q.x - p.x, q.z - p.z);
      const yaw = Math.atan2(-(q.x - p.x), -(q.z - p.z));
      const pitch = Math.atan2(q.y - eye, flat);
      film.look(yaw, pitch, quick);
      return Math.hypot(wrap(yaw - p.yaw), pitch - p.pitch) * flat;
    },
    /** The point of a path some metres on from the nearest one that has not been passed. */
    ahead(points, from, metres) {
      while (step < points.length - 1 && Math.hypot(points[step].x - from.x, points[step].z - from.z) < metres) step++;
      return points[step];
    },
    walk(points, { pitch = 0, metres = 7, quick = 3 } = {}) {
      const q = film.ahead(points, p, metres);
      film.look(Math.atan2(-(q.x - p.x), -(q.z - p.z)), pitch, quick);
    },
    /** Takes the wheel. `side` and `lift` swing the outside camera round the car. */
    drive(points, { metres = 16, boost = () => false, side = () => 0, lift = -0.12, pace = 1 } = {}) {
      const v = sys.garage.riding;
      sys.controls.drive = () => {
        const q = film.ahead(points, v, metres);
        const off = wrap(Math.atan2(-(q.x - v.x), -(q.z - v.z)) - v.yaw);
        const aim = stage.camera.getWorldDirection(stage.camera.position.clone());
        return { throttle: pace * (Math.abs(off) > 0.5 ? 0.4 : 1), steer: clamp(-off * 2.4, -1, 1), handbrake: false, boost: boost(film.frame / FPS) && Math.abs(off) < 0.25, fire: g.input.fire, aim };
      };
      film.swing = () => {
        sys.garage.looked();
        p.yaw += wrap(v.yaw + side(film.frame / FPS) - p.yaw) * 0.07;
        p.pitch += (lift - p.pitch) * 0.05;
      };
    },
    /** Sends machines after the player. */
    send(...list) {
      for (const [type, x, z, up = 0] of list) sys.machines.hunt(type, { x, y: stage.collision.groundAt(x, z, p.y + 2, 0) + up, z });
    },
    /** Shoots whatever is worst, sidestepping, until nothing is left. */
    fight(t, { quick = 8, reach = 90, near = 1.6, strafe = 1.3 } = {}) {
      const c = stage.collision;
      const seen = (e) => c.lineOfSight(p.x, p.y + p.eye, p.z, e.x, e.y + e.h * 0.7, e.z);
      const list = sys.machines.list.filter((e) => e.alive && g.distance(e) < reach);
      if (!film.foe?.alive || (!seen(film.foe) && list.some(seen))) film.foe = list.sort((a, b) => seen(b) - seen(a) || g.distance(a) - g.distance(b))[0];
      const e = film.foe;
      const { weapons } = sys.arsenal;
      const left = Math.floor(t / strafe) % 2 === 0;
      film.release("left", "right");
      film.hold(left ? "left" : "right");
      if (!e) {
        g.input.fire = false;
        return;
      }
      const lob = weapons.current === "arc" ? g.distance(e) * 0.045 : 0;
      const off = film.aimAt({ x: e.x + e.vx * 0.05, y: e.y + e.h * (e.type === "mech" ? 0.72 : 0.5) + lob, z: e.z + e.vz * 0.05 }, quick);
      // One pull of the trigger at a time, for weapons that need it.
      const { auto } = { rifle: { auto: true } }[weapons.current] ?? { auto: false };
      g.input.fire = off < near && seen(e) && (auto || film.frame % 12 < 6);
    },
    /** Where the island meets the sea in a direction from its middle. */
    shore(a) {
      let r = 1000;
      while (r > 500 && c0(Math.cos(a) * r, Math.sin(a) * r) < 0.2) r -= 2;
      return r;
    },
    /** A path beside the water, some metres out from its edge or in from it. */
    coast(from, to, offset, n = 40) {
      const rs = Array.from({ length: n + 1 }, (_, i) => film.shore(from + ((to - from) * i) / n));
      return rs.map((_, i) => {
        const near = rs.slice(Math.max(0, i - 3), i + 4);
        const r = near.reduce((a, b) => a + b, 0) / near.length + offset;
        const a = from + ((to - from) * i) / n;
        return { x: Math.cos(a) * r, z: Math.sin(a) * r };
      });
    },
    road: (id) => world.roads.find((r) => r.id === id).points,
    /** Puts a car on a path, facing along it, with the player in it. */
    seat(id, points) {
      const v = sys.garage.vehicles.find((q) => q.id === id);
      const [a, b] = [points[0], points[2]];
      if (!v.alive) v.reset();
      h.setState({ x: a.x, z: a.z });
      v.place(a.x, c0(a.x, a.z), a.z, Math.atan2(-(b.x - a.x), -(b.z - a.z)), v.def.hp);
      Object.assign(v, { vx: 0, vz: 0, boost: 1 });
      sys.garage.enter(v);
      p.pitch = -0.12;
      return v;
    },
    title(k) {
      title.style.opacity = String(clamp(k, 0, 1));
    },
    lerp: (a, b, t) => a.map((v, i) => v + (b[i] - v) * smooth(clamp(t, 0, 1))),
  });
  const c0 = (x, z) => stage.collision.groundAt(x, z, 1e4, 0);
  window.film = film;
}

/** Each shot sets its scene in the page and says what happens on every frame. The number is how long it runs, in seconds. */
const SHOTS = {
  open: [6, (h, film) => {
    const camp = h.app.stage.world.spawn;
    const a = Math.atan2(camp.z, camp.x);
    const at = (r, y, turn) => [Math.cos(a + turn) * r, y, Math.sin(a + turn) * r];
    const edge = film.shore(a);
    h.settings({ weather: "clear" });
    h.setState({ x: camp.x, z: camp.z, time: 0.3 });
    h.app.hud.root.style.opacity = "0";
    film.lens = (t) => ({ at: film.lerp(at(edge + 150, 7, 0.16), at(edge - 10, 34, 0.02), t / 7), to: film.lerp([0, 60, 0], [0, 105, 0], t / 7), fov: 50 });
    film.settle(3);
    film.each = (t) => film.title(Math.min((t - 1.2) / 0.8, (5.6 - t) / 0.6));
  }],
  coast: [5.5, (h, film) => {
    const { spawn } = h.app.stage.world;
    const a = Math.atan2(spawn.z, spawn.x);
    const path = film.coast(a + 0.02, a + 0.16, -13);
    h.setState({ ...path[0], yaw: Math.atan2(-(path[4].x - path[0].x), -(path[4].z - path[0].z)), time: 0.33 });
    h.app.game.sys.surroundings.biome = null;
    film.settle(6);
    [["strand-crab", 14], ["shellback", 20], ["reef-darter", 27]].forEach(([id, i], k) => h.spawn(id, path[i].x + k, path[i].z + k, 2));
    film.hold("forward", "sprint");
    film.each = (t) => {
      film.walk(path, { pitch: 0.02 });
      if (Math.abs(t - 2.6) < 0.01) film.tap("jump");
      if (Math.abs(t - 3) < 0.01) film.tap("jump");
    };
  }],
  talk: [5.5, (h, film) => {
    const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
    h.setState({ x: n.x + 5, z: n.z + 3.4, yaw: Math.atan2(5, 3.4), time: 0.33 });
    film.settle(2);
    film.hold("forward");
    film.each = (t) => {
      if (Math.abs(t - 3) < 0.01) [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Where should I start"))?.click();
      if (h.app.screens.view) return;
      film.aimAt({ x: n.x, y: n.y + 1.5, z: n.z }, 4);
      if (h.app.game.distance(n) < 2.3) film.release("forward");
      if (t > 1.1 && t < 1.2) film.tap("interact");
    };
  }],
  rover: [8.5, (h, film) => {
    const path = [...film.road("camp-road")].reverse().slice(3);
    film.seat("rover-camp", path);
    h.setState({ time: 0.36 });
    film.drive(path, { boost: (t) => t > 1, side: (t) => 0.75 * Math.cos(t * 0.55), lift: -0.1 });
    for (let i = 0; i < 90; i++) h.step(1 / 60, false);
    film.settle(0.5);
    film.each = (t) => {
      film.swing();
      if (Math.abs(t - 5.6) < 0.01) film.tap("camera");
      if (t > 5.6) film.drive(path, { boost: () => true, lift: -0.02 });
    };
  }],
  forest: [7, (h, film) => {
    const path = film.road("forest-trail").slice(8);
    h.setState({ x: path[0].x, z: path[0].z, yaw: Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)), time: 0.42 });
    h.app.game.sys.surroundings.biome = null;
    film.settle(8);
    [["moss-tapir", 4], ["fernstrider", 6], ["jade-mantis", 8]].forEach(([id, i]) => h.spawn(id, path[i].x + 4, path[i].z + 2, 2));
    film.hold("forward");
    film.each = () => film.walk(path, { pitch: 0.06, metres: 8, quick: 2.4 });
  }],
  skiff: [6.5, (h, film) => {
    const path = film.coast(-0.62, -0.1, 32, 90);
    film.seat("skiff-lookout", path);
    h.setState({ time: 0.44 });
    film.drive(path, { boost: () => true, metres: 24, side: (t) => -0.9 + t * 0.2, lift: -0.08 });
    for (let i = 0; i < 100; i++) h.step(1 / 60, false);
    film.settle(0.3);
    film.each = () => film.swing();
  }],
  caves: [6, (h, film) => {
    const path = Array.from({ length: 24 }, (_, i) => ({ x: -738 + i * 4.4, z: 4.5 + i * 0.25 }));
    h.setState({ ...path[0], y: 9.2, yaw: -Math.PI / 2 });
    h.app.game.sys.surroundings.biome = null;
    film.settle(3);
    h.app.game.sys.lamp.on = true;
    film.hold("forward", "sprint");
    film.each = (t) => film.walk(path, { pitch: 0.03 + 0.05 * Math.sin(t), quick: 2.5 });
  }],
  ambush: [6, (h, film) => {
    const { sys } = h.app.game;
    h.setState({ x: -634, y: 6, z: -61, yaw: 0 });
    film.settle(3);
    sys.arsenal.weapons.equip("scatter");
    film.send(["stalker", -630, -71], ["stalker", -641, -70], ["drone", -632, -75, 3]);
    film.each = (t) => {
      if (Math.abs(t - 2) < 0.01) film.send(["stalker", -628, -73], ["stalker", -639, -74], ["drone", -636, -70, 3]);
      if (Math.abs(t - 3.4) < 0.01) sys.arsenal.weapons.equip("rifle");
      film.fight(t, { quick: 11, reach: 40, near: 1.2, strafe: 0.9 });
    };
  }],
  city: [4.5, (h, film) => {
    const { city } = h.app.stage.world;
    h.settings({ weather: "rain" });
    h.setState({ x: city.x + 40, z: city.z + 60, time: 0.715 });
    h.app.hud.root.style.opacity = "0";
    film.lens = (t) => ({ at: film.lerp([194, 19, 646], [187, 25, 610], t / 5.5), to: film.lerp([188, 40, 554], [180, 34, 554], t / 5.5), fov: 60 });
    film.settle(45);
  }],
  street: [10, (h, film) => {
    const { sys } = h.app.game;
    h.setState({ x: 222, z: 558, yaw: 1.4, time: 0.725 });
    sys.surroundings.biome = null;
    film.settle(1);
    film.send(["mech", 201, 552], ["stalker", 206, 562], ["drone", 204, 546, 5], ["drone", 200, 566, 6], ["mech", 196, 562]);
    film.each = (t) => {
      if (Math.abs(t - 6) < 0.01) sys.arsenal.weapons.equip("arc");
      film.fight(t, { near: sys.arsenal.weapons.current === "arc" ? 2.5 : 1.4 });
    };
  }],
  breach: [6.5, (h, film) => {
    const g = h.app.game;
    const { panel: q } = g.sys.scenery.relays.find((r) => r.id === "city");
    h.settings({ hackSpeed: 1.6, weather: "cloudy" });
    h.setState({ time: 0.73 });
    for (let a = 0; a < 6.28; a += 0.3) {
      h.setState({ x: q.x + Math.cos(a) * 1.9, z: q.z + Math.sin(a) * 1.9, y: q.y, yaw: Math.atan2(Math.cos(a), Math.sin(a)), pitch: 0.12 });
      h.step(0.05, false);
      if (g.sys.interaction.prompt?.text.includes("Hack")) break;
    }
    film.settle(1);
    film.each = (t) => {
      if (Math.abs(t - 0.5) < 0.01) film.tap("interact");
      const panel = h.hack();
      if (panel) {
        const gap = panel.gaps[panel.ring];
        if (gap && film.ring !== panel.ring) panel.angle = gap.at - Math.sign(gap.speed) * 2.2;
        film.ring = panel.ring;
        if (gap && !panel.over && Math.abs(panel.angle - gap.at) < 0.06) panel.key("interact");
        return;
      }
      if (!g.story.relays.has("city")) return;
      film.hold("back");
      film.look(g.player.yaw, 0.38, 2.5);
    };
  }],
  climb: [6.5, (h, film) => {
    h.settings({ weather: "clear" });
    const path = film.road("volcano-road").slice(205);
    film.seat("rover-volcano", path);
    h.setState({ time: 0.71 });
    film.drive(path, { boost: () => true, metres: 13, side: (t) => -0.8 + t * 0.12, lift: -0.02 });
    for (let i = 0; i < 90; i++) h.step(1 / 60, false);
    h.app.game.sys.surroundings.biome = null;
    film.settle(0.5);
    film.each = () => film.swing();
  }],
  nexus: [10, (h, film) => {
    const { sys } = h.app.game;
    h.setState({ x: -9, y: 163, z: 1, yaw: -Math.PI / 4, time: 0.75 });
    film.settle(0.8);
    film.send(["mech", 4, -12], ["drone", 6, -5, 4], ["stalker", 5, -4], ["drone", -1, -15, 5], ["mech", 9, -14], ["stalker", 8, -9]);
    sys.arsenal.weapons.equip("rail");
    film.each = (t) => {
      if (Math.abs(t - 3.6) < 0.01) sys.arsenal.weapons.equip("rifle");
      if (Math.abs(t - 7.2) < 0.01) sys.arsenal.weapons.equip("arc");
      film.fight(t, { quick: 9, near: 1.3 });
    };
  }],
  end: [6, (h, film) => {
    const { volcano: v } = h.app.stage.world;
    h.setState({ x: 28, y: 163, z: -8, time: 0.765 });
    h.app.hud.root.style.opacity = "0";
    film.lens = (t) => {
      const a = 0.9 + t * 0.05;
      const r = 120 + t * 26;
      return { at: [v.x + Math.cos(a) * r, 205 + t * 12, v.z + Math.sin(a) * r], to: [v.x, 160, v.z], fov: 55 };
    };
    film.settle(3);
    film.each = (t) => film.title((t - 1.6) / 0.9);
  }],
};

const started = Date.now();
let failed = false;
for (const [name, [seconds, scene]] of Object.entries(SHOTS)) {
  if (only && !only.includes(name)) continue;
  const dir = path.join(out, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  try {
    await page.evaluate("film.clear()");
    await page.evaluate(`(${scene})(window.__GAME_TEST_HOOKS__, window.film)`);
    const n = Math.round(seconds * FPS);
    for (let i = 0; i < n; i++) {
      const drawn = i % EVERY === 0;
      await page.evaluate(`film.tick(${drawn})`);
      if (!drawn) continue;
      const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95 });
      await writeFile(path.join(dir, `${String(i / EVERY).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
    }
    await writeFile(path.join(dir, "sounds.json"), JSON.stringify({ fps: FPS, every: EVERY, frames: n, heard: await page.evaluate("film.heard") }));
    const { game } = await H((h) => h.getDiagnostics());
    console.log(name, `${n} frames, ${Math.round((Date.now() - started) / 1000)} s`, JSON.stringify({ at: [game.x, game.y, game.z].map(Math.round), hp: Math.round(game.hp), biome: game.biome, enemies: game.enemies.length, riding: game.riding, kills: await page.evaluate("film.kills") }));
  } catch (e) {
    failed = true;
    console.log("FAILED", name, String(e.stack ?? e).slice(0, 800));
  }
}
await writeFile(path.join(out, "film.json"), JSON.stringify({ shots: Object.keys(SHOTS) }));
await browser.close();
server.stop();
console.log("console errors:", errors);
process.exitCode = failed || errors.length ? 1 : 0;
