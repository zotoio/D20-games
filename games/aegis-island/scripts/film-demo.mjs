import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { bootFilm, encodeMp4, filmShots } from "./film-kit.mjs";

/**
 * Films videos/gameplay-demo.mp4: 1080p60 Ultra gameplay with the game's own audio and adaptive score.
 *
 * Usage:
 *   QA_GPU=1 node scripts/film-demo.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp/demo-film");
const demoMp4 = path.join(root, "videos/gameplay-demo.mp4");
const demoPoster = path.join(root, "artifacts/media/demo-poster.jpg");
const port = Number(process.env.FILM_PORT ?? 5320);

const DESKTOP = {
  jungle: [8.0, (h, film) => {
    const path = film.road("forest-trail").slice(8);
    h.settings({ weather: "clear", weaponLaser: true });
    h.setState({ x: path[0].x, z: path[0].z, yaw: Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)), time: 0.42 });
    film.hud(true);
    h.app.game.sys.surroundings.biome = null;
    film.settle(5);
    film.hold("forward", "sprint");
    film.each = () => film.walk(path, { pitch: 0.05, metres: 8, quick: 2.6 });
  }],
  palms: [7.0, (h, film) => {
    const palms = h.app.stage.world.trees.filter((t) => t.kind === 2);
    const p = palms[1] ?? palms[0];
    h.settings({ weather: "clear", weaponLaser: false });
    h.setState({
      x: p.x + 8,
      z: p.z + 10,
      yaw: Math.atan2(-(p.x - (p.x + 8)), -(p.z - (p.z + 10))),
      pitch: 0.1,
      time: 0.33,
    });
    film.hud(true);
    film.settle(2.5);
    film.hold("forward");
    film.each = () => film.look(h.app.game.player.yaw + 0.0015, 0.08, 2);
  }],
  basalt: [6.5, (h, film) => {
    const rocks = [...h.app.stage.world.rocks].sort((a, b) => b.s - a.s);
    const r = rocks.find((q) => q.y > 20 && q.y < 80) ?? rocks[0];
    h.settings({ weather: "clear", weaponLaser: true });
    h.setState({
      x: r.x + 8,
      z: r.z + 6,
      yaw: Math.atan2(-(r.x - (r.x + 8)), -(r.z - (r.z + 6))),
      pitch: -0.04,
      time: 0.55,
    });
    film.hud(true);
    film.settle(2);
    film.hold("forward");
    film.each = () => film.look(Math.atan2(-(r.x - h.app.game.player.x), -(r.z - h.app.game.player.z)), -0.02, 2.4);
  }],
  rover: [8.0, (h, film) => {
    const path = [...film.road("camp-road")].reverse().slice(3);
    film.seat("rover-camp", path);
    h.settings({ weather: "clear" });
    h.setState({ time: 0.37 });
    film.hud(true);
    film.drive(path, { boost: (t) => t > 0.8, side: (t) => 0.55 * Math.cos(t * 0.65), lift: -0.1 });
    for (let i = 0; i < 80; i++) h.step(1 / 60, false);
    film.settle(0.4);
    film.each = (t) => {
      film.swing();
      if (Math.abs(t - 4.4) < 0.01) film.tap("camera");
      if (t > 4.4) film.drive(path, { boost: () => true, lift: -0.02 });
    };
  }],
  skiff: [7.0, (h, film) => {
    const path = film.coast(-0.62, -0.1, 32, 90);
    film.seat("skiff-lookout", path);
    h.setState({ time: 0.44 });
    film.hud(true);
    film.drive(path, { boost: () => true, metres: 24, side: (t) => -0.9 + t * 0.18, lift: -0.08 });
    for (let i = 0; i < 90; i++) h.step(1 / 60, false);
    film.settle(0.3);
    film.each = () => film.swing();
  }],
  city: [8.0, (h, film) => {
    const start = film.cityAt(-24, 82);
    const look = film.cityAt(-40, 52);
    h.settings({ weather: "clear" });
    h.setState({
      x: start.x,
      z: start.z,
      yaw: Math.atan2(-(look.x - start.x), -(look.z - start.z)),
      pitch: 0.03,
      time: 0.4,
    });
    film.hud(true);
    film.settle(3);
    film.hold("forward");
    film.each = () => {
      const dest = film.cityAt(-48, 44);
      film.look(Math.atan2(-(dest.x - h.app.game.player.x), -(dest.z - h.app.game.player.z)), 0.04, 2.2);
    };
  }],
  sight: [8.0, (h, film) => {
    const spawn = h.app.stage.world.spawn;
    h.settings({ weather: "clear", weaponLaser: true });
    h.setState({ x: spawn.x + 10, z: spawn.z + 14, yaw: 0.35, pitch: 0.02, time: 0.36 });
    h.app.game.sys.arsenal.weapons.equip("rifle");
    film.hud(true);
    film.settle(1.5);
    film.each = (t) => {
      h.app.game.input.aim = t > 1.4 && t < 6.4;
      if (t > 2.2 && t < 5.8) h.app.game.input.fire = Math.floor(t * 4) % 2 === 0;
      else h.app.game.input.fire = false;
    };
  }],
  hack: [8.0, (h, film) => {
    const g = h.app.game;
    const { panel: q } = g.sys.scenery.relays.find((r) => r.id === "city");
    h.settings({ hackSpeed: 1.6, weather: "cloudy", weaponLaser: false });
    h.setState({ time: 0.73 });
    film.hud(true);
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
      film.look(g.player.yaw, 0.32, 2.5);
    };
  }],
};

const MOBILE = {
  touch: [10.0, (h, film) => {
    const path = film.road("forest-trail").slice(10);
    h.settings({ weather: "clear", weaponLaser: true, quality: "ultra" });
    h.setState({ x: path[0].x, z: path[0].z, yaw: Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)), time: 0.4 });
    film.hud(true);
    film.settle(3);
    film.hold("forward");
    film.each = (t) => {
      film.walk(path, { pitch: 0.04, metres: 8, quick: 2.6 });
      h.app.game.input.aim = t > 4.5;
      h.app.game.input.fire = t > 6.2 && t < 8.4;
    };
  }],
};

await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });
await mkdir(path.join(root, "videos"), { recursive: true });
await mkdir(path.join(root, "artifacts/media"), { recursive: true });

const started = Date.now();
const desktop = await bootFilm({ port, width: 1920, height: 1080 });
console.log("[film-demo] GPU:", desktop.gpu);
try {
  await filmShots({
    page: desktop.page,
    tmp,
    shots: DESKTOP,
    names: Object.keys(DESKTOP),
    onFrame: async (name, i, buf) => {
      if (name === "jungle" && i === Math.round(2.0 * 60)) await writeFile(demoPoster, buf);
    },
  });
} finally {
  await desktop.browser.close();
  desktop.server.stop();
}

const mobile = await bootFilm({ port: port + 1, width: 844, height: 390, touch: true, quality: "ultra" });
try {
  await filmShots({ page: mobile.page, tmp, shots: MOBILE, names: ["touch"] });
} finally {
  await mobile.browser.close();
  mobile.server.stop();
}

const encoded = await encodeMp4({
  tmp,
  shotNames: [...Object.keys(DESKTOP), "touch"],
  mp4Path: demoMp4,
  wavName: "demo.f32",
  maxMb: 38,
  audioPort: port + 2,
  padTo1080: true,
});
console.log("[film-demo] elapsed", Math.round((Date.now() - started) / 1000), "s", encoded);
const errors = [...desktop.errors, ...mobile.errors];
console.log("[film-demo] Console errors:", errors.length, errors);
if (errors.length) process.exitCode = 1;
