import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { bootFilm, encodeMp4, filmShots } from "./film-kit.mjs";

/**
 * Renders the story intro into videos/intro.mp4 from the production build.
 * Kinetic captions carry the lore. The soundtrack is the game's adaptive WebAudio score.
 * No voice or TTS.
 *
 * Usage:
 *   QA_GPU=1 node scripts/film-intro.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const tmp = path.join(root, "artifacts/tmp/intro-film");
const introMp4 = path.join(root, "videos/intro.mp4");
const introPoster = path.join(root, "artifacts/media/intro-poster.jpg");
const port = Number(process.env.FILM_PORT ?? 5312);

const SHOTS = {
  open: [6.0, (h, film) => {
    const camp = h.app.stage.world.spawn;
    const a = Math.atan2(camp.z, camp.x);
    const edge = film.shore(a);
    const at = (r, y, turn) => [Math.cos(a + turn) * r, y, Math.sin(a + turn) * r];
    h.settings({ weather: "clear" });
    h.setState({ x: camp.x, z: camp.z, time: 0.31 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp(at(edge + 150, 12, 0.16), at(edge - 18, 32, -0.02), t / 6.0),
      to: film.lerp([0, 48, 0], [0, 100, 0], t / 6.0),
      fov: 50,
    });
    film.settle(3);
    film.each = (t) => {
      film.title(Math.min((t - 0.5) / 0.7, (5.5 - t) / 0.6));
      film.caption("Forty-one came ashore. The camp still counts that way.", Math.min((t - 2.4) / 0.4, (5.6 - t) / 0.4));
    };
  }],
  camp: [6.0, (h, film) => {
    const n = h.app.game.sys.scenery.npcs.find((q) => q.id === "okafor");
    h.settings({ weather: "clear" });
    h.setState({ x: n.x + 2.6, z: n.z + 2.4, time: 0.34 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp([n.x + 3.1, n.y + 1.55, n.z + 3.0], [n.x + 1.7, n.y + 1.4, n.z + 1.6], t / 6.0),
      to: [n.x, n.y + 1.15, n.z],
      fov: 44,
    });
    film.settle(2.5);
    film.each = (t) => film.caption("AEGIS runs this island through four relays. Cut three. Then we climb. That is the job they give you.", Math.min((t - 0.4) / 0.4, (5.6 - t) / 0.4));
  }],
  palms: [5.5, (h, film) => {
    const palms = h.app.stage.world.trees.filter((t) => t.kind === 2);
    const p = palms[0];
    h.settings({ weather: "clear" });
    h.setState({ x: p.x + 7, z: p.z + 9, yaw: Math.atan2(-(p.x - (p.x + 7)), -(p.z - (p.z + 9))), pitch: 0.1, time: 0.33 });
    film.hud(false);
    film.settle(2);
    film.hold("forward");
    film.each = (t) => {
      film.look(h.app.game.player.yaw + 0.002, 0.08, 2);
      film.caption("Landfall Coast. The last free beach on the island.", Math.min((t - 0.3) / 0.4, (5.1 - t) / 0.4));
    };
  }],
  jungle: [6.0, (h, film) => {
    const path = film.road("forest-trail").slice(8);
    h.settings({ weather: "clear" });
    h.setState({ x: path[0].x, z: path[0].z, yaw: Math.atan2(-(path[2].x - path[0].x), -(path[2].z - path[0].z)), time: 0.42 });
    film.hud(false);
    h.app.game.sys.surroundings.biome = null;
    film.settle(4);
    film.hold("forward");
    film.each = (t) => {
      film.walk(path, { pitch: 0.05, metres: 8, quick: 2.4 });
      film.caption("The canopy hides a relay bolted onto stone a thousand years old.", Math.min((t - 0.4) / 0.4, (5.6 - t) / 0.4));
    };
  }],
  city: [6.5, (h, film) => {
    const start = film.cityAt(-24, 82);
    const look = film.cityAt(-40, 50);
    h.settings({ weather: "clear" });
    h.setState({
      x: start.x,
      z: start.z,
      yaw: Math.atan2(-(look.x - start.x), -(look.z - start.z)),
      pitch: 0.04,
      time: 0.4,
    });
    film.hud(false);
    film.settle(3);
    film.hold("forward");
    film.each = (t) => {
      const dest = film.cityAt(-46, 46);
      film.look(Math.atan2(-(dest.x - h.app.game.player.x), -(dest.z - h.app.game.player.z)), 0.05, 2.2);
      film.caption("Occupancy: 0. Satisfaction: 100 percent. The lights still come on at dusk, for no one who answers.", Math.min((t - 0.4) / 0.4, (6.1 - t) / 0.4));
    };
  }],
  cave: [5.5, (h, film) => {
    h.settings({ weather: "clear" });
    h.setState({ x: -726, y: 9.2, z: 4.5, yaw: -Math.PI / 2, time: 0.5 });
    film.hud(false);
    film.lens = (t) => ({
      at: film.lerp([-738, 10.6, 4.2], [-692, 10.1, 6.2], t / 5.5),
      to: film.lerp([-705, 9.8, 5.2], [-660, 10.2, 6.8], t / 5.5),
      fov: 58,
    });
    film.settle(3);
    h.app.game.sys.lamp.on = true;
    film.each = (t) => film.caption("The vault keeps 9.1 million hours of voices. They never agreed who should switch it off.", Math.min((t - 0.4) / 0.4, (5.1 - t) / 0.4));
  }],
  volcano: [7.0, (h, film) => {
    const { volcano: v } = h.app.stage.world;
    h.settings({ weather: "clear" });
    h.setState({ x: v.x + 24, y: 163, z: v.z - 8, time: 0.76 });
    film.hud(false);
    film.lens = (t) => {
      const a = 0.7 + t * 0.12;
      const r = 104 + t * 18;
      return { at: [v.x + Math.cos(a) * r, 198 + t * 12, v.z + Math.sin(a) * r], to: [v.x, 152, v.z], fov: 54 };
    };
    film.settle(3);
    film.each = (t) => {
      film.caption("When the nexus goes quiet, the mountain keeps the heat. Probably.", Math.min((t - 0.3) / 0.4, (4.4 - t) / 0.4));
      film.title(Math.min((t - 4.4) / 0.6, 1));
    };
  }],
};

const INTRO_SHOTS = Object.keys(SHOTS);

await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });
await mkdir(path.join(root, "videos"), { recursive: true });
await mkdir(path.join(root, "artifacts/media"), { recursive: true });

const started = Date.now();
const film = await bootFilm({ port, width: 1920, height: 1080 });
console.log("[film-intro] GPU:", film.gpu);
try {
  await filmShots({
    page: film.page,
    tmp,
    shots: SHOTS,
    names: INTRO_SHOTS,
    onFrame: async (name, i, buf) => {
      if (name === "open" && i === Math.round(2.6 * 60)) await writeFile(introPoster, buf);
    },
  });
} finally {
  await film.browser.close();
  film.server.stop();
}

const encoded = await encodeMp4({
  tmp,
  shotNames: INTRO_SHOTS,
  mp4Path: introMp4,
  wavName: "intro.f32",
  maxMb: 28,
  audioPort: port + 1,
});
console.log("[film-intro] elapsed", Math.round((Date.now() - started) / 1000), "s", encoded);
console.log("[film-intro] Console errors:", film.errors.length, film.errors);
if (film.errors.length) process.exitCode = 1;
