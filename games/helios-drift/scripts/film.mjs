import { mkdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { hooks, launch, open, serve } from "./lib.mjs";

/**
 * Films a tour of the game from the production build, with real keys and a real mouse. The clock is stepped one frame
 * at a time, so the film runs at the game's own speed however long a frame takes to draw. Needs ffmpeg.
 * Usage: pnpm build && pnpm film [scene,scene]      QA_GPU=1 draws on the graphics card
 */
const root = path.resolve(import.meta.dirname, "..");
const dir = path.join(root, "artifacts/tmp/frames");
const FPS = 30;
const only = process.argv[2]?.split(",");
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });
const { base, stop } = await serve();
const b = await launch();
const { page, errors } = await open(b, `${base}/?qa=1&seed=1977`, { width: 1280, height: 720 });
const H = (f, a) => hooks(page, f, a);
const failed = [];
let n = 0; const t0 = Date.now();
await page.evaluate(() => {
  const mk = (css) => { const d = document.createElement("div"); d.style.cssText = `position:fixed;pointer-events:none;z-index:99999;${css}`; document.body.append(d); return d; };
  const cur = mk("width:0;height:0;display:none;left:0;top:0"); 
  cur.innerHTML = '<svg width="22" height="28" viewBox="0 0 22 28"><path d="M2 2v20l5-5 4 9 4-2-4-8h7z" fill="#fff" stroke="#111" stroke-width="1.6"/></svg>';
  const key = mk("left:50%;bottom:64px;transform:translateX(-50%);font:600 17px system-ui;color:#111;background:#f4f1e8;border-radius:6px;padding:5px 13px;box-shadow:0 3px 0 #9c9788;display:none");
  const cap = mk("left:50%;bottom:18px;transform:translateX(-50%);font:500 16px system-ui;color:#fff;background:rgba(0,0,0,.62);border-radius:5px;padding:6px 14px;white-space:nowrap;display:none");
  addEventListener("mousemove", (e) => { cur.style.left = `${e.clientX}px`; cur.style.top = `${e.clientY}px`; }, true);
  const names = { " ": "Space", ArrowUp: "↑", Enter: "Enter", Escape: "Esc", Shift: "Shift" };
  const f = (window.__film = { key: 0, cap: 0, held: new Set(), tick() {
    cur.style.display = document.pointerLockElement || !document.querySelector(".screen") ? "none" : "block";
    if (--f.key <= 0 && !f.held.size) key.style.display = "none";
    if (--f.cap <= 0) cap.style.display = "none"; },
    say(t, s) { cap.textContent = t; cap.style.display = "block"; f.cap = s * 30; } });
  addEventListener("keydown", (e) => { if (e.repeat) return; f.held.add(e.code); key.textContent = names[e.key] ?? e.key.toUpperCase(); key.style.display = "block"; f.key = 28; }, true);
  addEventListener("keyup", (e) => f.held.delete(e.code), true);
});
const roll = async (s, each) => {
  for (let i = 0; i < Math.round(s * FPS); i++) {
    if (each) await each(i / FPS, i);
    await H((h) => { window.__film.tick(); h.step(1 / 30); });
    await page.screenshot({ path: `${dir}/${String(n++).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 });
  }
};
const say = (t, s = 3.2) => page.evaluate(([t, s]) => window.__film.say(t, s), [t, s]);
const tap = async (k) => { await page.keyboard.down(k); await roll(0.12); await page.keyboard.up(k); };
let mx = 640;
let my = 360;
/** Moves the mouse by pixels a frame, as at 20 frames a second. */
const nudge = async (x, y) => { const [dx, dy] = [(x * 20) / FPS, (y * 20) / FPS]; mx += dx; my += dy; if (mx < 80 || mx > 1200 || my < 80 || my > 640) { mx = 640; my = 360; await H((h) => { h.app.input.engagedWas = h.app.input.engaged; h.app.input.engaged = false; }); await page.mouse.move(mx, my); await H((h) => { h.app.input.engaged = h.app.input.engagedWas; }); mx += dx; my += dy; } await page.mouse.move(mx, my); };
/** Moves the pointer to a control and clicks it. */
const hit = async (loc, wait = 0.9) => {
  await loc.scrollIntoViewIfNeeded(); const r = await loc.boundingBox(); const [x, y] = [r.x + Math.min(r.width / 2, 160), r.y + r.height / 2]; const [x0, y0] = [mx, my];
  await roll(0.6, async (t) => { const k = Math.min(1, (t + 1 / FPS) / 0.55); const e = k * k * (3 - 2 * k); await page.mouse.move(x0 + (x - x0) * e, y0 + (y - y0) * e); });
  mx = x; my = y; await page.mouse.click(x, y); await roll(wait);
};
const btn = (name) => page.getByRole("button", { name });
/** Turns the walker's head smoothly to a yaw. */
const turnTo = async (yaw, pitch, s = 0.7) => {
  const from = await H((h) => [h.app.game.crew.yaw, h.app.game.crew.pitch]);
  let d = yaw - from[0]; d = Math.atan2(Math.sin(d), Math.cos(d));
  await roll(s, (t) => { const k = Math.min(1, (t + 1 / FPS) / s); const e = k * k * (3 - 2 * k); return H((h, v) => { h.app.game.crew.yaw = v[0]; h.app.game.crew.pitch = v[1]; }, [from[0] + d * e, from[1] + (pitch - from[1]) * e]); });
};
const walkTo = async (x, z, limit = 6) => {
  const c = await H((h) => h.app.game.crew.pos.toArray());
  await turnTo(Math.atan2(-(x - c[0]), -(z - c[2])), 0, 0.45);
  await page.keyboard.down("w");
  for (let i = 0; i < limit * 3; i++) { await roll(1 / 3); if (await H((h, p) => h.app.game.crew.mode !== "walk" || Math.hypot(h.app.game.crew.pos.x - p[0], h.app.game.crew.pos.z - p[1]) < 0.55, [x, z])) break; }
  await page.keyboard.up("w");
};
const scenes = {
  async title() {
    await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 60000 });
    await H((h) => h.manual(true)); await page.mouse.move(mx, my);
    await H((h) => { h.app.change("quality", "high"); });
    await roll(2); await hit(btn("New career"), 0.4);
    await page.waitForTimeout(500);
  },
  async fly() {
    await say("Flying the Dart by hand");
    await roll(0.6); await page.keyboard.down("w"); await roll(1); await roll(1.8, (t) => nudge(t < 0.9 ? 11 : -9, t < 0.9 ? 3 : 0)); await page.keyboard.up("w");
    await tap("v"); await roll(2.4, (t) => nudge(t < 1.2 ? -11 : 7, 0)); await tap("v");
  },
  async scan() {
    await say("Scanning the moon for ore, hazards and flats");
    await tap("t"); await roll(0.5);
    for (let i = 0; i < 40 && !(await H((h) => h.app.pageId)); i++) await roll(0.25);
    await page.mouse.move(mx, my);
    const rows = page.locator('[data-key^="s-"]');
    for (let i = 1; i < Math.min(4, await rows.count()); i++) await hit(rows.nth(i), 0.35);
    await page.keyboard.press("Escape"); await roll(1.2);
  },
  async land() {
    await H((h) => { h.hover(h.app.game.state.target.split("/")[1], 70); h.settle(); });
    await say("Landing assist"); await roll(0.8); await tap("l");
    for (let i = 0; i < 60 && !(await H((h) => h.app.game.ship.landed)); i++) await roll(0.25);
    await roll(0.9);
  },
  async walk() {
    await say("Unstrap, walk aft, cycle the airlock"); await tap("f"); await roll(0.7);
    await walkTo(0, 4.2); await turnTo(-Math.PI / 2, -0.05, 0.6); await roll(0.3); await tap("e"); await roll(0.5); await turnTo(Math.PI, -0.1, 0.8);
    for (let i = 0; i < 20 && !(await H((h) => h.app.game.ship.ramp === 1)); i++) await roll(0.2);
    await page.keyboard.down("w"); await say("Down the ramp onto Vitrea");
    for (let i = 0; i < 24 && (await H((h) => h.app.game.crew.mode)) === "walk"; i++) await roll(0.25);
    await roll(2.2); await page.keyboard.up("w"); await roll(0.3);
  },
  async mine() {
    await H((h) => { const g = h.app.game; const v = g.sys.veins.list.filter((x) => x.left > 2 && x.kind === "ore").sort((a, b) => a.pos.distanceTo(g.crew.pos) - b.pos.distanceTo(g.crew.pos))[0]; g.crew.pos.copy(v.pos).addScaledVector(g.crew.facing, -3.6).setLength(v.pos.length()); h.lookAt(v.pos); h.step(0.3, false); h.lookAt(v.pos); });
    await say("Cutting ore with the hand cutter"); await roll(0.5); await page.mouse.down(); await roll(3.6); await page.mouse.up(); await roll(0.4); await tap("t"); await roll(1.5);
  },
  async trade() {
    await H((h) => { const g = h.app.game; g.crew.mode = "seat"; g.ship.rampDown = false; h.step(3, false); g.ship.landed = false; g.state.ship.cargo = { ice: 0, ...g.state.ship.cargo, ...g.state.pilot.carried }; for (const k in g.state.ship.cargo) if (!g.state.ship.cargo[k]) delete g.state.ship.cargo[k]; g.state.pilot.carried = {}; const p = g.place.ports[0]; h.face(p.core.clone(), 620, 60); h.settle(); });
    await say("Docking at Harrow Freeport"); await roll(1.6, () => H((h) => h.app.game.ship.pos.addScaledVector(h.app.game.ship.forward, 0.8)));
    await H((h) => { const g = h.app.game; const p = g.place.ports[0]; g.ship.pos.copy(p.pos).addScaledVector(p.toward, -300); g.ship.vel.set(0, 0, 0); h.step(0.1, false); });
    await roll(0.7); await tap("e"); await roll(0.8);
    await page.mouse.move(mx, my); await say("Prices move as you trade"); await hit(page.locator('[data-key^="sa-"]').first(), 1);
    await hit(page.getByRole("tab", { name: "Contracts" }), 1); await hit(page.getByRole("tab", { name: "Shipyard" }), 1.2); await hit(btn("Undock"), 0.3); await roll(1.2);
  },
  async cross() {
    await say("Plotting a sublight crossing"); await tap("n"); await roll(0.6);
    await hit(btn(/^Meridian/), 0.8); await hit(btn("Economy transfer"), 0.9); await hit(btn("Standard burn"), 0.7); await hit(page.locator('[data-key="launch"]'), 0.2);
    await H((h) => { h.app.game.state.ahead = []; h.settle(); }); await say("Burn, coast, flip, burn: days of travel at 1 h a second"); await tap("v"); await roll(2.6); await tap("v"); await roll(0.8);
    await tap("f"); await roll(0.4); await H((h) => { h.stand("cryo"); }); await say("Cryosleep"); await roll(1); await tap("e"); await roll(3);
    await H((h) => { h.until(() => h.app.game.sys.transit.asleep, 5); h.until(() => { const v = h.app.game.sys.transit.now; return !v || v.along > 0.93; }, 200); });
    for (let i = 0; i < 50 && (await H((h) => h.app.game.state.voyage !== null)); i++) await roll(0.2);
    await H((h) => { h.step(3, false); h.app.game.crew.mode = "seat"; h.settle(); }); await say("Meridian, locked to its star"); await roll(2.2);
  },
  async trouble() {
    await H((h) => { const g = h.app.game; g.state.voyage = null; g.state.ship.faults = []; h.travel("vitrea"); h.give("vanguard"); g.ship.pos.setLength(g.place.planet.radius + 9000); h.settle(); const f = g.ship.forward; g.sys.enemies.spawn("raider", g.ship.pos.clone().addScaledVector(f, 520).addScaledVector(g.ship.right, 40), null, true); g.sys.enemies.spawn("raider", g.ship.pos.clone().addScaledVector(f, 800).addScaledVector(g.ship.right, -120), null, true); h.step(0.4, false); });
    await say("Raiders, from the Vanguard's bridge"); await tap("3"); await page.mouse.down();
    await roll(6, () => H((h) => { const g = h.app.game; const f = g.sys.enemies.list[0]; if (!f) return; const to = f.pos.clone().sub(g.ship.pos).normalize(); const q = g.ship.quat.clone().setFromUnitVectors(g.ship.forward, to).multiply(g.ship.quat); g.ship.quat.rotateTowards(q, 0.034); }));
    await page.mouse.up(); await roll(0.4);
  },
  async ships() {
    for (const [id, use, text] of [["mule", "cargo", "The Mule's hold"], ["horizon", "scan", "The Horizon's scanning lab"], ["vanguard", "power", "The Vanguard's junction room"]]) {
      await H((h, [id, use]) => { const g = h.app.game; h.app.resume(); h.travel("vitrea"); h.give(id); g.ship.pos.setLength(g.place.planet.radius + 5000); h.settle(); h.stand(use); const { crew } = g; crew.yaw += Math.PI - 0.7; crew.pitch = 0; h.step(0.2, false); }, [id, use]);
      await say(text, 2.6); const y = await H((h) => h.app.game.crew.yaw); await turnTo(y + 1.5, -0.02, 3);
    }
  },
  async worlds() {
    for (const [id, text] of [["verdance", "Verdance"], ["cinder", "Cinder"], ["carthage", "Carthage"]]) {
      await H((h, id) => { const g = h.app.game; h.travel(id); h.give("dart"); const s = g.place.planet.sites.find((x) => !x.guards.length) ?? g.place.planet.sites[0]; h.descend(s.id); h.out(14); h.settle(); }, id);
      await say(text, 2.4); await page.keyboard.down("d"); await roll(2.8, () => nudge(-4, 0)); await page.keyboard.up("d");
    }
    await H((h) => { const g = h.app.game; h.travel("keraunos"); h.step(0.1); const to = h.app.view.world.heavens.sky.orbs.get("tempest").material.uniforms.uDir.value; const s = [...g.place.planet.sites].sort((a, b) => Math.abs(to.dot(a.dir) - 0.4) - Math.abs(to.dot(b.dir) - 0.4))[0]; h.descend(s.id); h.out(14); h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000)); g.crew.pitch *= 0.6; h.settle(); });
    await say("Keraunos, under the ringed giant Tempest", 3.4); await page.keyboard.down("w"); await roll(3.6); await page.keyboard.up("w");
  },
};
for (const [name, f] of Object.entries(scenes)) {
  if (only && !only.includes(name) && name !== "title") continue;
  const a = n; try { await f(); } catch (e) { failed.push(name); console.log("FAILED", name, String(e).slice(0, 400)); }
  console.log(name, a, n, `${((Date.now() - t0) / 1000) | 0}s`);
}
await b.close();
stop();
const film = path.join(root, "artifacts/tmp/helios-drift-tour.webm");
const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", String(FPS), "-i", path.join(dir, "%05d.jpg"), "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p", film], { stdio: "inherit" });
console.log(r.status === 0 ? film : "ffmpeg failed", "console errors:", errors);
process.exitCode = failed.length || errors.length || r.status ? 1 : 0;
