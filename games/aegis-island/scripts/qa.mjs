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
const url = `${base}/?qa=1&seed=1977`;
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
const shot = (name) => page.screenshot({ path: path.join(shots, `${name}.jpg`), type: "jpeg", quality: 78 });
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

try {
  // Title and a new island, through the real menus.
  await waitScreen(page, "title");
  await shot("title");
  await page.getByRole("button", { name: "New Island" }).click();
  await page.fill("#seed", "1977");
  await page.getByRole("button", { name: "Land" }).click();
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
  const mag = await H((h) => h.app.game.inventory.ammo.rifle.mag);
  await page.mouse.down();
  await page.waitForFunction((m) => window.__GAME_TEST_HOOKS__.app.game.inventory.ammo.rifle.mag < m, mag, { timeout: 15000 }).catch(() => {});
  await page.mouse.up();
  check("left click fires", (await H((h) => h.app.game.inventory.ammo.rifle.mag)) < mag);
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

  // Dialogue.
  await H((h) => {
    const n = h.app.game.npcs.find((q) => q.id === "okafor");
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
      const q = h.app.game.vehicles.find((o) => o.id === v);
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
    const cockpit = await H((h) => h.app.game.cockpit);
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
    for (let t = 0; t < 25 && g.story.kills < 2; t += 1 / 60) {
      const e = g.enemies
        .filter((o) => o.alive && Math.hypot(o.x - p.x, o.z - p.z) < 80 && g.stage.collision.lineOfSight(p.x, p.y + 1.6, p.z, o.x, o.y + (o.type === "drone" ? 0.2 : 1.4), o.z))
        .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
      if (e) {
        const dy = e.y + (e.type === "drone" ? 0 : 1.3) - (p.y + 1.62);
        p.yaw = Math.atan2(-(e.x - p.x), -(e.z - p.z));
        p.pitch = Math.atan2(dy, Math.hypot(e.x - p.x, e.z - p.z));
      }
      h.app.input.fire = !!e;
      h.step(1 / 60, false);
      g.enemies.forEach((o) => states.add(o.state));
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
    const r = g.relays.find((q) => q.id === "city");
    const p = r.panel;
    for (let a = 0; a < 6.28; a += 0.3) {
      h.setState({ x: p.x + Math.cos(a) * 1.6, z: p.z + Math.sin(a) * 1.6, y: p.y, yaw: Math.atan2(Math.cos(a), Math.sin(a)), pitch: 0, god: true });
      h.step(0.05, false);
      if (g.prompt?.text.includes("Hack")) break;
    }
  });
  await page.keyboard.press("e");
  await H((h) => h.step(0.1));
  check("E starts the breach", (await diag()).screen === "hack");
  await shot("hack");
  await H((h) => {
    for (let i = 0; i < 400 && h.app.hack; i++) {
      h.app.hack.solve();
      h.step(0.05, false);
    }
    h.step(0.4);
  });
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
  await page.getByRole("button", { name: /Resume Saved Run/ }).click();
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
  await b.goto(`${base}/?qa=1&seed=5`);
  await waitScreen(b, "title");
  const join = async (p, name) => {
    await p.bringToFront();
    await hooks(p, (h) => h.manual(true));
    await hooks(p, (h, n) => {
      h.app.multiplayer({ name: n, room: "QA77", seed: h.app.stage.world.seed, pvp: true, chaos: false });
    }, name);
    await p.waitForTimeout(400);
    await waitScreen(p, null);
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
  await page.waitForTimeout(2600);
  await page.bringToFront();
  const hpBefore = nb.game.hp + nb.game.shield;
  await H((h) => {
    const g = h.app.game;
    const r = [...g.net.remotes.values()][0];
    g.player.yaw = Math.atan2(-(r.x - g.player.x), -(r.z - g.player.z));
    g.player.pitch = -0.06;
    h.step(0.1);
  });
  await shot("multiplayer");
  await H((h) => {
    h.app.input.fire = true;
    h.step(0.6, false);
    h.app.input.fire = false;
  });
  await pump(5);
  const hit = (await diag(b)).game;
  check("gunfire hurts the other player", hit.hp + hit.shield < hpBefore, { before: hpBefore, after: Math.round(hit.hp + hit.shield) });
  await H((h) => h.app.game.enterVehicle(h.app.game.vehicles.find((v) => v.id === "rover-camp")));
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

check("no uncaught console errors", errors.length + errorsB.length === 0, [...errors, ...errorsB].slice(0, 5));
await browser.close();
server?.kill();
const failed = checks.filter((c) => !c.pass);
await writeFile(path.join(root, "artifacts/evidence.json"), `${JSON.stringify({ game: "aegis-island", url: base, seed: 1977, renderer: "SwiftShader (software)", passed: checks.length - failed.length, failed: failed.length, checks }, null, 2)}\n`);
console.log(`${checks.length - failed.length}/${checks.length} passed`);
process.exit(failed.length ? 1 : 0);
