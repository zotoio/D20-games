import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CUES, FPS } from "../src/content/intro.ts";
import { hooks, launch, open, ready, serve } from "./lib.mjs";

/**
 * Plays the production build in a real browser, from the title page to a wreck, and records what happened.
 * Usage: pnpm build && pnpm qa      QA_URL=http://host:port pnpm qa  tests a server that is already running
 */
const root = path.resolve(import.meta.dirname, "..");
const shots = path.join(root, "artifacts/qa");
await mkdir(shots, { recursive: true });
const SEED = 1977;
const { base, stop } = await serve();
const url = `${base}/play/?qa=1&seed=${SEED}`;

const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: !!pass, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${checks.at(-1).detail}`);
};

const browser = await launch();
const { ctx, page, errors } = await open(browser, url, { strict: true });
const H = (fn, arg) => hooks(page, fn, arg);
const diag = () => H((h) => h.getDiagnostics());
const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.jpg`), type: "jpeg", quality: 80, timeout: 120_000 });
const click = (name) => page.getByRole("button", { name }).click();
/** Distinct colours in the drawn frame. A blank or flat canvas scores near zero. */
const variety = () =>
  H((h) => {
    h.step(1 / 60);
    const gl = h.app.stage.renderer.getContext();
    const n = 64;
    const px = new Uint8Array(n * n * 4);
    const seen = new Set();
    for (let k = 0; k < 9; k++) {
      gl.readPixels(Math.floor((gl.drawingBufferWidth - n) * ((k % 3) / 2)), Math.floor((gl.drawingBufferHeight - n) * (0.2 + 0.3 * Math.floor(k / 3))), n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i += 4) seen.add((px[i] >> 3) | ((px[i + 1] >> 3) << 5) | ((px[i + 2] >> 3) << 10));
    }
    return seen.size;
  });
let part = "";
const section = async (name, f) => {
  part = name;
  console.log(`\n${name}`);
  try {
    await f();
  } catch (e) {
    check(`${name}: ran to the end`, false, String(e.message ?? e).slice(0, 500));
    await shot(`failed-${name.replace(/\W+/g, "-")}`).catch(() => undefined);
  }
};
const peak = { calls: 0, triangles: 0 };

try {
  await section("title", async () => {
    let d = await diag();
    check("WebGL 2 canvas", /WebGL 2/.test(d.webgl), d.webgl);
    check("opens on the title page", d.page === "title" && (await page.title()) === "Helios Drift");
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 60_000 });
    const view = () => H((h) => ({ ...h.getDiagnostics().game, at: h.app.game.ship.pos.toArray().map(Math.round), eyes: { ...h.app.view.eyes }, film: h.app.film !== null }));
    const a = await view();
    await page.waitForTimeout(1500);
    const b = await view();
    check("the menu is a live view from the pilot's seat", a.mode === "seat" && !a.docked && String(a.at) !== String(b.at) && b.eyes.open === 1, { a: a.at, b: b.at });
    check("automated runs go straight to the menu", !a.film);
    await shot("title");
    await click("New career");
    d = await diag();
    check("starts a career from the seed in the address", d.page === null && d.game.seed === SEED && d.game.ship === "dart", d.game);
  });

  await section("real keys and mouse", async () => {
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().locked, null, { timeout: 15_000 }).catch(() => undefined);
    let d = await diag();
    check("pointer lock engages", d.locked);
    const nose = () => H((h) => h.app.game.ship.forward.toArray());
    await page.keyboard.down("w");
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.game.sys.flight.speed > 20, null, { timeout: 40_000 }).catch(() => undefined);
    await page.keyboard.up("w");
    d = await diag();
    check("W opens the throttle", d.game.speed > 20, { speed: d.game.speed });
    const from = await nose();
    await page.mouse.move(400, 250);
    await page.mouse.move(640, 250, { steps: 5 });
    await page.waitForTimeout(1500);
    const to = await nose();
    const turned = Math.acos(Math.min(1, from[0] * to[0] + from[1] * to[1] + from[2] * to[2]));
    check("the mouse steers", turned > 0.05, { radians: +turned.toFixed(2) });
    check("sound is running", d.audio);
    await page.keyboard.press("v");
    await page.waitForTimeout(700);
    await shot("chase");
    check("V switches to the chase view", await H((h) => h.app.view.rig.chase));
    await page.keyboard.press("v");
    await page.keyboard.down("x");
    await page.waitForTimeout(1200);
    await page.keyboard.up("x");
    await page.keyboard.press("t");
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.pageId === "scan", null, { timeout: 90_000 });
    d = await H((h) => ({ sites: h.app.game.sys.scanner.known.length, data: h.app.game.state.data, target: h.app.game.state.target }));
    check("T scans the moon from orbit and opens the map", d.sites > 5 && d.data > 0 && d.target, d);
    await shot("scan");
    await page.keyboard.press("Escape");
    check("Escape closes a page", (await diag()).page === null);
    await H((h) => h.manual(true));
    await H((h) => {
      h.app.game.controls.release();
      h.step(1.5);
    });
    await shot("overlay");
  });

  await section("land, walk, mine, stow", async () => {
    const landed = await H((h) => h.descend(h.app.game.state.target.split("/")[1]));
    const d = await diag();
    check("the landing assist sets her down without damage", landed && d.game.landed && d.game.hull === 110, { hull: d.game.hull });
    await H((h) => h.step(0.5));
    await shot("landed");
    const walked = await H((h) => {
      const { crew, ship } = h.app.game;
      h.tap("seat");
      const up = crew.mode;
      h.step(0.2);
      const lock = ship.hull.spots.find((s) => s.def.use === "airlock");
      return { up, lock: [lock.reach.x, lock.reach.z] };
    });
    await shot("interior-dart");
    const out = await H((h) => {
      const { crew, ship, sys } = h.app.game;
      h.walk(0, 4.2);
      crew.yaw = -Math.PI / 2;
      h.step(0.2);
      const prompt = sys.boarding.focus?.prompt;
      h.tap("use");
      h.until(() => ship.ramp === 1, 6);
      h.walk(0, 14);
      return { prompt, mode: crew.mode };
    });
    check("F unstraps, the airlock cycles, and the ramp leads outside", walked.up === "walk" && out.prompt === "Cycle the airlock" && out.mode === "foot", { ...walked, ...out });
    const mined = await H((h) => {
      const g = h.app.game;
      h.step(1, false);
      const near = g.sys.veins.list.filter((v) => v.left > 0 && v.kind === "ore").sort((a, b) => a.pos.distanceTo(g.crew.pos) - b.pos.distanceTo(g.crew.pos));
      for (const v of near) {
        if (g.sys.hold.spare <= 0) break;
        g.crew.pos.copy(v.pos).addScaledVector(g.crew.facing, -3).setLength(v.pos.length());
        h.lookAt(v.pos);
        g.controls.fire = true;
        h.step(5, false);
      }
      return Object.values(g.state.pilot.carried).reduce((a, b) => a + b, 0);
    });
    await H((h) => {
      const g = h.app.game;
      const v = g.sys.veins.list.filter((x) => x.left > 2 && x.kind === "ore")[0];
      g.state.pilot.carried = { nickel: 5 };
      g.crew.pos.copy(v.pos).addScaledVector(g.crew.facing, -3.4).setLength(v.pos.length());
      h.lookAt(v.pos);
      g.controls.fire = true;
      h.step(0.7);
      g.controls.fire = false;
    });
    await shot("mining-on-foot");
    check("the hand cutter fills the suit", mined >= 24, { units: mined });
    await H((h) => {
      h.tap("scan");
      h.step(1.6);
    });
    await shot("ping");
    await page.keyboard.press("v");
    const seen = await H((h) => {
      const { controls, crew } = h.app.game;
      const { pilot, rig } = h.app.view;
      controls.press("forward");
      h.step(0.8);
      controls.lift("forward");
      const { ship } = h.app.game;
      const { lamp: light, camera } = h.app.stage;
      const lit = ship.lamp;
      ship.lamp = true;
      h.step(1 / 60);
      const helmet = light.intensity > 0 && light.position.distanceTo(rig.eye.pos) < 0.5;
      ship.lamp = lit;
      h.step(1 / 60);
      return { chase: rig.chase, visible: pilot.group.visible, gap: camera.position.distanceTo(crew.pos), helmet };
    });
    await shot("pilot");
    await page.keyboard.press("v");
    const back = await H((h) => {
      h.step(1 / 60);
      return h.app.view.pilot.group.visible;
    });
    check("seen from behind, the lamp shines from the helmet", seen.helmet);
    check("V shows the pilot from behind on foot, and V again goes back", seen.chase && seen.visible && seen.gap > 2 && !back, { ...seen, back });
    const stowed = await H((h) => {
      const g = h.app.game;
      const r = g.ship.hull.ramp;
      const away = g.ship.toWorld({ x: r.x + r.dx * (r.length + 3), y: 0, z: r.z + r.dz * (r.length + 3) });
      g.crew.pos.copy(away);
      g.crew.facing.set(-r.dx, 0, -r.dz).applyQuaternion(g.ship.quat);
      g.crew.vel.set(0, 0, 0);
      g.controls.press("forward");
      const ok = h.until(() => g.crew.mode === "walk", 8);
      g.controls.release();
      return { ok, cargo: g.state.ship.cargo };
    });
    check("walking up the ramp stows the ore", stowed.ok && Object.keys(stowed.cargo).length > 0, stowed);
  });

  await section("station trading", async () => {
    const near = await H((h) => {
      const g = h.app.game;
      g.crew.mode = "seat";
      g.ship.rampDown = false;
      h.step(3, false);
      h.tap("up");
      h.step(2, false);
      const p = g.place.ports[0];
      g.ship.landed = false;
      h.face(p.core.clone(), 900, 60);
      h.settle();
      h.step(0.6);
      return g.sys.boarding.focus?.prompt ?? null;
    });
    await shot("station-approach");
    const docked = await H((h) => {
      const g = h.app.game;
      const p = g.place.ports[0];
      g.ship.pos.copy(p.pos).addScaledVector(p.toward, -300);
      g.ship.vel.set(0, 0, 0);
      h.step(0.2, false);
      const prompt = g.sys.boarding.focus?.prompt;
      h.tap("use");
      h.step(0.2);
      return { prompt, page: h.app.pageId };
    });
    check("E docks at a station in reach", near === null && /^Dock at/.test(docked.prompt) && docked.page === "station", docked);
    await shot("market");
    let before = (await diag()).game.credits;
    await page.locator('[data-key^="sa-"]').first().click();
    let after = (await diag()).game;
    check("selling pays", after.credits > before, { before, after: after.credits });
    const drop = await H((h) => {
      const t = h.app.game.sys.trade;
      const c = Object.keys(h.app.game.state.shelves.harrow)[0];
      h.app.game.state.ship.cargo = { [c]: 40 };
      const a = t.price(c, 1, "sell");
      t.sell(c, 40);
      return [a, t.price(c, 1, "sell")];
    });
    check("prices fall as you sell", drop[1] < drop[0], drop);
    await H((h) => {
      h.app.game.state.credits += 3000;
      h.app.page.draw();
    });
    await page.getByRole("tab", { name: "Contracts" }).click();
    await shot("contracts");
    await page.locator('[data-key^="c-"]:not(:disabled)').first().click();
    check("a contract can be taken", (await H((h) => h.app.game.state.contracts.length)) === 1);
    await page.getByRole("tab", { name: "Workshop" }).click();
    await page.getByRole("button", { name: "Fit Sensor suite" }).click();
    check("an upgrade can be fitted", (await H((h) => h.app.game.state.ship.upgrades.sensors)) === 1);
    await shot("workshop");
    await page.getByRole("tab", { name: "Shipyard" }).click();
    await shot("shipyard");
    await click("Undock");
    after = (await diag()).game;
    check("undocking casts off", !after.docked && after.speed > 5, { speed: after.speed });
    before = await H((h) => {
      h.app.view.rig.chase = true;
      h.step(2.4);
      h.app.view.rig.chase = false;
      return 0;
    });
    await shot("station-departure");
  });

  await section("sublight crossing and cryosleep", async () => {
    await H((h) => {
      h.app.open("nav");
      h.app.page.draw();
    });
    await click(/^Meridian/);
    await click("Constant burn");
    await shot("route-planner");
    await click("Economy transfer");
    const plan = await H((h) => {
      const t = h.app.game.sys.transit;
      return ["drift", "cruise", "sprint"].map((p) => {
        const j = t.plan("meridian", p);
        return { days: +(j.duration / 86400).toFixed(1), fuel: +j.fuel.toFixed(1), dv: Math.round(j.dv / 1000) };
      });
    });
    check("slow routes save fuel and fast ones save time", plan[0].days > plan[1].days && plan[1].days > plan[2].days && plan[0].fuel < plan[1].fuel && plan[1].fuel < plan[2].fuel, plan);
    await click("Standard burn");
    await page.locator('[data-key="launch"]').click();
    await H((h) => {
      h.app.game.state.ahead = [];
      h.settle();
      h.app.view.rig.chase = true;
      h.step(3);
    });
    await shot("transit-burn");
    const d = await diag();
    check("the torch lights and the crossing takes time", d.game.voyage?.to === "meridian" && d.game.voyage.along > 0 && d.game.voyage.along < 0.5, d.game.voyage);
    const awake = await H((h) => {
      h.app.view.rig.chase = false;
      const g = h.app.game;
      const air = g.state.ship.supplies;
      const day = g.state.time;
      h.tap("seat");
      h.step(2, false);
      return { mode: g.crew.mode, air: (air - g.state.ship.supplies) / ((g.state.time - day) / 86400) };
    });
    check("the pilot can walk about while the autopilot flies", awake.mode === "walk", awake);
    const pod = await H((h) => {
      const prompt = h.stand("cryo");
      h.step(0.3);
      return prompt;
    });
    await shot("cryo-pod");
    const slept = await H((h) => {
      const g = h.app.game;
      h.tap("use");
      h.step(1.4);
      return { sleeping: g.sys.transit.sleeping };
    });
    await shot("cryo-sleep");
    const rate = await H((h) => {
      const g = h.app.game;
      h.until(() => g.sys.transit.asleep, 5);
      const air = g.state.ship.supplies;
      const day = g.state.time;
      h.step(0.5, false);
      const r = { rate: g.sys.clock.rate, air: (air - g.state.ship.supplies) / ((g.state.time - day) / 86400) };
      h.until(() => g.state.voyage === null, 200);
      h.step(4, false);
      return { ...r, body: g.state.body, awake: !g.sys.transit.sleeping, crossings: g.state.log.crossings };
    });
    check("the cryo-pod compresses time and saves air", pod && slept.sleeping && rate.rate > 3600 && rate.air < awake.air * 0.2, { pod, ...rate, airAwake: awake.air });
    check("she arrives and the pilot wakes", rate.body === "meridian" && rate.awake && rate.crossings === 1, rate);
    await H((h) => {
      h.app.game.crew.mode = "seat";
      h.settle();
      h.step(0.5);
    });
    await shot("arrival");
  });

  await section("trouble in the lane", async () => {
    for (const id of ["distress", "derelict", "interdiction", "breach", "patrol", "syndicate"]) {
      const r = await H((h, id) => {
        const g = h.app.game;
        g.state.voyage = null;
        g.state.ship.faults = [];
        h.travel("vitrea");
        h.give("vanguard");
        const no = g.sys.transit.launch("verdance", "cruise");
        g.state.ahead = [{ id, along: 0.3 }];
        h.until(() => g.sys.transit.halted, 40);
        h.step(1.2);
        return { no, now: g.sys.encounters.current?.id, task: g.sys.encounters.current?.run.task, foes: g.sys.enemies.list.length, hulks: g.place.hulks.length, faults: g.state.ship.faults };
      }, id);
      await shot(`lane-${id}`);
      const real = { distress: r.hulks === 1, derelict: r.hulks === 1, interdiction: r.foes > 0, breach: r.faults.includes("life"), patrol: r.foes > 0, syndicate: r.foes > 0 }[id];
      check(`${id} stops the ship with something to do`, r.now === id && r.task && real, r);
    }
    const fixed = await H((h) => {
      const g = h.app.game;
      g.sys.enemies.enter();
      g.state.ship.faults = [];
      g.sys.damage.fault("life");
      const prompt = h.stand("repair", (s) => s.def.fixes?.includes("life"));
      g.controls.press("use");
      h.step(0.8);
      return prompt;
    });
    await shot("damage-control");
    const r = await H((h) => {
      const g = h.app.game;
      h.until(() => !g.state.ship.faults.includes("life"), 14);
      g.controls.release();
      g.crew.mode = "seat";
      h.tap("resume");
      const under = g.sys.transit.moving;
      return { faults: g.state.ship.faults, under };
    });
    check("holding E at the panel mends the fault, and J resumes", fixed && !r.faults.includes("life") && r.under, { fixed, ...r });
    const power = await H((h) => {
      const g = h.app.game;
      const prompt = h.stand("power");
      h.tap("use");
      const page = h.app.pageId;
      h.app.frame(1 / 60);
      return { prompt, page, held: h.app.page?.pauses, budget: g.sys.boarding.budget };
    });
    await shot("power");
    await page.locator('[data-key="weapons+"]').click();
    const pips = await H((h) => ({ ...h.app.game.state.ship.power }));
    check("the junction room routes power while the clock runs", power.page === "power" && power.held === false && power.budget === 8 && pips.weapons === 3, { ...power, pips });
    await page.keyboard.press("Escape");
  });

  await section("eight biomes", async () => {
    const worlds = { cinder: "volcanic", vitrea: "crystal ice moon", verdance: "jungle", nereid: "frozen ocean", keraunos: "storm moon", meridian: "twilight", carthage: "wasteland" };
    const palette = {};
    for (const [body, what] of Object.entries(worlds)) {
      const r = await H((h, body) => {
        const g = h.app.game;
        h.travel(body);
        h.give("dart");
        g.state.pilot.health = 100;
        g.state.pilot.oxygen = 600;
        const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length) ?? g.place.planet.sites[0];
        const ok = h.descend(s.id);
        h.out(14);
        g.crew.facing.applyAxisAngle(g.up, 0.35);
        h.settle();
        h.step(0.6);
        return { ok, biome: g.place.biome.name, gravity: g.place.biome.gravity, hazards: Object.entries(g.place.biome.hazards).filter(([, v]) => v > 0).map(([k]) => k), growth: g.place.grove !== null };
      }, body);
      const colours = await variety();
      await shot(`biome-${body}`);
      const d = await diag();
      peak.calls = Math.max(peak.calls, d.calls);
      peak.triangles = Math.max(peak.triangles, d.triangles);
      palette[body] = await H((h) => {
        h.step(1 / 60);
        const gl = h.app.stage.renderer.getContext();
        const px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const s = [0, 0, 0];
        for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) s[k] += px[i + k];
        return s.map((v) => Math.round(v / (px.length / 4)));
      });
      check(`${what}: land and stand on it`, r.ok && d.game.mode === "foot" && colours > 90, { ...r, colours, mean: palette[body] });
    }
    const giant = await H((h) => {
      const g = h.app.game;
      h.travel("keraunos");
      h.step(0.1);
      const orb = h.app.view.world.heavens.sky.orbs.get("tempest");
      const to = orb.material.uniforms.uDir.value;
      const site = [...g.place.planet.sites].sort((a, b) => Math.abs(to.dot(a.dir) - 0.4) - Math.abs(to.dot(b.dir) - 0.4))[0];
      h.descend(site.id);
      h.out(14);
      h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000));
      g.crew.pitch *= 0.6;
      h.settle();
      const gl = h.app.stage.renderer.getContext();
      const n = gl.drawingBufferWidth * gl.drawingBufferHeight * 4;
      const [a, b] = [new Uint8Array(n), new Uint8Array(n)];
      const read = (px) => gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px);
      h.step(0.5);
      read(a);
      // The same frame without it. The difference is how much of the picture it fills.
      orb.material.visible = false;
      h.step(1 / 60);
      read(b);
      orb.material.visible = true;
      h.step(1 / 60);
      let differs = 0;
      for (let i = 0; i < n; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) differs++;
      return { share: +((differs * 4) / n).toFixed(2), height: +g.up.dot(to).toFixed(2) };
    });
    await shot("giant-in-the-sky");
    check("the ringed giant fills the storm moon's sky", giant.share > 0.1, giant);
    const belt = await H((h) => {
      const g = h.app.game;
      h.travel("shards");
      h.give("mule");
      const v = g.sys.veins.list.filter((x) => x.kind === "rock" && x.r > 18).sort((a, b) => a.pos.distanceTo(g.ship.pos) - b.pos.distanceTo(g.ship.pos))[0];
      g.ship.mode = "mining";
      h.face(v.pos, v.r + 170, 0);
      g.controls.fire = true;
      h.step(4, false);
      h.step(0.1);
      g.controls.fire = false;
      return { cargo: { ...g.state.ship.cargo }, weightless: g.place.weightless, rocks: g.place.rocks.length };
    });
    await shot("biome-shards");
    check("asteroid ring: mining lasers fill the hold in zero-g", belt.weightless && Object.values(belt.cargo).some((n) => n > 2), belt);
    const means = Object.values(palette);
    let least = 1e9;
    for (let i = 0; i < means.length; i++) for (let j = 0; j < i; j++) least = Math.min(least, Math.hypot(...means[i].map((v, k) => v - means[j][k])));
    check("no two worlds share a palette", least > 12, { closest: Math.round(least) });
    const orbit = await H((h) => {
      h.travel("verdance");
      h.give("horizon");
      const g = h.app.game;
      g.ship.pos.setLength(g.place.planet.radius + 20_000);
      h.settle();
      h.tap("scan");
      h.step(8, false);
      h.app.resume();
      const down = g.ship.pos.clone().negate().normalize();
      h.app.game.ship.quat.setFromUnitVectors(down.clone().set(0, 0, -1), down);
      h.step(0.3);
      return g.sys.scanner.known.length;
    });
    await shot("orbital-scan");
    check("the Horizon scans from high orbit", orbit > 15, { sites: orbit });
  });

  await section("four ships", async () => {
    const views = { dart: ["helm", "cryo"], mule: ["cargo", "repair", "cryo"], vanguard: ["power", "rearm", "heal"], horizon: ["scan", "refine", "rover", "suit"] };
    for (const [id, uses] of Object.entries(views)) {
      await H((h, id) => {
        const g = h.app.game;
        h.travel("vitrea");
        h.give(id);
        g.ship.pos.setLength(g.place.planet.radius + 5000);
        h.app.view.rig.chase = true;
        h.settle();
        h.step(1.2);
      }, id);
      await shot(`ship-${id}`);
      await H((h) => {
        h.app.view.rig.chase = false;
      });
      const found = [];
      for (const use of uses) {
        const prompt = await H((h, use) => {
          const p = h.stand(use);
          h.step(0.3);
          return p;
        }, use);
        found.push(prompt);
        await shot(`interior-${id}-${use}`);
      }
      const seen = await H((h) => {
        const { hull, def } = h.app.game.ship;
        return { rooms: Object.values(def.interior.rooms).map((r) => r.name), fixtures: hull.spots.length, crates: def.crates };
      });
      check(`${seen.rooms.length} rooms aboard the ${id} can be walked and used`, found.every(Boolean), { ...seen, prompts: found });
    }
  });

  await section("rover, refinery, guardians", async () => {
    const r = await H((h) => {
      const g = h.app.game;
      h.travel("meridian");
      h.give("horizon");
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.descend(s.id);
      const no = g.sys.rover.deploy();
      h.until(() => g.ship.ramp === 1, 5);
      g.sys.rover.mount();
      g.controls.press("forward");
      h.step(3, false);
      g.controls.release();
      h.app.view.rig.chase = true;
      h.step(0.8);
      return { no, driven: Math.round(g.sys.rover.pos.distanceTo(g.ship.pos)) };
    });
    await shot("rover");
    check("the rover drives out of the garage", r.no === null && r.driven > 25, r);
    const made = await H((h) => {
      const g = h.app.game;
      h.app.view.rig.chase = false;
      g.sys.rover.stow();
      g.state.ship.cargo = { silica: 30 };
      h.stand("refine");
      h.tap("use");
      h.app.frame(1 / 60);
      return h.app.pageId;
    });
    await shot("refinery");
    await click("Refine solar silica");
    const cargo = (await diag()).game.cargo;
    check("the onboard refinery turns ore into goods", made === "refine" && cargo.optics === 10, cargo);
    await page.keyboard.press("Escape");
    const guard = await H((h) => {
      const g = h.app.game;
      h.travel("carthage");
      h.give("dart");
      const s = g.place.planet.sites.find((x) => x.guards.length && x.kind === "deposit");
      h.descend(s.id);
      h.out(20);
      h.step(1, false);
      const f = g.sys.enemies.list[0];
      g.crew.tool = "pulse";
      const heart = g.sys.enemies.heart(f);
      g.crew.pos.copy(heart).addScaledVector(g.ship.right, 22).setLength(f.pos.length());
      h.step(0.4, false);
      h.lookAt(g.sys.enemies.heart(f));
      h.settle();
      h.step(0.3);
      return { count: g.sys.enemies.list.length, name: f.def.name };
    });
    await shot("guardian");
    const killed = await H((h) => {
      const g = h.app.game;
      const n = g.state.log.kills;
      g.controls.fire = true;
      const ok = h.until(() => g.state.log.kills > n, 40, () => {
        g.state.pilot.health = 100;
        const f = g.sys.enemies.list[0];
        if (f) h.lookAt(g.sys.enemies.heart(f));
      });
      g.controls.fire = false;
      return ok;
    });
    check("guardians stand over rich veins and can be beaten on foot", guard.count > 0 && killed, guard);
    const fight = await H((h) => {
      const g = h.app.game;
      h.travel("vitrea");
      h.give("vanguard");
      g.ship.pos.setLength(g.place.planet.radius + 9000);
      h.settle();
      g.sys.enemies.spawn("raider", g.ship.pos.clone().addScaledVector(g.ship.forward, 420).addScaledVector(g.ship.right, 60), null, true);
      h.step(0.4, false);
      const f = g.sys.enemies.list[0];
      h.face(f.pos.clone(), f.pos.distanceTo(g.ship.pos));
      g.controls.fire = true;
      h.step(0.35);
      return { hull: f.hull, name: f.def.name };
    });
    await shot("dogfight");
    const won = await H((h) => {
      const g = h.app.game;
      const n = g.state.log.kills;
      const ok = h.until(() => g.state.log.kills > n, 90, () => {
        const f = g.sys.enemies.list[0];
        if (f) h.face(f.pos.clone(), Math.max(250, f.pos.distanceTo(g.ship.pos)));
      });
      g.controls.fire = false;
      h.step(0.4);
      return { ok, shield: Math.round(g.state.ship.shield) };
    });
    check("a raider can be shot down", won.ok, { ...fight, ...won });
  });

  await section("shots do not dazzle", async () => {
    // Multisampling is off at the detail level a software renderer picks, and it is what carries a shader past its edges.
    await H((h) => {
      h.app.change("quality", "medium");
      const g = h.app.game;
      const gl = h.app.stage.renderer.getContext();
      const luma = () => {
        const [w, t] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const px = new Uint8Array(w * t * 4);
        gl.readPixels(0, 0, w, t, gl.RGBA, gl.UNSIGNED_BYTE, px);
        return Float32Array.from({ length: w * t }, (_, i) => (px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722) / 255);
      };
      /** Shares of the picture that `act` turns white, and that it makes much brighter. The worst of a few frames. */
      h.dazzle = (act, frames, gap) => {
        h.settle();
        h.step(1);
        const quiet = luma();
        act();
        const worst = { white: 0, lit: 0, seen: 0 };
        for (let k = 0; k < frames; k++) {
          h.step(gap);
          const now = luma();
          const n = { white: 0, lit: 0, seen: 0 };
          now.forEach((l, i) => {
            if (l > 0.85) n.white++;
            if (quiet[i] > 0.85) n.white--;
            if (l - quiet[i] > 0.25) n.lit++;
            if (l - quiet[i] > 0.1) n.seen++;
          });
          for (const key of Object.keys(n)) worst[key] = Math.max(worst[key], +(n[key] / now.length).toFixed(5));
        }
        return worst;
      };
      h.fire = () => {
        g.controls.fire = true;
      };
      h.dusk = (want) => {
        const { up } = g;
        const from = g.state.time;
        const height = (t) => {
          const s = g.place.sun(t);
          return Math.abs(s.x * up.x + s.y * up.y + s.z * up.z - want);
        };
        g.state.time = Array.from({ length: 3000 }, (_, i) => from + i * 3600).reduce((a, b) => (height(b) < height(a) ? b : a));
      };
    });
    const calm = (r) => r.white < 0.03 && r.lit < 0.1;
    const guns = await H((h) => {
      const g = h.app.game;
      h.travel("vitrea");
      h.give("vanguard");
      g.sys.enemies.enter();
      g.ship.pos.setLength(g.place.planet.radius + 9000);
      g.ship.mode = "guns";
      h.app.view.rig.chase = false;
      return h.dazzle(h.fire, 8, 1 / 60);
    });
    await shot("firing-cockpit");
    check("ship guns are seen from the cockpit and do not white it out", calm(guns) && guns.seen > 0, guns);
    const chase = await H((h) => {
      h.app.game.controls.fire = false;
      h.app.view.rig.chase = true;
      return h.dazzle(h.fire, 7, 1 / 60);
    });
    check("nor from behind the ship", calm(chase) && chase.seen > 0, chase);
    const laser = await H((h) => {
      const g = h.app.game;
      g.controls.fire = false;
      h.app.view.rig.chase = false;
      h.give("dart");
      g.ship.mode = "mining";
      return h.dazzle(h.fire, 3, 0.1);
    });
    await shot("firing-laser");
    check("the mining laser does not white out the cockpit", calm(laser) && laser.seen > 0, laser);
    const blown = await H((h) => {
      const g = h.app.game;
      g.controls.fire = false;
      return h.dazzle(() => g.bus.emit("burst", { kind: "explosion", pos: g.ship.pos.clone().addScaledVector(g.ship.forward, 90), size: 13 }), 3, 0.05);
    });
    check("a ship blown up close ahead can be looked at", calm(blown) && blown.seen > 0.002, blown);
    const cut = await H((h) => {
      const g = h.app.game;
      const s = g.place.planet.sites.find((x) => x.kind === "deposit" && !x.guards.length);
      h.descend(s.id);
      h.dusk(-0.6);
      h.out(14);
      h.step(0.5, false);
      const v = g.sys.veins.list.filter((x) => x.left > 2 && x.kind === "ore").sort((a, b) => a.pos.distanceTo(g.crew.pos) - b.pos.distanceTo(g.crew.pos))[0];
      g.state.pilot.carried = {};
      g.crew.pos.copy(v.pos).addScaledVector(g.crew.facing, -2.6).setLength(v.pos.length());
      h.lookAt(v.pos);
      g.crew.tool = "cutter";
      return h.dazzle(h.fire, 4, 0.1);
    });
    await shot("firing-cutter-night");
    check("the cutter does not white out the night", calm(cut) && cut.seen > 0, cut);
    const pulse = await H((h) => {
      const g = h.app.game;
      g.controls.fire = false;
      g.crew.tool = "pulse";
      g.crew.pitch = 0.05;
      return h.dazzle(h.fire, 2, 1 / 60);
    });
    await shot("firing-pulse-night");
    check("nor does its pulse", calm(pulse) && pulse.seen > 0, pulse);
    const bad = await H((h) => {
      const g = h.app.game;
      g.controls.fire = false;
      g.crew.tool = "cutter";
      const m = h.app.view.effects.streaks.mesh.material;
      const was = m.fragmentShader;
      m.fragmentShader = was.replace(/\}\s*$/, "  gl_FragColor.rgb *= pow(-1.0 - r, 0.5);\n}");
      m.needsUpdate = true;
      const r = h.dazzle(h.fire, 2, 0.1);
      g.controls.fire = false;
      m.fragmentShader = was;
      m.needsUpdate = true;
      return r;
    });
    check("a pixel that is not a number does not spread", bad.white < 0.05, bad);
    await H((h) => h.app.change("quality", "low"));
  });

  await section("saves", async () => {
    const before = await H((h) => {
      h.app.save();
      const g = h.app.game;
      return { ship: g.state.ship.name, credits: g.state.credits, time: g.state.time, pos: g.ship.pos.toArray().map(Math.round), text: localStorage.getItem("helios-drift/career") };
    });
    await page.reload();
    await ready(page);
    await H((h) => h.manual(true));
    await shot("title-carry-on");
    await click(/^Carry on/);
    const after = await H((h) => {
      const g = h.app.game;
      return { ship: g.state.ship.name, credits: g.state.credits, time: g.state.time, pos: g.ship.pos.toArray().map(Math.round) };
    });
    check("a reload carries on from the same place", after.ship === before.ship && after.credits === before.credits && after.time === before.time && String(after.pos) === String(before.pos), after);
    const load = async (name, text) => {
      await H((h) => h.app.open("pause"));
      await page.locator('input[type="file"]').setInputFiles({ name, mimeType: "application/json", buffer: Buffer.from(text) });
      await page.waitForTimeout(400);
      return H((h) => ({ page: h.app.pageId, said: document.querySelector(".menu .note")?.textContent ?? "" }));
    };
    const bad = JSON.parse(before.text);
    bad.state.ship.fuel = "lots";
    const refused = await load("bad.json", JSON.stringify(bad));
    check("a damaged save is refused and says where", refused.page === "pause" && /ship\.fuel/.test(refused.said), refused);
    await shot("import-refused");
    const evil = JSON.parse(before.text);
    evil.state.ship.name = '<img src=x onerror="window.hacked=1">';
    const loaded = await load("odd.json", JSON.stringify(evil));
    await H((h) => {
      h.app.open("cargo");
      h.app.frame(1 / 60);
    });
    const markup = await page.evaluate(() => ({ hacked: window.hacked === 1, images: document.querySelectorAll("#ui img").length, title: document.querySelector("h2")?.textContent }));
    check("markup in a save stays text", loaded.page !== "pause" && !markup.hacked && markup.images === 0 && markup.title.includes("<img"), markup);
    await H((h, name) => {
      h.app.game.state.ship.name = name;
      h.app.resume();
      h.app.open("pause");
    }, before.ship);
    await page.getByRole("tab", { name: "Settings" }).click();
    await shot("settings");
    await page.locator("#set-invert").check();
    await click("Medium");
    await H((h) => {
      h.app.resume();
      h.step(0.2);
    });
    const kept = await page.evaluate(() => JSON.parse(localStorage.getItem("helios-drift/settings")));
    check("settings apply and are kept", kept.invert === true && kept.quality === "medium", kept);
    await H((h) => {
      h.app.change("quality", "low");
      h.step(0.2);
    });
  });

  await section("losing the ship", async () => {
    const r = await H((h) => {
      const g = h.app.game;
      g.state.ship.cargo = { titanium: 8 };
      g.sys.damage.ship(1e4, "raider fire");
      h.step(0.6);
      const quiet = h.app.pageId;
      h.step(2.2);
      return { quiet, page: h.app.pageId };
    });
    await shot("wreck");
    check("losing the ship is seen before it is explained", r.quiet === null && r.page === "wreck", r);
    await click(/^Wake up at/);
    const d = await diag();
    check("the pilot wakes at the last station with a ship that flies", d.game.docked && d.page === "station" && d.game.hull > 50 && Object.keys(d.game.cargo).length === 0, d.game);
  });

  await section("memory and small windows", async () => {
    const start = async () => {
      await H((h) => {
        h.app.quit();
        h.app.carryOn();
        h.settle();
        h.step(0.3);
      });
      const d = await diag();
      return { geometries: d.geometries, textures: d.textures };
    };
    await start();
    const a = await start();
    for (let i = 0; i < 4; i++) await start();
    const b = await start();
    check("careers can be left and resumed without leaking graphics memory", b.geometries <= a.geometries + 4 && b.textures <= a.textures + 2, { a, b });
    for (const [w, hgt] of [[390, 844], [844, 390], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: hgt });
      const bad = [];
      for (const id of ["title", "station", "cargo", "nav", "pause"]) {
        if (id === "title") await H((h) => h.app.quit());
        else await H((h, id) => {
          if (h.app.pageId === "title") h.app.carryOn();
          h.app.open(id);
        }, id);
        const over = await page.evaluate(() => {
          const s = document.querySelector(".screen");
          const r = s.getBoundingClientRect();
          return { wide: document.documentElement.scrollWidth > innerWidth, out: r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 };
        });
        if (over.wide || over.out) bad.push(id);
        if (w === 390 && (id === "title" || id === "station")) await shot(`phone-${id}`);
      }
      check(`every page fits ${w} by ${hgt}`, bad.length === 0, bad.join(", "));
    }
  });

  await section("the opening film", async () => {
    const film = (p, fn, arg) => p.evaluate(`(${fn})(window.__GAME_TEST_HOOKS__.app, ${JSON.stringify(arg ?? null)})`);
    const playing = (p) => p.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.film?.video.currentTime > 0.3, null, { timeout: 60_000 });
    const over = (p) => p.waitForFunction(() => !window.__GAME_TEST_HOOKS__.app.film, null, { timeout: 60_000 });
    const menu = (p) => film(p, (app) => ({ page: app.pageId, inert: app.page.root.inert, opacity: app.page.root.style.opacity, open: app.view.eyes.open, blur: app.view.eyes.blur, focus: document.activeElement?.textContent }));
    const awake = (m) => m.page === "title" && !m.inert && m.opacity === "" && m.open === 1 && m.blur === 0 && m.focus === "New career";
    const opened = `${url}&intro=1`;

    // The browser allows sound, so it plays by itself.
    const one = await open(browser, opened);
    await playing(one.page);
    const seen = await film(one.page, (app) => ({ phase: app.film.phase, covers: app.film.covers, inert: app.page.root.inert, volume: app.film.video.volume, muted: app.film.video.muted, length: app.film.video.duration, size: [app.film.video.videoWidth, app.film.video.videoHeight] }));
    check("plays with sound over a menu that cannot be touched yet", seen.phase === "playing" && seen.covers && seen.inert && seen.volume > 0 && !seen.muted, seen);
    check("is as long as its cue sheet", Math.abs(seen.length - CUES.end / FPS) < 1 && seen.size[1] >= 720, seen);
    // To the last beats, so the title and the waking happen by themselves.
    const seek = (t) => one.page.evaluate((t) => new Promise((r) => {
      const { video } = window.__GAME_TEST_HOOKS__.app.film;
      video.addEventListener("seeked", () => r(), { once: true });
      video.currentTime = t;
    }), t);
    await seek(CUES.title / FPS + 0.6);
    // Freeze before any slow software-rendered shot: if the film keeps playing past the eyes cue,
    // waking advances and cannot rewind, so the mid-open sample is missed and the film tears down.
    await film(one.page, (app) => app.film.video.pause());
    await one.page.waitForFunction(() => !document.querySelector(".film .card").hidden, null, { timeout: 20_000 });
    await one.page.screenshot({ path: path.join(shots, "intro-title.jpg"), type: "jpeg", quality: 80, timeout: 120_000 });
    await seek(CUES.eyes / FPS + 2.6);
    const lids = await one.page.waitForFunction(() => {
      const { film, view } = window.__GAME_TEST_HOOKS__.app;
      return film && !film.covers && view.eyes.open > 0.05 ? { ...view.eyes } : false;
    }, null, { timeout: 40_000 }).then((h) => h.jsonValue());
    await one.page.screenshot({ path: path.join(shots, "intro-eyes.jpg"), type: "jpeg", quality: 80, timeout: 120_000 });
    check("the title gives way to opening eyes", lids.open < 0.95 && lids.blur > 0.2, lids);
    await film(one.page, (app) => void app.film.video.play());
    await seek(CUES.end / FPS - 0.2).catch(() => undefined);
    await over(one.page);
    let m = await menu(one.page);
    check("ends wide awake at the menu", awake(m), m);
    await one.page.getByRole("button", { name: "Watch the intro" }).click();
    await playing(one.page);
    await one.page.keyboard.press("Space");
    await over(one.page);
    m = await menu(one.page);
    check("can be watched again from the menu, and Space skips it", awake(m), m);
    await one.page.getByRole("button", { name: "New career" }).click();
    check("a career starts normally after it", await film(one.page, (app) => app.pageId === null && app.game.state.played < 1 && app.view.eyes.open === 1));
    check("no errors in the page while it plays", one.errors.every((e) => /intro.*ERR_ABORTED/.test(e)), one.errors.join(" | "));
    await one.ctx.close();

    // A browser that wants a press before any sound, as most do.
    const strict = await launch(["--autoplay-policy=user-gesture-required"]);
    try {
      const two = await open(strict, opened);
      const begin = two.page.getByRole("button", { name: "Begin" });
      await begin.waitFor({ timeout: 60_000 });
      await two.page.screenshot({ path: path.join(shots, "intro-gate.jpg"), type: "jpeg", quality: 80, timeout: 120_000 });
      check("asks for a press where sound needs one", await film(two.page, (app) => app.film.phase === "gate" && app.film.video.paused));
      await begin.click();
      await playing(two.page);
      check("begins with sound on that press", await film(two.page, (app) => app.film.phase === "playing" && !app.film.video.muted && app.film.video.volume > 0));
      await two.page.keyboard.press("Escape");
      await over(two.page);
      m = await menu(two.page);
      check("Esc skips to the menu", awake(m), m);
      await two.page.evaluate(() => window.__GAME_TEST_HOOKS__.app.watch());
      await two.page.getByRole("button", { name: /Skip intro/ }).click();
      await over(two.page);
      check("so does the button", awake(await menu(two.page)));
      await two.ctx.close();
    } finally {
      await strict.close();
    }

    // The film never arrives.
    const ctx3 = await browser.newContext({ viewport: { width: 960, height: 540 } });
    const page3 = await ctx3.newPage();
    await page3.route(/intro.*\.webm/, (r) => r.abort());
    await page3.goto(opened);
    await ready(page3);
    await over(page3);
    check("a film that will not load leaves the menu", awake(await menu(page3)));
    await ctx3.close();
  });

  check("no console errors", errors.length === 0, errors.slice(0, 5).join(" | "));
} catch (e) {
  check(`${part}: the run finished`, false, String(e));
} finally {
  const failed = checks.filter((c) => !c.pass).length;
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const x = gl?.getExtension("WEBGL_debug_renderer_info");
    return x ? gl.getParameter(x.UNMASKED_RENDERER_WEBGL) : "unknown";
  }).catch(() => "unknown");
  await writeFile(path.join(root, "artifacts/evidence.json"), `${JSON.stringify({ game: "helios-drift", seed: SEED, renderer, passed: checks.length - failed, failed, heaviest: peak, checks }, null, 2)}\n`);
  console.log(`\n${checks.length - failed} passed, ${failed} failed`);
  await ctx.close();
  await browser.close();
  stop();
  process.exitCode = failed ? 1 : 0;
}
