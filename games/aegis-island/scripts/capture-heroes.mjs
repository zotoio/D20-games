import { mkdir } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/** Hero stills for the README, landing poster fallback, and the PR contact sheet. */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "artifacts/media");
await mkdir(out, { recursive: true });

const port = Number(process.env.FILM_PORT ?? 5330);
const server = await serve(port);
const browser = await launch();

async function enter(page, quality = "ultra") {
  const H = (fn, arg) => hooks(page, fn, arg);
  await waitScreen(page, "title");
  await H((h, q) => {
    h.settings({ quality: q, shadows: true, startKit: "all", grain: 0, fringe: 0.2, showClock: false, weaponLaser: true });
    h.setSeed(1977);
  }, quality);
  await page.waitForTimeout(400);
  await waitScreen(page, null, 300_000);
  await H((h) => h.manual(true));
  return H;
}

const desk = await open(browser, `${server.base}/play/?qa=1&seed=1977`, { width: 1920, height: 1080 });
const H = await enter(desk.page);
console.log(
  "GPU",
  await H((h) => {
    const gl = h.app.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  }),
);

async function hushHud(H) {
  await H((h) => {
    h.settings({ showBanners: false, showFeed: false, radioText: false });
    h.app.hud.clear();
  });
}

async function save(name) {
  await desk.page.screenshot({ path: path.join(out, `${name}.png`), type: "png" });
  console.log("hero", name);
}

await H((h) => {
  const camp = h.app.stage.world.spawn;
  const a = Math.atan2(camp.z, camp.x);
  h.settings({ weather: "clear" });
  h.setState({ x: camp.x, z: camp.z, time: 0.31, god: true });
  h.app.hud.root.style.opacity = "0";
  h.step(0.8);
  h.app.game.stage.showView = false;
  const cam = h.app.stage.camera;
  cam.position.set(Math.cos(a + 0.12) * 760, 28, Math.sin(a + 0.12) * 760);
  cam.lookAt(0, 88, 0);
  cam.fov = 50;
  cam.updateProjectionMatrix();
  h.app.renderer.render(h.app.stage.scene, cam);
});
await save("hero-island");

await H((h) => {
  h.app.game.stage.showView = true;
  h.app.hud.root.style.opacity = "1";
  const path = h.app.stage.world.roads.find((r) => r.id === "forest-trail").points;
  const a = path[10];
  const b = path[13];
  h.setState({ x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), pitch: 0.05, time: 0.42, god: true });
  h.settings({ weaponLaser: true });
  h.step(1.0);
});
await save("hero-jungle");

await H((h) => {
  const palms = h.app.stage.world.trees.filter((t) => t.kind === 2);
  const p = palms[1] ?? palms[0];
  h.settings({ weaponLaser: false });
  h.setState({
    x: p.x + 8,
    z: p.z + 10,
    yaw: Math.atan2(-(p.x - (p.x + 8)), -(p.z - (p.z + 10))),
    pitch: 0.12,
    time: 0.33,
    god: true,
  });
  h.step(0.8);
});
await save("hero-palms");

await H((h) => {
  const g = h.app.game;
  g.sys.garage.leave();
  const { city } = h.app.stage.world;
  const c = Math.cos(city.yaw);
  const s = Math.sin(city.yaw);
  const at = (u, v) => ({ x: city.x + u * c + v * s, z: city.z - u * s + v * c });
  const pos = at(-58, 20);
  const look = at(-86, 28);
  h.settings({ weather: "clear", weaponLaser: false });
  h.setState({ x: pos.x, y: city.y + 0.4, z: pos.z, time: 0.72, god: true });
  g.player.yaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z));
  g.player.pitch = 0.015;
  h.step(2.8);
});
await hushHud(H);
await save("hero-city");

await H((h) => {
  const g = h.app.game;
  g.sys.garage.leave();
  const pts = h.app.stage.world.roads.find((r) => r.id === "coast-track").points;
  const a = pts[2];
  const b = pts[7];
  const v = g.sys.garage.vehicles.find((q) => q.id === "rover-camp");
  if (!v.alive) v.reset();
  const roadYaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
  h.settings({ weather: "clear", weaponLaser: false, showBanners: false, showFeed: false });
  h.setState({ x: a.x, z: a.z, time: 0.70, god: true });
  v.place(a.x, h.app.stage.collision.groundAt(a.x, a.z, 1e4, 0), a.z, roadYaw, v.def.hp);
  Object.assign(v, { vx: 0, vz: 0, boost: 1 });
  g.sys.garage.enter(v);
  g.sys.garage.cockpit = false;
  g.player.yaw = roadYaw + 0.32;
  g.player.pitch = -0.04;
  g.input.simulate("forward", true);
  g.input.simulate("sprint", true);
  h.step(2.2);
});
await hushHud(H);
await save("hero-basalt");

await H((h) => {
  const g = h.app.game;
  g.sys.garage.leave();
  const spawn = g.stage.world.spawn;
  h.settings({ weaponLaser: true });
  h.setState({ x: spawn.x + 10, z: spawn.z + 14, yaw: 0.35, pitch: 0.02, time: 0.36, god: true });
  g.sys.arsenal.weapons.equip("rifle");
  g.input.aim = true;
  h.step(1.2);
});
await save("hero-sight");

await browser.close();

const mobileBrowser = await launch();
const mobile = await open(mobileBrowser, `${server.base}/play/?qa=1&seed=1977`, {
  width: 844,
  height: 390,
  hasTouch: true,
  isMobile: true,
});
const M = await enter(mobile.page);
await M((h) => {
  const path = h.app.stage.world.roads.find((r) => r.id === "forest-trail").points;
  const a = path[10];
  const b = path[13];
  h.settings({ weather: "clear", weaponLaser: true });
  h.setState({ x: a.x, z: a.z, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)), pitch: 0.04, time: 0.42, god: true });
  h.step(1.0);
});
await mobile.page.screenshot({ path: path.join(out, "hero-mobile-jungle.png"), type: "png" });
console.log("hero mobile-jungle");

await M((h) => {
  const g = h.app.game;
  g.sys.garage.leave();
  const { city } = h.app.stage.world;
  const c = Math.cos(city.yaw);
  const s = Math.sin(city.yaw);
  const at = (u, v) => ({ x: city.x + u * c + v * s, z: city.z - u * s + v * c });
  const pos = at(-58, 20);
  const look = at(-86, 28);
  h.settings({ weather: "clear", weaponLaser: false });
  h.setState({ x: pos.x, y: city.y + 0.4, z: pos.z, time: 0.72, god: true });
  g.player.yaw = Math.atan2(-(look.x - pos.x), -(look.z - pos.z));
  g.player.pitch = 0.015;
  h.step(2.4);
});
await M((h) => {
  h.settings({ showBanners: false, showFeed: false, radioText: false });
  h.app.hud.clear();
});
await mobile.page.screenshot({ path: path.join(out, "hero-mobile-city.png"), type: "png" });
console.log("hero mobile-city");

await mobileBrowser.close();
server.stop();
console.log("errors", desk.errors, mobile.errors);
if (desk.errors.length || mobile.errors.length) process.exitCode = 1;
