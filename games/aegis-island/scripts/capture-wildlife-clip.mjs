import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { bootFilm, encodeMp4, filmShots, FPS } from "./film-kit.mjs";

/**
 * Wildlife evidence clip, 20 s or less: close walking, alarm and flee, then a rifle kill.
 *   pnpm build && QA_GPU=1 node scripts/capture-wildlife-clip.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/wildlife/wildlife-after.mp4");
const tmp = path.join(root, "artifacts/tmp/wildlife-clip");
await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5296);
const film = await bootFilm({ port, width: 1920, height: 1080, quality: "high", shadows: false });
console.log(`[clip] GPU: ${film.gpu}`);

const stagePack = `(h, ids, temper) => {
  h.settings({ temper, weather: "clear", creatureNames: false, grain: 0, showClock: false, creatures: 0, startKit: "all", infiniteAmmo: true, pursuit: 0 });
  const g = h.app.game;
  const w = g.stage.world;
  g.sys.garage.leave();
  g.sys.fauna.wildlife.clear();
  g.sys.arsenal.weapons.equip("rifle");
  const x = w.forest.x;
  const z = w.forest.z;
  h.setState({ x, z, yaw: 0.2, time: 0.5, god: true });
  ids.forEach((id, i) => h.spawn(id, x + 2.4, z - 1.2 + i * 1.2, 1, 0));
  const list = g.sys.fauna.wildlife.list.filter((c) => ids.includes(c.species.id));
  list.forEach((c, i) => {
    c.x = g.player.x - 1.6 + i * 1.7;
    c.z = g.player.z + 3.6;
    c.y = g.stage.collision.groundAt(c.x, c.z, g.player.y + 2, 0);
    c.yaw = Math.PI * 0.5;
    c.pitch = 0;
    c.roll = 0;
    c.visual.x = c.x;
    c.visual.y = c.y;
    c.visual.z = c.z;
    c.callClock = 0.15 + i * 0.35;
  });
  g.player.yaw = Math.atan2(-(list[0].x - g.player.x), -(list[0].z - g.player.z));
  g.player.pitch = -0.12;
  return list.length;
}`;

const follow = `(a, back, side) => {
  const g = window.__GAME_TEST_HOOKS__.app.game;
  g.player.x = a.x - side;
  g.player.z = a.z - back;
  g.player.y = g.stage.collision.groundAt(g.player.x, g.player.z, g.player.y + 2, 0);
  g.player.yaw = Math.atan2(-(a.x - g.player.x), -(a.z - g.player.z));
  const aimY = a.alive ? a.y + a.h * 0.42 : a.y + 0.28;
  g.player.pitch = Math.atan2(aimY - (g.player.y + 1.42), Math.hypot(a.x - g.player.x, a.z - g.player.z));
}`;

const sideLens = `(film, list, back, lift) => {
  film.lens = () => {
    const live = list.filter((c) => c.alive !== false);
    const pack = live.length ? live : list;
    const ordered = pack.slice().sort((a, b) => (a.visual?.x ?? a.x) - (b.visual?.x ?? b.x));
    const focus = ordered[Math.floor(ordered.length / 2)] ?? pack[0];
    const x = focus.visual?.x ?? focus.x;
    const y = focus.visual?.y ?? focus.y;
    const z = focus.visual?.z ?? focus.z;
    const g = window.__GAME_TEST_HOOKS__.app.game;
    g.player.time = 0.48;
    // Stay on the open sand. A camera dropped onto a rock or into a trunk loses the animal.
    let camZ = z - back;
    let ground = g.stage.collision.groundAt(x - 0.4, camZ, y + 2, 0);
    if (ground > y + 0.55) {
      camZ = z - back - 2.8;
      ground = g.stage.collision.groundAt(x - 0.4, camZ, y + 2, 0);
    }
    const camY = Math.max(ground + 1.55, y + lift);
    return { at: [x - 0.55, camY, camZ], to: [x + 0.2, y + 0.38, z], fov: 42 };
  };
}`;

const clearStage = `(g) => {
  for (const e of g.sys.machines.list) {
    e.x = g.player.x + 260;
    e.z = g.player.z + 260;
  }
}`;

const keepLane = `(list, lane, x0, x1) => {
  for (const c of list) {
    c.z += (lane - c.z) * 0.7;
    if (Math.abs(c.z - lane) > 0.45) c.z = lane + Math.sign(c.z - lane) * 0.45;
    if (c.x < x0) { c.x = x0; c.vx = Math.abs(c.vx || 0.4); }
    if (c.x > x1) { c.x = x1; c.vx = -Math.abs(c.vx || 0.4); }
    c.visual.x = c.x;
    c.visual.z = c.z;
  }
}`;

await film.H((h) => {
  h.settings({ temper: "tame", weather: "clear", creatureNames: false, grain: 0, startKit: "all", infiniteAmmo: true, pursuit: 0 });
});
await film.page.evaluate(`(${stagePack})(window.__GAME_TEST_HOOKS__, ["moss-tapir", "basalt-ox", "alley-hound", "stilt-fox"], "tame")`);
for (let i = 0; i < 50; i++) {
  const ready = await film.H((h) => {
    h.step(0.05, true);
    return h.app.game.stage.wildlifeHeroes.group.children.some((child) => child.visible && child.type !== "Sprite");
  });
  if (ready) break;
}
await film.page.evaluate(async () => {
  const audio = window.__GAME_TEST_HOOKS__.app.audio;
  audio.start();
  await audio.wildlifeReady;
});

const shots = {
  walk: [
    6.4,
    `(h, film) => {
      film.hud(false);
      film.caption("Walking, feet planted", 1);
      (${stagePack})(h, ["moss-tapir", "basalt-ox", "alley-hound", "stilt-fox"], "tame");
      const wild = h.app.game.sys.fauna.wildlife;
      if (!wild.__step) wild.__step = wild.step.bind(wild);
      wild.step = () => {};
      film.each = (t) => {
        film.hud(false);
        const g = h.app.game;
        const list = g.sys.fauna.wildlife.list.filter((c) => c.alive);
        for (const c of list) {
          c.vx = 0.72;
          c.vz = 0;
          c.speed = 0.72;
          c.x += c.vx / 60;
          c.z += c.vz / 60;
          c.y = g.stage.collision.groundAt(c.x, c.z, c.y + 2, 0);
          c.yaw = Math.PI * 0.5;
          c.pitch = 0;
          c.roll = 0;
          c.mood = "roam";
          if (t > 0.25 && Math.abs((t * 1.6) % 1) < 0.02) c.vocal("idle", 0.9);
        }
        g.player.time = 0.48;
        (${clearStage})(g);
        (${sideLens})(film, list, 5.2, 1.35);
      };
    }`,
  ],
  flee: [
    5.2,
    `(h, film) => {
      film.hud(false);
      film.caption("Alarm and flee", 1);
      (${stagePack})(h, ["moss-tapir", "basalt-ox", "alley-hound", "stilt-fox"], "natural");
      const g = h.app.game;
      if (g.sys.fauna.wildlife.__step) g.sys.fauna.wildlife.step = g.sys.fauna.wildlife.__step;
      g.sys.fauna.wildlife.startle({ x: g.player.x, y: g.player.y, z: g.player.z }, 40);
      for (const c of g.sys.fauna.wildlife.list) {
        c.vocal("alert", 1);
        c.flee({ x: g.player.x, y: g.player.y, z: g.player.z }, 6);
        c.vocal("flee", 0.95);
      }
      film.each = () => {
        film.hud(false);
        const g = h.app.game;
        const pack = g.sys.fauna.wildlife.list.filter((c) => c.alive);
        if (!pack.length) return;
        g.player.time = 0.48;
        (${clearStage})(g);
        (${keepLane})(pack, g.player.z + 3.6, g.player.x - 0.6, g.player.x + 6.4);
        (${sideLens})(film, pack, 6.4, 1.35);
      };
    }`,
  ],
  kill: [
    7.2,
    `(h, film) => {
      film.hud(false);
      film.caption("Shot, yelp, flee, death", 1);
      (${stagePack})(h, ["moss-tapir"], "natural");
      const g = h.app.game;
      if (g.sys.fauna.wildlife.__step) g.sys.fauna.wildlife.step = g.sys.fauna.wildlife.__step;
      const lane = g.player.z + 3.6;
      film.each = (t) => {
        film.hud(false);
        const g = h.app.game;
        const a = g.sys.fauna.wildlife.list.find((c) => c.species.id === "moss-tapir") ?? g.sys.fauna.wildlife.list[0];
        if (!a) return;
        g.player.time = 0.48;
        (${clearStage})(g);
        (${follow})(a, 4.6, 1.8);
        (${keepLane})([a], lane, g.player.x - 0.8, g.player.x + 5.6);
        g.input.aim = a.alive;
        // Short burst, then the wounded animal flees, then a finishing shot.
        const burst = (t > 0.45 && t < 0.95) || (t > 2.8 && t < 4.6);
        g.input.fire = burst && a.alive;
        if (!a.alive) {
          g.input.fire = false;
          g.input.aim = false;
        }
        (${sideLens})(film, [a], a.alive ? 5.6 : 5.2, a.alive ? 1.3 : 1.15);
      };
    }`,
  ],
};

try {
  await filmShots({ page: film.page, tmp, shots, names: ["walk", "flee", "kill"], jpegQuality: 86 });
  await encodeMp4({ tmp, shotNames: ["walk", "flee", "kill"], mp4Path: out, wavName: "wildlife.wav", maxMb: 9.5, audioPort: port + 2 });
  const info = await stat(out);
  const seconds = 6.4 + 5.2 + 7.2;
  console.log(`[clip] ${out} ${(info.size / 1e6).toFixed(2)} MB, ${seconds.toFixed(1)} s at ${FPS} fps`);
  if (seconds > 20) throw new Error("clip exceeds 20 s");
  if (info.size > 10 * 1024 * 1024) throw new Error("clip exceeds 10 MB");
} finally {
  await film.browser.close();
  film.server.stop();
}
