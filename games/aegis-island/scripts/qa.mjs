import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, waitScreen } from "./lib.mjs";

/**
 * Plays the production build in a real browser and records what happened.
 * Usage: pnpm qa            starts server/index.mjs on a spare port
 *        QA_URL=... pnpm qa  tests a server that is already running
 */
const root = path.resolve(import.meta.dirname, "..");
const shots = path.join(root, "artifacts/qa");
await mkdir(shots, { recursive: true });

let server;
let base = process.env.QA_URL;
if (!base) {
  base = "http://127.0.0.1:5191";
  server = spawn(process.execPath, [path.join(root, "server/index.mjs")], { env: { ...process.env, PORT: "5191" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("exit", () => reject(new Error("server did not start")));
  });
}
const url = `${base}/play/?qa=1&seed=1977`;
const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: !!pass, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${checks.at(-1).detail}`);
};

const browser = await launch();
const { ctx, page, errors } = await open(browser, url);
const errorsB = [];
const H = (fn, arg) => hooks(page, fn, arg);
const diag = async (p = page) => hooks(p, (h) => h.getDiagnostics());
const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.jpg`), type: "jpeg", quality: 78, timeout: 120_000 });
/** Share of distinct colours in the drawn frame. A blank or single-colour canvas scores near zero. */
const variety = () =>
  H((h) => {
    h.step(0.05);
    const gl = h.app.renderer.getContext();
    const n = 64;
    const px = new Uint8Array(n * n * 4);
    const seen = new Set();
    for (let k = 0; k < 6; k++) {
      gl.readPixels(Math.floor((gl.drawingBufferWidth - n) * (k / 5)), Math.floor((gl.drawingBufferHeight - n) * (0.35 + 0.1 * (k % 3))), n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
      for (let i = 0; i < px.length; i += 4) seen.add((px[i] >> 3) | ((px[i + 1] >> 3) << 5) | ((px[i + 2] >> 3) << 10));
    }
    return seen.size;
  });

/** Mean brightness of the drawn frame, 0 to 255. */
const brightness = () =>
  H((h) => {
    h.step(0.05);
    const gl = h.app.renderer.getContext();
    const [w, t] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
    const px = new Uint8Array(w * t * 4);
    gl.readPixels(0, 0, w, t, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
    return Math.round((sum / (px.length / 4)) * 10) / 10;
  });

try {
  // Title and a new island, through the real menus.
  await waitScreen(page, "title");
  await shot("title");
  await page.getByRole("button", { name: "New Island" }).click();
  await page.fill("#seed", "1977");
  await page.getByRole("button", { name: "Land" }).click({ timeout: 120_000 });
  await waitScreen(page, null);
  check("new island from a typed seed", (await diag()).seed === 1977, { seed: (await diag()).seed });
  const gl = await H((h) => h.app.renderer.getContext().getParameter(h.app.renderer.getContext().VERSION));
  check("WebGL 2 canvas", /WebGL 2/.test(gl), gl);

  // Real keyboard and mouse with the game's own clock running.
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.getDiagnostics().pointerLocked, null, { timeout: 15000 }).catch(() => {});
  let d = await diag();
  check("pointer lock engages", d.pointerLocked);
  const from = d.game;
  await page.keyboard.down("w");
  await page.waitForFunction(([x, z]) => {
    const g = window.__GAME_TEST_HOOKS__.getDiagnostics().game;
    return Math.hypot(g.x - x, g.z - z) > 1.5;
  }, [from.x, from.z], { timeout: 30000 }).catch(() => {});
  await page.keyboard.up("w");
  await page.mouse.move(300, 180);
  await page.mouse.move(380, 190, { steps: 4 });
  await page.waitForTimeout(600);
  d = await diag();
  check("W walks forward", Math.hypot(d.game.x - from.x, d.game.z - from.z) > 1.5, { metres: +Math.hypot(d.game.x - from.x, d.game.z - from.z).toFixed(1) });
  check("mouse turns the view", Math.abs(d.game.yaw - from.yaw) > 0.05, { radians: +(d.game.yaw - from.yaw).toFixed(2) });
  const mag = await H((h) => h.app.game.inventory.ammo[h.app.game.sys.arsenal.weapons.current].mag);
  await page.mouse.down();
  await page.waitForFunction((m) => {
    const g = window.__GAME_TEST_HOOKS__.app.game;
    return g.inventory.ammo[g.sys.arsenal.weapons.current].mag < m;
  }, mag, { timeout: 15000 }).catch(() => {});
  await page.mouse.up();
  check("left click fires", (await H((h) => h.app.game.inventory.ammo[h.app.game.sys.arsenal.weapons.current].mag)) < mag);
  check("audio is running", (await diag()).audio);
  await H((h) => h.manual(true));

  // Every biome draws, with hostile machines where they belong.
  const biomes = {
    coast: { x: -372, z: 640, yaw: 0.6 },
    city: { x: 225, z: 560, yaw: 0.9, pitch: 0.05 },
    rainforest: { x: 262, z: -520, yaw: -0.3 },
    caves: { x: -748, y: 9.2, z: 3, yaw: -1.6 },
    volcano: { x: -8, y: 163, z: 14, yaw: 0, pitch: 0.12 },
  };
  for (const [name, at] of Object.entries(biomes)) {
    await H((h, s) => {
      h.setState({ ...s, god: true });
      h.step(2, false);
      h.setState(s);
      h.step(0.1);
    }, at);
    const colours = await variety();
    d = await diag();
    await shot(`biome-${name}`);
    check(`${name} renders`, d.game.biome === name && d.calls > 40 && colours > 60, { biome: d.game.biome, calls: d.calls, triangles: d.triangles, colours });
  }

  // The clock: a whole day at the fastest setting, and what night does to the picture.
  await H((h) => {
    h.settings({ weather: "clear" });
    h.setState({ x: -420, z: 700, yaw: 2.4, pitch: 0.05, god: true });
  });
  const light = {};
  for (const [name, time] of Object.entries({ dawn: 0.27, noon: 0.5, dusk: 0.735, night: 0.95 })) {
    await H((h, t) => {
      h.setState({ time: t });
      h.step(1, false);
      h.setState({ time: t });
      h.app.hud.clear();
      h.step(0.05);
    }, time);
    light[name] = await brightness();
    await shot(`sky-${name}`);
  }
  check("night is darker than noon, with dawn and dusk between", light.night < light.dusk && light.night < light.dawn && light.dawn < light.noon && light.dusk < light.noon, light);
  const cycle = await H((h) => {
    h.settings({ dayLength: 1, nightLength: 1 });
    h.setState({ time: 0.5 });
    const from = h.getDiagnostics().sky;
    let dark = 0;
    for (let i = 0; i < 125; i++) {
      h.step(1, false);
      dark = Math.max(dark, h.getDiagnostics().sky.night);
    }
    const to = h.getDiagnostics().sky;
    h.settings({ dayLength: 15, nightLength: 6 });
    return { days: to.day - from.day, dark, moon: [from.phase, to.phase] };
  });
  check("time passes through a night into the next day, and the moon moves on", cycle.days === 1 && cycle.dark === 1 && cycle.moon[0] !== cycle.moon[1], cycle);

  // Every kind of weather, and what it changes.
  const sky = {};
  for (const [kind, at] of Object.entries({ clear: "city", cloudy: "city", overcast: "city", rain: "city", storm: "coast", fog: "rainforest", ash: "volcano" })) {
    sky[kind] = await H((h, [k, s]) => {
      h.settings({ weather: k });
      h.setState({ ...s, time: 0.45 });
      let bolts = 0;
      const g = h.app.game;
      const old = g.stage.onStrike;
      g.stage.onStrike = (p, m) => {
        bolts++;
        old(p, m);
      };
      h.step(k === "storm" ? 20 : 2, false);
      g.stage.onStrike = old;
      h.setState({ ...s, time: 0.45 });
      h.app.hud.clear();
      h.step(0.05);
      const q = h.getDiagnostics();
      return { shown: q.sky.kind, wet: +q.sky.wet.toFixed(2), carry: +q.game.carry.toFixed(2), sight: +q.game.sight.toFixed(2), grip: +q.game.grip.toFixed(2), bolts };
    }, [kind, at === "volcano" ? { x: -170, z: 300, yaw: -0.6, pitch: 0.05 } : biomes[at]]);
    await shot(`weather-${kind}`);
  }
  check("all seven kinds of weather appear", Object.entries(sky).every(([k, v]) => v.shown === k), Object.fromEntries(Object.entries(sky).map(([k, v]) => [k, v.shown])));
  check("storms wet the ground, throw lightning, hide noise and cost grip", sky.storm.wet > 0.8 && sky.storm.bolts > 0 && sky.storm.carry < 0.7 && sky.storm.grip < 0.8 && sky.clear.bolts === 0 && sky.clear.carry === 1, { storm: sky.storm, clear: sky.clear });
  check("fog cuts how far machines see", sky.fog.sight < 0.6, sky.fog);
  const spells = await H((h) => {
    h.settings({ weather: "dynamic", weatherPace: 6 });
    const seen = new Set();
    for (let i = 0; i < 420; i++) {
      h.step(1, false);
      seen.add(h.getDiagnostics().sky.kind);
    }
    h.settings({ weatherPace: 1, weather: "clear" });
    return [...seen];
  });
  check("left alone, the weather changes by itself", spells.length >= 3, spells);

  // Wildlife: what turns up by day and by night, then every species up close.
  // The caves biome shot stands in the mouth, where caveDepth is 0 and cave species
  // only spawn on a 30% roll. Sample wildlife deeper in the tunnel so both day and
  // night reliably see cave habitats.
  const spots = {
    ...biomes,
    coast: { x: -420, z: 700, yaw: 2.4 },
    caves: { x: -722, y: 7.8, z: 3, yaw: -1.6 },
    volcano: { x: -170, z: 300, yaw: -0.6 },
  };
  for (const [name, at] of Object.entries(spots)) {
    const wild = await H((h, [n, s]) => {
      const g = h.app.game;
      const own = new Set(h.speciesIds[n]);
      const found = {};
      for (const [part, time] of [["day", 0.5], ["night", 0.95]]) {
        h.settings({ creatures: 0 });
        g.sys.fauna.wildlife.list.length = 0;
        // Stand inside a cave room when testing caves so cave/caveAir habitats can settle.
        const room = n === "caves" ? g.stage.world.caveNodes.find((q) => q.r > 5 && Math.hypot(q.x - s.x, q.z - s.z) < 140) : null;
        const at = room ? { x: room.x, y: room.floor + 1.4, z: room.z, yaw: s.yaw } : s;
        h.setState({ ...at, time, god: true });
        h.step(0.5, false);
        h.settings({ creatures: 1.5 });
        if (n === "caves") {
          // Roam between rooms: a 150 m move unlocks a burst of spawn tries.
          for (const q of g.stage.world.caveNodes.filter((c) => c.r > 4).slice(0, 6)) {
            h.setState({ x: q.x, y: q.floor + 1.4, z: q.z, time, god: true });
            h.step(4, false);
          }
        } else h.step(20, false);
        found[part] = [...new Set(h.creatures().map((c) => c.species))].filter((id) => own.has(id));
      }
      h.settings({ creatures: 0, temper: "tame", wariness: 0 });
      g.sys.fauna.wildlife.list.length = 0;
      h.setState({ ...s, pitch: -0.1, time: 0.42 });
      h.step(0.2, false);
      const f = [-Math.sin(s.yaw), -Math.cos(s.yaw)];
      const ids = [...own];
      const placed = ids.filter((id, i) => {
        const side = (i - (ids.length - 1) / 2) * (n === "caves" ? 1.1 : 1.9);
        const far = 6 + (i % 2) * 2;
        return h.spawn(id, s.x + f[0] * far - f[1] * side, s.z + f[1] * far + f[0] * side, 1) > 0;
      });
      h.step(0.4, false);
      h.app.hud.clear();
      h.step(0.05);
      return { species: own.size, placed: placed.length, day: found.day, night: found.night };
    }, [name, at]);
    await shot(`wildlife-${name}`);
    check(`${name} has at least five species, some by day and some by night`, wild.species >= 5 && wild.placed === wild.species && wild.day.length >= 2 && wild.night.length >= 2, wild);
  }
  const kin = await H((h) => Object.values(h.speciesIds).flat().map((id) => {
    const looks = [0, 1, 2].map((v) => h.portrait(id, v, 48, 32));
    return { id, distinct: new Set(looks.map((l) => l.image)).size, names: looks.map((l) => l.name) };
  }));
  check("every species draws visibly different variants", kin.every((k) => k.distinct === 3 && new Set(k.names).size === 3), { species: kin.length, sample: kin.slice(0, 3).map((k) => k.names) });
  const hunt = await H((h) => {
    const g = h.app.game;
    h.settings({ temper: "savage", wariness: 1 });
    g.sys.fauna.wildlife.list.length = 0;
    h.setState({ x: -170, z: 300, yaw: -0.6, pitch: 0, hp: 100 });
    g.player.invulnerable = 0;
    h.spawn("cinder-wyrm", -165, 292, 1);
    let low = 1e3;
    const c = g.sys.fauna.wildlife.list[0];
    for (let t = 0; t < 14; t += 0.2) {
      h.step(0.2, false);
      low = Math.min(low, g.player.hp + g.player.shield);
      if (t < 6) continue;
      g.player.invulnerable = 1e6;
      g.player.yaw = Math.atan2(-(c.x - g.player.x), -(c.z - g.player.z));
      g.player.pitch = Math.atan2(c.y + c.h * 0.5 - (g.player.y + 1.62), Math.hypot(c.x - g.player.x, c.z - g.player.z));
      h.app.input.fire = c.alive;
    }
    h.app.input.fire = false;
    h.settings({ temper: "natural", creatures: 1 });
    return { low: Math.round(low), dead: !c.alive, guide: h.getDiagnostics().game.guide };
  });
  check("a hunter attacks, can be shot, and is written into the field guide", hunt.low < 150 && hunt.dead && hunt.guide.some((k) => k.startsWith("cinder-wyrm")), hunt);
  await page.keyboard.press("b");
  await page.waitForFunction(() => document.querySelectorAll(".card .shot canvas").length >= 6, null, { timeout: 60000 });
  await page.setViewportSize({ width: 1280, height: 720 });
  await H((h) => h.step(0.05));
  check("B opens the field guide with a portrait per species", (await diag()).screen === "guide", await page.locator(".card").count());
  await shot("guide");
  await page.setViewportSize({ width: 640, height: 360 });
  await page.keyboard.press("b");

  // Settings, through the real screen.
  await page.keyboard.press("Escape");
  await H((h) => h.step(0.05));
  await shot("pause");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  const pages = await page.locator(".tab").allTextContents();
  let rows = 0;
  for (const name of pages) {
    await page.locator(".tab", { hasText: name }).click();
    rows += await page.locator(".set").count();
    await H((h) => h.step(0.05));
    await shot(`settings-${name.toLowerCase().replaceAll(" ", "-")}`);
  }
  const limits = await H((h) => h.settingLimits());
  const keys = await H((h) => Object.keys(h.app.settings().keys).length);
  await page.setViewportSize({ width: 640, height: 360 });
  check("every setting and key has a row on the settings screen", rows === limits.length + keys, { pages: pages.length, rows, settings: limits.length, keys });
  await page.locator(".tab", { hasText: "Difficulty" }).click();
  await page.getByRole("button", { name: "Relentless" }).click();
  await page.getByRole("slider", { name: "Weapon damage" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.locator(".tab", { hasText: "Time and weather" }).click();
  await page.getByRole("radio", { name: "Storm" }).click();
  await page.locator(".tab", { hasText: "Keys" }).click();
  await page.locator('[data-key="map"] .bind button').first().click();
  await page.keyboard.press("e");
  const swapped = await page.locator(".foot .hint").textContent();
  await page.locator('[data-key="interact"] .undo').click();
  await page.locator('[data-key="map"] .undo').click();
  await page.fill('input[type="search"]', "minimap");
  const found = await page.locator(".set").count();
  const chosen = await H((h) => {
    const s = h.app.settings();
    return { enemyHealth: s.enemyHealth, playerDamage: s.playerDamage, weather: s.weather, map: s.keys.map, interact: s.keys.interact, used: h.app.game.settings.enemyHealth };
  });
  check("presets, sliders, choices, keys and search work", chosen.enemyHealth === 1.8 && chosen.used === 1.8 && chosen.playerDamage === 1.1 && chosen.weather === "storm" && /Talk, hack, open/.test(swapped) && chosen.interact[0] === "KeyE" && chosen.map[0] === "KeyM" && found >= 4, { ...chosen, swapped, found });
  await page.reload();
  await waitScreen(page, "title");
  const kept = await H((h) => [h.app.settings().enemyHealth, h.app.settings().weather]);
  check("settings survive a reload", kept[0] === 1.8 && kept[1] === "storm", kept);
  await H((h) => h.setSeed(1977));
  await page.waitForTimeout(200);
  await waitScreen(page, null);
  await H((h) => h.manual(true));
  const extremes = await H((h, all) => {
    let tried = 0;
    let bad = null;
    for (const { id, def, values } of all) {
      if (id === "quality") continue;
      for (const v of values) {
        h.settings({ [id]: v });
        h.step(1 / 30, false);
        tried++;
        const g = h.getDiagnostics().game;
        if (![g.x, g.y, g.z, g.hp, g.shield].every(Number.isFinite)) bad ??= id;
      }
      h.settings({ [id]: def });
    }
    for (const end of [0, -1]) {
      h.settings(Object.fromEntries(all.filter((s) => s.id !== "quality").map((s) => [s.id, s.values.at(end)])));
      h.app.game.player.invulnerable = 1e6;
      h.step(3, false);
      h.step(0.05);
    }
    h.settings(Object.fromEntries(all.filter((s) => s.id !== "quality").map((s) => [s.id, s.def])));
    h.settings({ weather: "clear" });
    return { tried, bad };
  }, limits);
  check("every setting runs at both ends of its range", extremes.bad === null && extremes.tried > 280, extremes);

  // Dialogue.
  await H((h) => {
    const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
    h.setState({ x: n.x + 1.8, z: n.z + 1.4, y: n.y + 0.2, yaw: Math.atan2(1.8, 1.4), pitch: 0 });
    h.step(0.4);
  });
  await page.keyboard.press("e");
  await H((h) => h.step(0.6));
  check("E talks to Okafor", (await diag()).screen === "dialogue");
  await shot("dialogue");
  for (let i = 0; i < 8 && (await diag()).screen === "dialogue"; i++) {
    await page.keyboard.press("1");
    await H((h) => h.step(0.05, false));
  }
  check("the briefing sets the objective", /Relay/.test((await diag()).game.objective), (await diag()).game.objective);

  // Both vehicles, with the real keys.
  for (const id of ["rover-camp", "skiff-camp"]) {
    await H((h, v) => {
      const q = h.app.game.sys.garage.vehicles.find((o) => o.id === v);
      h.setState({ x: q.x + 2.6, z: q.z, y: q.y + 0.3, yaw: Math.PI / 2 });
      h.step(0.2);
    }, id);
    await page.keyboard.press("f");
    await H((h) => h.step(0.05, false));
    const seat = (await diag()).game;
    await page.keyboard.down("w");
    await H((h) => h.step(3, false));
    await H((h) => h.step(0.1));
    const moved = (await diag()).game;
    await shot(`drive-${id.split("-")[0]}`);
    await page.keyboard.up("w");
    await page.keyboard.press("v");
    await H((h) => h.step(0.4));
    if (id === "rover-camp") await shot("cockpit");
    const cockpit = await H((h) => h.app.game.sys.garage.cockpit);
    await page.keyboard.press("v");
    await H((h) => h.step(4, false));
    await page.keyboard.press("f");
    await H((h) => h.step(0.1, false));
    const out = (await diag()).game;
    check(`${id} enters, drives, changes camera and exits`, seat.riding === id && Math.hypot(moved.x - seat.x, moved.z - seat.z) > 15 && cockpit && out.riding === null, { metres: Math.round(Math.hypot(moved.x - seat.x, moved.z - seat.z)), kmh: Math.round(moved.speed * 3.6) });
  }

  // Combat against real AI.
  const fight = await H((h) => {
    const g = h.app.game;
    const q = g.stage.world.garrisons.find((o) => o.id === "city-gate");
    h.setState({ x: q.x - 34, z: q.z, yaw: -Math.PI / 2, god: true });
    const states = new Set();
    const p = g.player;
    for (let t = 0; t < 25 && (g.story.kills < 2 || states.size < 4); t += 1 / 60) {
      const e = g.sys.machines.list
        .filter((o) => o.alive && Math.hypot(o.x - p.x, o.z - p.z) < 80 && g.stage.collision.lineOfSight(p.x, p.y + 1.6, p.z, o.x, o.y + (o.type === "drone" ? 0.2 : 1.4), o.z))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (e) {
        const dy = e.y + (e.type === "drone" ? 0 : 1.3) - (p.y + 1.62);
        p.yaw = Math.atan2(-(e.x - p.x), -(e.z - p.z));
        p.pitch = Math.atan2(dy, Math.hypot(e.x - p.x, e.z - p.z));
      }
      h.app.input.fire = !!e && g.story.kills < 2;
      h.step(1 / 60, false);
      g.sys.machines.list.forEach((o) => states.add(o.state));
    }
    h.step(0.05);
    h.app.input.fire = false;
    return { kills: g.story.kills, states: [...states] };
  });
  await shot("combat");
  check("enemies perceive, fight and can be destroyed", fight.kills >= 2 && fight.states.length >= 4, fight);

  // Inventory, map and waypoint.
  await page.keyboard.press("i");
  await H((h) => h.step(0.05));
  check("I opens the inventory", (await diag()).screen === "inventory");
  await shot("inventory");
  await page.keyboard.press("m");
  await H((h) => h.step(0.05));
  await page.locator(".map canvas").click({ position: { x: 170, y: 70 } });
  check("the map sets a waypoint", (await diag()).screen === "map" && (await H((h) => !!h.app.game.story.waypoint)), await H((h) => h.app.game.story.waypoint));
  await shot("map");
  await page.keyboard.press("m");
  await H((h) => h.step(0.1, false));

  // Hack a relay from the prompt to the blackout.
  await H((h) => {
    const g = h.app.game;
    const r = g.sys.scenery.relays.find((q) => q.id === "city");
    const p = r.panel;
    for (let a = 0; a < 6.28; a += 0.3) {
      h.setState({ x: p.x + Math.cos(a) * 1.6, z: p.z + Math.sin(a) * 1.6, y: p.y, yaw: Math.atan2(Math.cos(a), Math.sin(a)), pitch: 0, god: true });
      h.step(0.05, false);
      if (g.sys.interaction.prompt?.text.includes("Hack")) break;
    }
  });
  await page.keyboard.press("e");
  await H((h) => h.step(0.1));
  check("E starts the breach", (await diag()).screen === "hack");
  await shot("hack");
  await H((h) => h.hack()?.solve());
  // HackPanel closes 420 ms after the last ring. The solve call runs inside one
  // evaluate, so wait until the breach actually ends before reading the relay.
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.screen !== "hack", null, { timeout: 5000 });
  d = await diag();
  check("the relay goes down and the alert rises", d.game.relays.includes("city") && d.game.alert > 1, { relays: d.game.relays, alert: d.game.alert });

  // Save, reload, resume.
  const before = await H((h) => {
    h.step(0.1, false);
    h.app.saveNow();
    return h.save();
  });
  await page.reload();
  await waitScreen(page, "title");
  await page.getByRole("button", { name: /Resume Saved Run/ }).click({ timeout: 120_000 });
  await waitScreen(page, null);
  await H((h) => h.manual(true));
  const after = await H((h) => h.save());
  const same = after.seed === before.seed && Math.hypot(after.player.x - before.player.x, after.player.z - before.player.z) < 1 && JSON.stringify(after.story.relays) === JSON.stringify(before.story.relays) && JSON.stringify(after.inventory) === JSON.stringify(before.inventory);
  check("a reload resumes the saved run", same, { seed: after.seed, relays: after.story.relays, bytes: JSON.stringify(after).length });
  await page.keyboard.press("Escape");
  await page.setInputFiles('input[type="file"]', { name: "bad.json", mimeType: "application/json", buffer: Buffer.from('{"v":1,"seed":"<img src=x>"}') });
  await page.locator(".warn").first().waitFor();
  check("a tampered save is refused", (await diag()).screen === "pause", await page.locator(".warn").first().textContent());

  // GPU memory across restarts.
  const memory = [];
  for (let i = 0; i < 3; i++) {
    await H((h) => h.setSeed(1977));
    await page.waitForTimeout(200);
    await waitScreen(page, null);
    await H((h) => h.step(0.3));
    d = await diag();
    memory.push([d.geometries, d.textures]);
  }
  check("restarting frees GPU memory", memory[2][0] <= memory[0][0] * 1.05 && memory[2][1] <= memory[0][1] + 1, memory);

  // Two players in one room.
  const b = await ctx.newPage();
  b.on("console", (m) => m.type() === "error" && errorsB.push(m.text()));
  b.on("pageerror", (e) => errorsB.push(String(e.stack ?? e)));
  await b.goto(`${base}/play/?qa=1&seed=5`);
  await waitScreen(b, "title");
  const join = async (p, name) => {
    await p.bringToFront();
    await hooks(p, (h) => h.manual(true));
    // Await the join: HD world rebuild under SwiftShader can take several minutes.
    await hooks(p, (h, n) => h.app.multiplayer({ name: n, room: "QA77", seed: h.app.stage.world.seed, pvp: true, chaos: false }), name);
    await waitScreen(p, null, 600_000);
    await hooks(p, (h) => h.step(0.1));
  };
  await join(page, "Ada");
  await join(b, "Bo");
  const pump = async (n) => {
    for (let i = 0; i < n; i++) {
      await H((h) => h.step(0.1, false));
      await hooks(b, (h) => h.step(0.1, false));
      await page.waitForTimeout(50);
    }
  };
  await H((h) => h.setState({ x: -372, z: 640 }));
  await hooks(b, (h) => h.setState({ x: -378, z: 640 }));
  await pump(12);
  const [na, nb] = [await diag(), await diag(b)];
  check("two clients share an island over WebSocket", na.seed === nb.seed && na.game.net?.remotes[0]?.name === "Bo" && nb.game.net?.remotes[0]?.name === "Ada", { seeds: [na.seed, nb.seed] });
  const room = await H((h) => {
    const s = h.app.settings();
    h.app.change({ ...s, godMode: true, weather: "fog" }, true);
    h.step(0.05, false);
    const used = h.app.game.settings;
    h.app.change(s, true);
    return { godMode: used.godMode, weather: used.weather };
  });
  const skies = [(await diag()).sky, (await diag(b)).sky];
  check("a room shares one clock and sky, and ignores private difficulty settings", !room.godMode && room.weather === "dynamic" && Math.abs(skies[0].time - skies[1].time) < 0.01 && skies[0].day === skies[1].day, { room, times: skies.map((q) => +q.time.toFixed(3)) });
  await page.waitForTimeout(2600);
  await page.bringToFront();
  for (let i = 0; i < 20 && !(await diag()).game.net?.remotes[0]?.alive; i++) await pump(2);
  const hpBefore = (await diag(b)).game.hp + (await diag(b)).game.shield;
  await H((h) => {
    h.app.audio.start();
    h.settings({ infiniteAmmo: true });
  });
  await shot("multiplayer");
  let hit = (await diag(b)).game;
  for (let n = 0; n < 8 && hit.hp + hit.shield >= hpBefore; n++) {
    await H((h) => {
      const g = h.app.game;
      const r = [...g.net.remotes.values()][0];
      if (!r) return;
      g.player.yaw = Math.atan2(-(r.x - g.player.x), -(r.z - g.player.z));
      const dy = r.y + 1.1 - (g.player.y + 1.5);
      g.player.pitch = Math.atan2(dy, Math.hypot(r.x - g.player.x, r.z - g.player.z) || 1);
      h.step(0.05, false);
      h.app.input.fire = true;
      h.step(0.35, false);
      h.app.input.fire = false;
    });
    await pump(8);
    hit = (await diag(b)).game;
  }
  check("gunfire hurts the other player", hit.hp + hit.shield < hpBefore, { before: hpBefore, after: Math.round(hit.hp + hit.shield) });
  await H((h) => h.app.game.sys.garage.enter(h.app.game.sys.garage.vehicles.find((v) => v.id === "rover-camp")));
  await H((h) => h.hold("forward", true));
  await H((h) => h.step(1.5, false));
  await pump(8);
  const seen = await hooks(b, (h) => [...h.app.game.net.remotes.values()][0]?.vehicle?.id ?? null);
  check("driven vehicles are shared", seen === "rover-camp", { seen });
  await ctx.setOffline(true);
  await H((h) => h.app.game.net.client.ws?.close());
  const expected = errors.length;
  for (let i = 0; i < 40 && (await H((h) => h.app.game.net.client.state)) !== "offline"; i++) {
    await H((h) => h.step(0.1, false));
    await page.waitForTimeout(800);
  }
  const solo = await diag();
  check("losing the server falls back to solo play", solo.game.net.state === "offline" && solo.game.alive, { state: solo.game.net.state });
  // The browser logs each refused reconnect itself. Those are the point of this step, not a defect.
  errors.splice(expected, errors.length, ...errors.slice(expected).filter((e) => !/WebSocket|ERR_INTERNET_DISCONNECTED/.test(e)));
  errorsB.splice(0, errorsB.length, ...errorsB.filter((e) => !/WebSocket|ERR_INTERNET_DISCONNECTED/.test(e)));
} catch (e) {
  check("run completed", false, String(e.stack ?? e).slice(0, 800));
}

// Reload and restart cancel in-flight voice and vehicle fetches. Those aborts are navigation, not missing clips.
const kept = (list) => list.filter((e) => !((/\/assets\/audio\/voices\//.test(e) || /\/audio\/vehicles\//.test(e)) && /ERR_ABORTED/.test(e)));
errors.splice(0, errors.length, ...kept(errors));
errorsB.splice(0, errorsB.length, ...kept(errorsB));
check("no uncaught console errors", errors.length + errorsB.length === 0, [...errors, ...errorsB].slice(0, 5));
await browser.close();
server?.kill();
const failed = checks.filter((c) => !c.pass);
await writeFile(path.join(root, "artifacts/evidence.json"), `${JSON.stringify({ game: "aegis-island", url: base, seed: 1977, renderer: "SwiftShader (software)", passed: checks.length - failed.length, failed: failed.length, checks }, null, 2)}\n`);
console.log(`${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length ? 1 : 0);
