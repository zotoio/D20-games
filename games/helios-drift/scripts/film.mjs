import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve } from "./lib.mjs";
import { changes, stills } from "./motion.mjs";

/**
 * Films the clips of the game's film from the production build. The clock is stepped one frame at a time, so a clip runs
 * at the game's own speed however long a frame takes to draw. Keys and the mouse are real; where a scene starts, and the
 * drifting camera in the outside shots, are set through the hooks.
 *
 * Writes artifacts/tmp/frames/<clip>/00000.jpg and on, and artifacts/tmp/clips.json: the range of frames of every clip,
 * the frames at which something happens in it, and every sound the game asked for. scripts/cut.mjs edits from that.
 * Usage: pnpm build && QA_GPU=1 pnpm film [scene,scene]      Naming scenes leaves the other clips as they are.
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "artifacts/tmp/frames");
const list = path.join(root, "artifacts/tmp/clips.json");
const FPS = 60;
const [W, HIGH] = [1920, 1080];
/** Overlays were drawn for a picture 720 high. */
const K = HIGH / 720;
/** The mouse is moved this much further than a player's and the game turned down to match, so that slow turns stay smooth. */
const FINE = 4;

const only = process.argv[2]?.split(",");
await mkdir(out, { recursive: true });
const { base, stop } = await serve();
const browser = await launch();
const { page, errors } = await open(browser, `${base}/?qa=1&seed=1977`, { width: W, height: HIGH });
const cdp = await page.context().newCDPSession(page);
const H = (f, a) => hooks(page, f, a);
const clips = only ? JSON.parse(await readFile(list, "utf8").catch(() => "{}")) : {};
const failed = [];

await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 60_000 });
const renderer = await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  return gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL);
});
console.log(renderer);
await H((h) => {
  h.manual(true);
  h.app.change("quality", "high");
  h.app.change("hints", false);
});

// ---- The overlay, the clock and the ears, in the page ---------------------

await page.evaluate(
  ([K, FPS]) => {
    const h = window.__GAME_TEST_HOOKS__;
    const mk = (css) => {
      const d = document.createElement("div");
      d.style.cssText = `position:fixed;pointer-events:none;z-index:99999;${css}`;
      document.body.append(d);
      return d;
    };
    const cur = mk("width:0;height:0;display:none;left:0;top:0");
    cur.innerHTML = `<svg width="${22 * K}" height="${28 * K}" viewBox="0 0 22 28"><path d="M2 2v20l5-5 4 9 4-2-4-8h7z" fill="#fff" stroke="#111" stroke-width="1.6"/></svg>`;
    const key = mk(`left:50%;bottom:${64 * K}px;transform:translateX(-50%);font:600 ${17 * K}px system-ui;color:#111;background:#f4f1e8;border-radius:${6 * K}px;padding:${5 * K}px ${13 * K}px;box-shadow:0 ${3 * K}px 0 #9c9788;display:none`);
    const cap = mk(`left:50%;bottom:${18 * K}px;transform:translateX(-50%);font:500 ${16 * K}px system-ui;color:#fff;background:rgba(0,0,0,.62);border-radius:${5 * K}px;padding:${6 * K}px ${14 * K}px;white-space:nowrap;display:none`);
    addEventListener("mousemove", (e) => {
      cur.style.left = `${e.clientX}px`;
      cur.style.top = `${e.clientY}px`;
    }, true);
    const names = { " ": "Space", ArrowUp: "↑", Enter: "Enter", Escape: "Esc", Shift: "Shift" };
    const film = (window.__film = {
      frame: 0,
      heard: [],
      key: 0,
      cap: 0,
      held: new Map(),
      /** Keys show for as long as they are held and a little after. */
      tick() {
        film.frame++;
        cur.style.display = document.pointerLockElement || !document.querySelector(".screen") ? "none" : "block";
        if (film.held.size) key.textContent = [...film.held.values()].join(" + ");
        else if (--film.key <= 0) key.style.display = "none";
        if (--film.cap <= 0) cap.style.display = "none";
      },
      say(t, s) {
        cap.textContent = t;
        cap.style.display = "block";
        film.cap = s * FPS;
      },
      reset() {
        film.frame = film.key = film.cap = 0;
        film.heard = [];
        film.held.clear();
        key.style.display = cap.style.display = "none";
      },
      /** Page animations run on the film's clock too. */
      animate() {
        for (const a of document.getAnimations()) {
          if (a.playState === "running") a.pause();
          a.currentTime = Number(a.currentTime ?? 0) + 1000 / FPS;
        }
      },
    });
    addEventListener("keydown", (e) => {
      if (e.repeat) return;
      film.held.set(e.code, names[e.key] ?? e.key.toUpperCase());
      key.textContent = [...film.held.values()].join(" + ");
      key.style.display = "block";
      film.key = 26;
    }, true);
    addEventListener("keyup", (e) => film.held.delete(e.code), true);
    // Camera shake reads the wall clock. Loading the ground does too, to stop in time: on this clock it never has to.
    let ticks = 0;
    performance.now = () => 1e6 + (ticks * 1000) / FPS;
    window.__clock = () => ticks++;
    const { audio } = h.app;
    const play = audio.play.bind(audio);
    audio.play = (name, at = null, gain = 1) => {
      const near = at && h.app.stage.camera.position.distanceTo(at);
      film.heard.push({ f: film.frame, name, gain: +(gain * (near === null ? 1 : 1 / (1 + (near / 34) ** 1.35))).toFixed(3) });
      play(name, at, gain);
    };
    const { game } = h.app;
    void game;
    /**
     * Flies the camera round the ship on its own path. Angles are round the ship's up axis from behind, `far` and `high`
     * are in ship lengths, `side` and `lift` move the point it looks at. Each is [first, last] over `frames` frames, or [first, bend, last].
     */
    h.drift = (p, frames) => {
      const { rig, stage } = { rig: h.app.view.rig, stage: h.app.stage };
      if (!p) {
        rig.orbit = false;
        delete rig.circle;
        return;
      }
      rig.orbit = true;
      const V = stage.camera.position.constructor;
      const M = stage.camera.matrixWorld.constructor;
      const m = new M();
      const from = film.frame;
      rig.circle = () => {
        const t = Math.min(1.4, (film.frame - from) / frames);
        const at = (k, d) => {
          if (!p[k]) return d;
          const [a, b, c] = p[k];
          // Three values make a curve that starts at the first, bends towards the second and ends at the third.
          return c === undefined ? a + (b - a) * t : a * (1 - t) ** 2 + 2 * b * t * (1 - t) + c * t * t;
        };
        const g = h.app.game;
        const r = g.ship.def.radius;
        const up = p.level ? g.up.clone() : new V(0, 1, 0).applyQuaternion(rig.ship.quat);
        const back = new V(0, 0, 1).applyQuaternion(rig.ship.quat);
        back.addScaledVector(up, -back.dot(up)).normalize();
        const right = new V().crossVectors(up, back);
        const a = at("turn", 0);
        const { camera } = stage;
        camera.position.copy(rig.ship.pos).addScaledVector(back, Math.cos(a) * at("far", 3) * r).addScaledVector(right, Math.sin(a) * at("far", 3) * r).addScaledVector(up, at("high", 0.7) * r);
        const see = rig.ship.pos.clone().addScaledVector(up, at("lift", 0) * r);
        const across = new V().crossVectors(up, camera.position.clone().sub(rig.ship.pos)).normalize();
        see.addScaledVector(across, at("side", 0) * r);
        // Over the shoulder: part of the way from the ship to what it is hunting.
        const foe = h.app.game.sys.enemies.list[0];
        if (p.look && foe) film.foe = foe.pos.clone().sub(rig.ship.pos);
        else if (film.foe) film.foe.multiplyScalar(0.965);
        if (p.look && film.foe) see.lerp(film.foe.clone().add(rig.ship.pos), at("look", 0));
        const { planet } = g.place;
        const low = planet ? 1.4 - g.place.altitude(camera.position) : 0;
        if (low > 0) camera.position.addScaledVector(g.up, low);
        camera.quaternion.setFromRotationMatrix(m.lookAt(camera.position, see, up));
      };
    };
    /** Keeps the ship a steady height over smoothed ground, as a careful pilot would. */
    h.skim = (height) => {
      const g = h.app.game;
      const { ship, place } = g;
      const ground = (ahead) => {
        const p = ship.pos.clone().addScaledVector(ship.forward, ahead);
        return p.length() - place.altitude(p);
      };
      const want = Math.max(ground(0), ground(60), ground(130), ground(200)) + height;
      const r = ship.pos.length();
      ship.pos.setLength(r + (want - r) * 0.03);
    };
    /** Turns the ship towards a point as fast as the limit allows, slowing as it gets there. */
    h.track = (to, limit) => {
      const { ship } = h.app.game;
      const dir = to.clone().sub(ship.pos).normalize();
      const q = ship.quat.clone().setFromUnitVectors(ship.forward, dir).multiply(ship.quat);
      ship.quat.rotateTowards(q, Math.min(limit, ship.quat.angleTo(q) * 0.12));
      ship.quat.normalize();
    };
  },
  [K, FPS],
);

// ---- Rolling --------------------------------------------------------------

let clip = null;
/** Draws and keeps `n` frames. `each` runs before a frame is stepped. */
const roll = async (n, each) => {
  for (let i = 0; i < n; i++) {
    if (each) await each(i, n);
    await H((h) => {
      window.__clock();
      window.__film.tick();
      h.step(1 / 60);
      window.__film.animate();
    });
    const { data } = await cdp.send("Page.captureScreenshot", { format: "jpeg", quality: 95 });
    await writeFile(path.join(out, clip.name, `${String(clip.to++).padStart(5, "0")}.jpg`), Buffer.from(data, "base64"));
  }
};
/** Lets game time pass unseen, before a clip starts. */
const wait = (seconds) => H((h, s) => h.step(s, false), seconds);
const cut = async (name) => {
  if (clip) await wrap();
  clip = { name, from: 0, to: 0, marks: {} };
  await rm(path.join(out, name), { recursive: true, force: true });
  await mkdir(path.join(out, name), { recursive: true });
  await H((h) => {
    window.__film.reset();
    h.app.input.sensitivity = 0.25;
  });
};
const mark = (name) => {
  clip.marks[name] = clip.to;
};
const wrap = async () => {
  if (!clip) return;
  const c = clip;
  clip = null;
  c.sounds = (await page.evaluate(() => window.__film.heard)).filter((s) => s.f <= c.to);
  clips[c.name] = c;
  c.still = stills(await changes(["-start_number", "0", "-i", path.join(out, c.name, "%05d.jpg")]));
  await writeFile(list, `${JSON.stringify(clips, null, 1)}\n`);
  console.log(c.name.padEnd(10), `${c.to} frames`, JSON.stringify(c.marks), c.still.length ? `STILL ${JSON.stringify(c.still)}` : "moving throughout");
};

// ---- Hands ----------------------------------------------------------------

const say = (t, s = 2.2) => page.evaluate(([t, s]) => window.__film.say(t, s), [t, s]);
let mx = W / 2;
let my = HIGH / 2;
/** Moves the mouse by a player's pixels in one frame. The game does not count the jump back to the middle. */
const nudge = async (x, y = 0) => {
  if (!x && !y) return;
  const [dx, dy] = [x * FINE, y * FINE];
  if (mx + dx < 60 || mx + dx > W - 60 || my + dy < 60 || my + dy > HIGH - 60) {
    [mx, my] = [dx < 0 ? W - 80 : 80, HIGH / 2];
    if (Math.abs(dx) < 1) mx = W / 2;
    await H((h) => {
      h.app.input.kept = h.app.input.controls;
      h.app.input.controls = null;
    });
    await page.mouse.move(mx, my);
    await H((h) => {
      h.app.input.controls = h.app.input.kept;
    });
  }
  mx += dx;
  my += dy;
  await page.mouse.move(mx, my);
};
/** Puts the pointer somewhere without filming it. */
const place = async (x, y) => {
  [mx, my] = [x, y];
  await page.mouse.move(x, y);
};
const down = (k) => page.keyboard.down(k);
const up = (k) => page.keyboard.up(k);
const tap = async (k, each) => {
  await down(k);
  await roll(6, each);
  await up(k);
};
const smooth = (k) => k * k * (3 - 2 * k);
/** Moves the pointer to a point over `n` frames in a slight curve, never stopping dead. */
const glide = async (x, y, n) => {
  const [x0, y0] = [mx, my];
  const bow = Math.hypot(x - x0, y - y0) * 0.08;
  await roll(n, (i) => {
    const t = (i + 1) / n;
    const e = 0.75 * smooth(t) + 0.25 * t;
    [mx, my] = [x0 + (x - x0) * e, y0 + (y - y0) * e + Math.sin(t * Math.PI) * bow];
    return page.mouse.move(mx, my);
  });
};
const spot = async (loc) => {
  const r = await loc.boundingBox();
  return [r.x + Math.min(r.width / 2, 200), r.y + r.height * 0.55];
};
/** Glides to a control, clicks it, and drifts on for `after` frames. */
const hit = async (loc, n, after = 0) => {
  await glide(...(await spot(loc)), n);
  await page.mouse.click(mx, my);
  if (after) await glide(mx + 46, my + 26, after);
};
const button = (name) => page.getByRole("button", { name });
/** A turn of the head that eases between speeds, in a player's pixels a frame: [[frame, speed], ...]. */
const curve = (keys) => (i) => {
  let a = keys[0];
  for (const b of keys) {
    if (i <= b[0]) return a === b ? b[1] : a[1] + (b[1] - a[1]) * smooth((i - a[0]) / (b[0] - a[0]));
    a = b;
  }
  return a[1];
};

/** Turns a walker's head towards a place on the deck, a share of the way each frame. */
const steer = (to, k) => H((h, [[x, z], k]) => {
  const { crew } = h.app.game;
  const want = Math.atan2(crew.pos.x - x, crew.pos.z - z);
  crew.yaw += Math.atan2(Math.sin(want - crew.yaw), Math.cos(want - crew.yaw)) * k;
}, [to, k]);

/** Starts from the same career whatever was filmed before. */
const fresh = async () => {
  await H((h) => {
    h.drift(null);
    h.app.view.rig.chase = false;
    if (h.app.pageId === "title") return;
    h.app.game.controls.release();
    h.app.resume();
  });
  if (await page.evaluate(() => window.__GAME_TEST_HOOKS__.app.pageId === "title")) await button("New career").click();
  for (const k of ["w", "a", "s", "d", "Shift", "c", "e"]) await up(k);
  await page.mouse.up();
  await place(W / 2, HIGH / 2);
  await H((h) => {
    const g = h.app.game;
    g.state.voyage = null;
    g.state.ship.faults = [];
    h.travel("vitrea");
    h.give("dart");
    g.state.pilot.health = 100;
  });
};
/** Lets the ground load and notices run out. */
const ready = async (seconds = 0) => {
  await H((h, s) => {
    h.settle();
    if (s) h.step(s, false);
    h.settle();
    for (const p of document.querySelectorAll(".notices p")) p.remove();
  }, seconds);
};

// ---- Scenes ---------------------------------------------------------------

/** Skims a world behind a ship at full throttle. */
const skim = async (name, text, { body, ship, site = 0, height, frames, boost = true, turn, east = 0, back = 900, sun = null, view = null }) => {
  await fresh();
  await H((h, o) => {
    const g = h.app.game;
    if (g.state.body !== o.body) h.travel(o.body);
    h.give(o.ship);
    const free = g.place.planet.sites.filter((x) => !x.guards.length);
    // With a height for the sun given, sites are taken in order of how near they are to it.
    const light = (x) => {
      const d = g.place.sun(g.state.time);
      return Math.abs(d.x * x.dir.x + d.y * x.dir.y + d.z * x.dir.z - o.sun);
    };
    if (o.sun !== null) free.sort((a, b) => light(a) - light(b));
    const s = free[o.site];
    h.hover(s.id, o.height, o.back, o.east);
    h.app.view.rig.chase = true;
  }, { body, ship, site, height, back, east, sun });
  await ready();
  await down("w");
  if (boost) await down("Shift");
  await H((h, o) => {
    for (let i = 0; i < 40; i++) {
      for (let k = 0; k < 6; k++) h.skim(o);
      h.step(0.1, false);
    }
  }, height);
  await ready();
  await cut(name);
  if (view) await H((h, [v, n]) => h.drift({ level: true, ...v }, n), [view, frames]);
  await roll(frames, async (i) => {
    if (i === 34) await say(text, 2);
    await nudge(turn(i));
    await H((h, height) => h.skim(height), height);
  });
  await up("w");
  if (boost) await up("Shift");
};

const scenes = {
  async title() {
    await place(1250, 420);
    await cut("title");
    await glide(1150, 640, 60);
    await glide(...(await spot(button("Controls"))), 64);
    await glide(...(await spot(button("Settings"))), 50);
    await glide(...(await spot(button("Load a save"))), 50);
    await glide(...(await spot(button("New career"))), 60);
    mark("click");
    await glide(mx + 60, my + 18, 60);
  },
  async fly() {
    await skim("fly", "Flying the Dart by hand", { body: "vitrea", ship: "dart", site: 3, height: 26, frames: 400, turn: curve([[0, -0.6], [60, -2.4], [150, 2.6], [250, 2.2], [330, -1.6], [400, -0.5]]) });
  },
  async scan() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      const down = g.ship.pos.clone().negate().normalize();
      const along = down.clone().cross(g.ship.right).normalize();
      if (along.dot(g.ship.forward) < 0) along.negate();
      const see = along.multiplyScalar(0.82).add(down.multiplyScalar(0.57)).normalize();
      g.ship.quat.premultiply(g.ship.quat.clone().setFromUnitVectors(g.ship.forward, see));
      h.app.view.rig.chase = true;
    });
    await ready(1);
    await down("w");
    await wait(3);
    await H((h) => h.tap("scan"));
    await wait(4.2);
    await H((h) => h.settle());
    await cut("scan");
    await say("Scanning the moon for ore", 1.8);
    for (let i = 0; i < 240 && !(await H((h) => h.app.pageId)); i++) await roll(1, () => nudge(0.5));
    mark("open");
    await up("w");
    await place(980, 470);
    const rows = page.locator('[data-key^="s-"]');
    await hit(rows.nth(1), 34, 12);
    await hit(rows.nth(3), 28, 12);
    await hit(rows.nth(5), 28, 12);
    await hit(page.locator('[data-key="mark"]').or(rows.nth(6)).first(), 40, 40);
  },
  async land() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.hover(s.id, 75);
    });
    await ready(5);
    await H((h) => {
      const g = h.app.game;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.hover(s.id, 24);
      h.tap("land");
      h.step(0.5, false);
    });
    await ready();
    await cut("land");
    await H((h) => h.drift({ level: true, turn: [0.55, 1.85, 1.7], far: [3.4, 3.3, 1.35], high: [-0.1, 0.12], lift: [0.05, 0.05], side: [0.2, 0] }, 420));
    await say("Landing assist", 2.4);
    for (let i = 0; i < 900 && !(await H((h) => h.app.game.ship.landed)); i++) await roll(1);
    mark("touchdown");
    await roll(150);
  },
  async walk() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.descend(s.id);
      h.step(6, false);
      g.crew.mode = "walk";
      g.crew.pos.set(0, 0, -2.2);
      g.crew.yaw = Math.PI;
      g.crew.pitch = -0.02;
    });
    await ready();
    await down("w");
    await wait(0.3);
    await cut("walk");
    await say("Unstrap, walk aft, cycle the airlock", 2.2);
    for (let i = 0; i < 200 && (await H((h) => h.app.game.crew.pos.z)) < 4.1; i++) await roll(1);
    await up("w");
    const turn = async (to, n) => {
      const from = await H((h) => h.app.game.crew.yaw);
      const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
      const px = -d / (0.0021 * 1.45);
      await roll(n, (i) => nudge((smooth((i + 1) / n) - smooth(i / n)) * px));
    };
    await turn(-Math.PI / 2, 22);
    mark("airlock");
    await tap("e");
    await turn(Math.PI, 30);
    await down("w");
    await say("Down the ramp onto Vitrea", 2.4);
    for (let i = 0; i < 300 && (await H((h) => h.app.game.crew.mode)) === "walk"; i++) await roll(1, () => nudge(Math.sin(i / 16) * 0.7));
    mark("ground");
    await roll(80, (i) => nudge(curve([[0, 0.7], [30, 0], [80, 0]])(i)));
    await up("w");
  },
  async mine() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.descend(s.id);
      h.out(16);
      // What can be cut nearby is worked out a moment after arriving.
      h.step(1.5, false);
      const v = g.sys.veins.list.filter((x) => x.left > 4 && x.kind === "ore").sort((a, b) => a.pos.distanceTo(g.crew.pos) - b.pos.distanceTo(g.crew.pos))[0];
      const ship = g.ship.pos.clone().sub(v.pos).normalize();
      const side = ship.clone().cross(g.up);
      g.crew.pos.copy(v.pos).addScaledVector(ship, -8.4).addScaledVector(side, 1.4).setLength(v.pos.length());
      window.__vein = v;
      h.step(7, false);
      h.lookAt(v.pos);
    });
    await ready();
    const aim = (k) => H((h, k) => {
      const g = h.app.game;
      const { crew, up } = g;
      const eye = g.eye();
      const to = window.__vein.pos.clone().sub(eye.pos).normalize();
      const flat = to.clone().addScaledVector(up, -to.dot(up)).normalize();
      crew.facing.lerp(flat, k).normalize();
      crew.pitch += (Math.asin(to.dot(up)) - crew.pitch) * k;
    }, k);
    await down("w");
    await H((h) => h.step(0.2, false));
    await cut("mine");
    await say("Cutting ore with the hand cutter", 2.4);
    for (let i = 0; i < 160 && (await H((h) => h.app.game.crew.pos.distanceTo(window.__vein.pos))) > 3.7; i++) await roll(1, () => aim(0.1));
    await up("w");
    await page.mouse.down();
    mark("beam");
    await down("d");
    await roll(170, () => aim(0.12));
    await up("d");
    await page.mouse.up();
    mark("cut");
    await roll(110, (i) => nudge(curve([[0, 0.6], [40, 3], [110, 3.4]])(i), i < 40 ? -1.4 : 0));
  },
  async trade() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      g.state.ship.cargo = { cryoisotope: 14, nickel: 9 };
      const p = g.place.ports[0];
      h.face(p.core.clone(), 640, 60);
    });
    await ready(5);
    await H((h) => {
      const g = h.app.game;
      const p = g.place.ports[0];
      const across = p.toward.clone().cross(p.up);
      g.ship.pos.copy(p.core).addScaledVector(p.toward, -330).addScaledVector(across, 130).addScaledVector(p.up, 50);
      h.face(p.core.clone(), g.ship.pos.distanceTo(p.core), 0);
      h.app.view.rig.chase = true;
    });
    await ready();
    await down("w");
    await wait(1.2);
    await cut("dock");
    await say("Docking at Harrow Freeport", 2);
    await roll(215, async (i) => {
      await nudge(i < 60 ? 2.6 : 0);
      if (i >= 60) await H((h) => h.track(h.app.game.place.ports[0].core, 0.012));
    });
    await up("w");
    mark("clamp");
    await wrap();
    await H((h) => {
      const g = h.app.game;
      const p = g.place.ports[0];
      g.ship.pos.copy(p.pos).addScaledVector(p.toward, -300);
      g.ship.vel.set(0, 0, 0);
      h.step(0.1, false);
      h.tap("use");
      h.step(0.1);
    });
    await place(620, 760);
    await ready();
    await cut("market");
    await say("Prices move as you trade", 2);
    const sell = page.locator('[data-key^="sa-"]');
    await hit(sell.first(), 112, 0);
    mark("sold");
    await glide(mx + 40, my + 30, 14);
    await hit(sell.first(), 26, 14);
    await hit(page.getByRole("tab", { name: "Shipyard" }), 40, 70);
  },
  async mule() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      h.give("mule");
      g.state.ship.cargo = { titanium: 160, food: 90, components: 60 };
      g.ship.pos.setLength(g.place.planet.radius + 5000);
    });
    await ready(5);
    await H((h) => {
      const { crew } = h.app.game;
      crew.mode = "walk";
      crew.pos.set(0, 0, -3.6);
      crew.yaw = Math.PI;
      crew.pitch = 0.04;
    });
    await down("w");
    await wait(0.4);
    await ready();
    await cut("mule");
    await say("The Mule's cargo hold", 2);
    await roll(230, (i) => nudge(curve([[0, 0], [110, 0.1], [170, 1.6], [230, 3.6]])(i)));
    await up("w");
  },
  async horizon() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      h.give("horizon");
      g.ship.pos.setLength(g.place.planet.radius + 5000);
    });
    await ready(5);
    await H((h) => {
      const { crew } = h.app.game;
      crew.mode = "walk";
      crew.pos.set(0.75, 3.2, 3.9);
      crew.yaw = 0.05;
      crew.pitch = -0.08;
    });
    await ready();
    await down("w");
    await wait(0.3);
    await cut("horizon");
    await say("The Horizon's scanning lab", 2);
    // Out of the quarters, up to the table, then round it with the table kept in front.
    await roll(230, async (i) => {
      const z = await H((h) => h.app.game.crew.pos.z);
      if (z > -2.2) {
        await H((h) => {
          const { crew } = h.app.game;
          const want = Math.atan2(crew.pos.x, crew.pos.z + 2.6);
          if (crew.pos.z > -1) crew.yaw += (Math.max(-0.4, Math.min(0.4, want)) - crew.yaw) * 0.06;
        });
        return;
      }
      if (clip.marks.round === undefined) {
        mark("round");
        await down("d");
        await up("w");
      }
      const n = i - clip.marks.round;
      if (n < 24) await nudge(-2.6);
      if (n === 24) {
        await down("w");
        await up("d");
      }
      // Between the table and the bench, to the bridge.
      if (n >= 24) await steer(n < 62 ? [1.75, -6.8] : [0, -9.5], n < 62 ? 0.1 : 0.07);
    });
    await up("d");
    await up("w");
  },
  async vanguard() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      h.give("vanguard");
      g.ship.pos.setLength(g.place.planet.radius + 5000);
    });
    await ready(5);
    await H((h) => {
      const { crew } = h.app.game;
      crew.mode = "walk";
      crew.pos.set(-2.9, 0, -6.9);
      crew.yaw = Math.PI + 0.12;
      crew.pitch = -0.03;
    });
    await ready();
    await down("w");
    await wait(0.3);
    await cut("vanguard");
    await say("The Vanguard's gun corridor", 2);
    // Along the corridor and out into the bay.
    await roll(230, (i) => steer(i < 196 ? [-3.0, 4.8] : [-0.5, 12], 0.05));
    await up("w");
  },
  async cross() {
    await fresh();
    await ready(5);
    await H((h) => {
      h.app.open("nav");
      h.app.page.draw();
    });
    await place(760, 640);
    await cut("plot");
    await say("Plotting a sublight crossing", 2);
    await hit(button(/^Meridian/), 46, 10);
    await hit(button("Economy transfer"), 34, 8);
    await hit(button("Standard burn"), 24, 8);
    await glide(...(await spot(page.locator('[data-key="launch"]'))), 44);
    await glide(mx + 34, my - 6, 40);
    mark("launch");
    await wrap();
    await page.mouse.click(mx, my);
    await H((h) => {
      h.app.game.state.ahead = [];
      h.settle();
      for (const p of document.querySelectorAll(".notices p")) p.remove();
    });
    await cut("burn");
    await H((h) => {
      h.app.audio.play("torch");
      h.drift({ turn: [0.35, 2.3], far: [2.2, 3.1], high: [0.5, 0.9], side: [0.1, 0.25] }, 420);
    });
    await roll(420, (i) => (i === 36 ? say("Torch lit. Days of travel at an hour a second", 3) : undefined));
    await wrap();
    await H((h) => {
      h.drift(null);
      h.step(3, false);
      const { crew } = h.app.game;
      crew.mode = "walk";
      const spot = h.app.game.ship.hull.spots.find((o) => o.def.use === "cryo");
      crew.pos.set(-0.2, 0, spot.reach.z - 2.6);
      crew.yaw = Math.PI - 1.7;
      crew.pitch = -0.1;
    });
    await ready();
    await cut("cryo");
    await say("Cryosleep", 1.6);
    await down("w");
    let there = false;
    await roll(90, async (i) => {
      if (i < 22) return nudge(-9);
      const gap = await H((h, k) => {
        const g = h.app.game;
        const { crew } = g;
        const s = g.ship.hull.spots.find((o) => o.def.use === "cryo");
        const [x, z] = [s.reach.x - crew.pos.x, s.reach.z - crew.pos.z];
        const want = Math.atan2(-x, -z);
        crew.yaw += Math.atan2(Math.sin(want - crew.yaw), Math.cos(want - crew.yaw)) * k;
        crew.pitch += (Math.atan2(s.reach.y - (s.y + 1.64), Math.hypot(x, z)) - crew.pitch) * k * 0.7;
        return Math.hypot(x, z);
      }, 0.09);
      if (gap < 0.95 && !there) {
        there = true;
        await up("w");
      }
    });
    await up("w");
    mark("sleep");
    await tap("e");
    if (!(await H((h) => h.app.game.sys.transit.sleeping))) throw new Error("the pod did not take the pilot");
    // Lying back: the pod holds the player's own controls, so the head is turned through the hooks.
    await roll(140, (i) => H((h, [x, y]) => {
      const { crew } = h.app.game;
      crew.yaw += x;
      crew.pitch += y;
    }, [curve([[0, 0], [40, 0.004], [140, 0.014]])(i), curve([[0, 0.001], [40, 0.004], [140, 0.002]])(i)]));
    await wrap();
    await H((h) => {
      h.until(() => h.app.game.sys.transit.asleep, 5);
      h.until(() => h.app.game.state.voyage === null, 300);
      h.step(6, false);
      const g = h.app.game;
      g.crew.mode = "seat";
      const up = g.up.clone();
      const sun = g.place.sun(g.state.time);
      const to = g.ship.pos.clone().set(sun.x, sun.y, sun.z);
      const flat = to.addScaledVector(up, -to.dot(up)).normalize().applyAxisAngle(up, 2.2);
      g.ship.quat.setFromUnitVectors(g.ship.pos.clone().set(0, 0, -1), flat);
      const tilt = g.ship.up.clone();
      g.ship.quat.premultiply(g.ship.quat.clone().setFromUnitVectors(tilt.addScaledVector(flat, -tilt.dot(flat)).normalize(), up));
    });
    await ready(1);
    await cut("arrive");
    await H((h) => h.drift({ level: true, turn: [-0.9, 0.5], far: [2.6, 3], high: [1.1, 0.8], side: [0.15, 0.15] }, 230));
    await down("w");
    await say("Meridian, locked to its star", 2);
    await roll(230);
    await up("w");
  },
  async trouble() {
    /**
     * One pass of a fight. The foe is a real one that thinks and shoots for itself, and it is led along `path`, in metres
     * ahead, right and up of where the Vanguard first pointed, so that it stays close enough to see.
     */
    const fight = async (name, frames, { foe, path, tilt, camera, limit, text, kill }) => {
      await fresh();
      await H((h, [foe, tilt]) => {
        const g = h.app.game;
        h.give("vanguard");
        g.ship.pos.setLength(g.place.planet.radius + 7000);
        g.sys.enemies.enter();
        h.app.view.rig.chase = false;
        const flat = g.ship.forward.addScaledVector(g.up, -g.ship.forward.dot(g.up)).normalize();
        h.face(g.ship.pos.clone().addScaledVector(flat.addScaledVector(g.up, tilt).normalize(), 100), 100);
        const f = g.ship.forward;
        window.__axes = [f, g.ship.right, g.ship.up];
        window.__foe = foe;
        window.__film.foe = null;
      }, [foe, tilt]);
      await ready(6);
      const lead = (i, first) => H((h, [k, first, limit]) => {
        const g = h.app.game;
        const [f, r, u] = window.__axes;
        const want = g.ship.pos.clone().addScaledVector(f, k[0]).addScaledVector(r, k[1]).addScaledVector(u, k[2]);
        const list = g.sys.enemies.list;
        if (first) {
          const e = g.sys.enemies.spawn(window.__foe, want, null, true);
          e.hull = 1e4;
          e.shield = 0;
        }
        const e = list[0];
        if (!e) return;
        e.pos.lerp(want, first ? 1 : 0.12);
        h.track(e.pos, limit);
        g.sys.combat.charge = 100;
        g.state.ship.shield = Math.max(g.state.ship.shield, 60);
      }, [path(i), first, limit]);
      await H((h) => {
        const g = h.app.game;
        g.controls.press("forward");
      });
      await down("w");
      await lead(0, true);
      await page.mouse.down();
      for (let i = 0; i < 20; i++) {
        await lead(0);
        await H((h) => h.step(1 / 60, false));
      }
      await cut(name);
      if (camera) await H((h, [c, n]) => h.drift(c, n), [camera, frames]);
      if (text) await say(text, 2);
      const kills = await H((h) => h.app.game.state.log.kills);
      await roll(frames, async (i) => {
        if (i === kill) await H((h) => {
          for (const f of h.app.game.sys.enemies.list) f.hull = 1;
        });
        await lead(i);
        if (kill && clip.marks.kill === undefined && (await H((h) => h.app.game.state.log.kills)) > kills) mark("kill");
      });
      await page.mouse.up();
      await up("w");
    };
    await fight("raid", 230, { foe: "raider", tilt: -0.24, limit: 0.016, path: (i) => [46 + 10 * Math.sin(i / 40), 16 - i * 0.3, 9 + 4 * Math.sin(i / 23)], camera: { turn: [-1.35, -0.35], far: [2.6, 1.7], high: [0.5, 0.65], look: [0.6, 0.45] }, text: "Raiders on the way in" });
    await fight("guns", 170, { foe: "raider", tilt: -0.1, limit: 0.02, path: (i) => [80, 30 - i * 0.5, 8], camera: { turn: [2.5, 3.5], far: [1.7, 1.9], high: [0.25, 0.5], lift: [0.05, 0.05], side: [0.1, 0.1] } });
    await fight("swing", 170, { foe: "corvette", tilt: -0.24, limit: 0.02, path: (i) => [95, 60 - i * 0.75, 16 - i * 0.1], camera: { turn: [0.15, -0.55], far: [2.5, 2.1], high: [0.75, 0.55], look: [0.42, 0.42] } });
    await fight("kill", 260, { foe: "corvette", tilt: -0.24, limit: 0.02, path: (i) => [105 - i * 0.12, 40 - i * 0.35, 14], camera: { turn: [0.5, -0.3, -0.25], far: [2.2, 2.2, 1.35], high: [0.6, 0.45], look: [0.5, 0.5] }, kill: 110 });
  },
  async verdance() {
    await skim("verdance", "Verdance", { body: "verdance", ship: "horizon", site: 4, height: 34, frames: 230, turn: curve([[0, 0.4], [115, -1.4], [230, 1.6]]) });
  },
  async cinder() {
    await skim("cinder", "Cinder", { body: "cinder", ship: "vanguard", site: 0, sun: 0.45, height: 26, frames: 230, view: { turn: [0.75, 0.2], far: [2.3, 2.6], high: [0.35, 0.6], side: [0.1, 0] }, turn: curve([[0, -0.3], [115, 1.5], [230, 1.8]]) });
  },
  async carthage() {
    await skim("carthage", "Carthage", { body: "carthage", ship: "dart", site: 1, sun: 0.5, height: 44, frames: 230, view: { turn: [1.1, 0.4], far: [3, 3.2], high: [0.3, 0.6], side: [0.2, 0] }, turn: curve([[0, 0.3], [115, -1.2], [230, 0.2]]) });
  },
  async giant() {
    await fresh();
    await H((h) => {
      const g = h.app.game;
      h.travel("keraunos");
      h.step(0.1, false);
      const to = h.app.view.world.heavens.sky.orbs.get("tempest").material.uniforms.uDir.value;
      const site = [...g.place.planet.sites].sort((a, b) => Math.abs(to.dot(a.dir) - 0.34) - Math.abs(to.dot(b.dir) - 0.34))[0];
      h.descend(site.id);
      const flat = to.clone().addScaledVector(g.up, -to.dot(g.up)).normalize();
      const side = flat.clone().cross(g.up);
      h.out();
      g.crew.pos.copy(g.ship.pos).addScaledVector(flat, -34).addScaledVector(side, -11).setLength(g.ship.pos.length());
      h.step(6, false);
      h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000));
      g.crew.pitch *= 0.55;
    });
    await ready();
    await down("w");
    await wait(0.4);
    await cut("giant");
    await roll(400, async (i) => {
      if (i === 40) await say("Keraunos, under the ringed giant Tempest", 3);
      await nudge(curve([[0, 2], [70, 0.4], [150, 0.15], [400, 0.1]])(i));
    });
    await up("w");
  },
};

const t0 = Date.now();
for (const [name, scene] of Object.entries(scenes)) {
  if (only && !only.includes(name)) continue;
  try {
    await scene();
    await wrap();
  } catch (e) {
    failed.push(name);
    clip = null;
    console.log("FAILED", name, String(e.stack ?? e).slice(0, 600));
  }
}
await browser.close();
stop();
console.log(`${Object.values(clips).reduce((n, c) => n + c.to, 0)} frames in ${Object.keys(clips).length} clips, ${Math.round((Date.now() - t0) / 1000)} s`, "failed:", failed, "console errors:", errors);
process.exitCode = failed.length || errors.length ? 1 : 0;
