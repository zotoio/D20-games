import { mkdir, rm, stat } from "node:fs/promises";
import path from "node:path";
import { bootFilm, encodeMp4, filmShots, FPS } from "./film-kit.mjs";

/**
 * 12–15 s wildlife clip: idle calls, alarm and flee, then pain reactions.
 *   pnpm build && QA_GPU=1 node scripts/capture-wildlife-clip.mjs
 */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/wildlife/wildlife-after.mp4");
const tmp = path.join(root, "artifacts/tmp/wildlife-clip");
await rm(tmp, { recursive: true, force: true });
await mkdir(tmp, { recursive: true });

const port = Number(process.env.CAPTURE_PORT ?? 5296);
const film = await bootFilm({ port, width: 1920, height: 1080, quality: "ultra" });
console.log(`[clip] GPU: ${film.gpu}`);

const stageHerd = `(h, temper) => {
  h.settings({ temper, weather: "clear", creatureNames: false, grain: 0, showClock: false, creatures: 0 });
  const g = h.app.game;
  const w = g.stage.world;
  g.sys.garage.leave();
  g.sys.fauna.wildlife.clear();
  const x = w.forest.x;
  const z = w.forest.z;
  h.setState({ x, z, yaw: 0.15, time: 0.38, god: true });
  h.spawn("moss-tapir", x + 3.4, z + 1.2, 6, 0);
  const list = g.sys.fauna.wildlife.list.filter((c) => c.species.id === "moss-tapir");
  list.forEach((c, i) => {
    const a = -0.7 + i * 0.28;
    c.x = g.player.x + Math.sin(a) * (4.2 + (i % 3) * 0.7);
    c.z = g.player.z + Math.cos(a) * (4.2 + (i % 3) * 0.7);
    c.y = g.stage.collision.groundAt(c.x, c.z, g.player.y + 2, 0);
    c.yaw = Math.atan2(g.player.x - c.x, g.player.z - c.z) + (i - 2.5) * 0.18;
    c.visual.x = c.x;
    c.visual.y = c.y;
    c.visual.z = c.z;
    c.callClock = 0.15 + i * 0.35;
  });
  const a = list[0];
  if (a) {
    g.player.yaw = Math.atan2(-(a.x - g.player.x), -(a.z - g.player.z));
    g.player.pitch = -0.06;
  }
  return list.length;
}`;

await film.H((h) => {
  h.settings({ temper: "tame", weather: "clear", creatureNames: false, grain: 0 });
});
await film.page.evaluate(`(${stageHerd})(window.__GAME_TEST_HOOKS__, "tame")`);
for (let i = 0; i < 40; i++) {
  const ready = await film.H((h) => {
    h.step(0.05, true);
    return h.app.game.stage.wildlifeHeroes.group.children.some((child) => child.visible && child.type !== "Sprite");
  });
  if (ready) break;
}
await film.H((h) => h.step(0.6, true));

const shots = {
  idle: [
    4.2,
    `(h, film) => {
      film.hud(false);
      film.caption("Idle calls", 1);
      (${stageHerd})(h, "tame");
      film.each = (t) => {
        film.hud(false);
        const g = h.app.game;
        for (const e of [...g.sys.machines.list]) g.sys.machines.drop(e);
        const list = g.sys.fauna.wildlife.list.filter((c) => c.alive);
        if (t > 0.4 && Math.abs(t % 1.3) < 0.02) list[Math.floor(t) % Math.max(1, list.length)]?.vocal("idle", 0.8);
        const a = list[0];
        if (!a) return;
        const dx = a.x - g.player.x;
        const dz = a.z - g.player.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 6.2) {
          g.player.x = a.x - (dx / d) * 5.4;
          g.player.z = a.z - (dz / d) * 5.4;
        }
        g.player.yaw = Math.atan2(-(a.x - g.player.x), -(a.z - g.player.z));
        g.player.pitch = Math.atan2(a.y + a.h * 0.45 - (g.player.y + 1.55), Math.hypot(a.x - g.player.x, a.z - g.player.z));
      };
    }`,
  ],
  flee: [
    4.4,
    `(h, film) => {
      film.hud(false);
      film.caption("Alarm and flee", 1);
      (${stageHerd})(h, "natural");
      const g = h.app.game;
      g.sys.fauna.wildlife.startle({ x: g.player.x, y: g.player.y, z: g.player.z }, 40);
      for (const c of g.sys.fauna.wildlife.list) {
        c.vocal("alert", 0.95);
        c.flee({ x: g.player.x, y: g.player.y, z: g.player.z }, 6);
        c.vocal("flee", 0.9);
      }
      film.each = () => {
        film.hud(false);
        const g = h.app.game;
        for (const e of [...g.sys.machines.list]) g.sys.machines.drop(e);
        const a = g.sys.fauna.wildlife.list.find((c) => c.alive);
        if (!a) return;
        const dx = a.x - g.player.x;
        const dz = a.z - g.player.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 6.2) {
          g.player.x = a.x - (dx / d) * 5.4;
          g.player.z = a.z - (dz / d) * 5.4;
        }
        g.player.yaw = Math.atan2(-(a.x - g.player.x), -(a.z - g.player.z));
        g.player.pitch = Math.atan2(a.y + a.h * 0.4 - (g.player.y + 1.55), Math.hypot(a.x - g.player.x, a.z - g.player.z));
      };
    }`,
  ],
  pain: [
    5.2,
    `(h, film) => {
      film.hud(false);
      film.caption("Pain and herd answer", 1);
      (${stageHerd})(h, "natural");
      h.step(1.15, true);
      const g = h.app.game;
      g.sys.fauna.wildlife.voices = 0;
      const list = g.sys.fauna.wildlife.list.filter((c) => c.alive && c.species.id === "moss-tapir");
      const at = { x: g.player.x, y: g.player.y + 1.4, z: g.player.z };
      if (list[0]) {
        list[0].hit(6, g.player, "rifle", at);
        list[0].vocal("painLight", 1.1);
      }
      if (list[1]) {
        list[1].hit(28, g.player, "rifle", at);
        list[1].vocal("painHeavy", 1.15);
      }
      if (list[2]) {
        list[2].hp = Math.min(list[2].hp, list[2].genome.hp * 0.28);
        list[2].hit(4, g.player, "rifle", at);
        list[2].vocal("distress", 1);
      }
      for (const c of list.slice(3, 6)) c.vocal("herd", 0.8);
      film.each = (t) => {
        film.hud(false);
        const g = h.app.game;
        for (const e of [...g.sys.machines.list]) g.sys.machines.drop(e);
        if ((t > 1.4 && t < 1.44) || (t > 3.1 && t < 3.14)) {
          g.sys.fauna.wildlife.voices = 0;
          const hurt = g.sys.fauna.wildlife.list.find((c) => c.alive && c.species.id === "moss-tapir");
          hurt?.vocal("distress", 1);
        }
        const a = g.sys.fauna.wildlife.list.find((c) => c.alive);
        if (!a) return;
        const dx = a.x - g.player.x;
        const dz = a.z - g.player.z;
        const d = Math.hypot(dx, dz) || 1;
        if (d > 6.2) {
          g.player.x = a.x - (dx / d) * 5.4;
          g.player.z = a.z - (dz / d) * 5.4;
        }
        g.player.yaw = Math.atan2(-(a.x - g.player.x), -(a.z - g.player.z));
        g.player.pitch = Math.atan2(a.y + a.h * 0.4 - (g.player.y + 1.55), Math.hypot(a.x - g.player.x, a.z - g.player.z));
      };
    }`,
  ],
};

try {
  await filmShots({ page: film.page, tmp, shots, names: ["idle", "flee", "pain"], jpegQuality: 86 });
  await encodeMp4({ tmp, shotNames: ["idle", "flee", "pain"], mp4Path: out, wavName: "wildlife.wav", maxMb: 9.5, audioPort: port + 2 });
  const info = await stat(out);
  const seconds = 4.2 + 4.4 + 5.2;
  console.log(`[clip] ${out} ${(info.size / 1e6).toFixed(2)} MB, ${seconds.toFixed(1)} s at ${FPS} fps`);
  if (info.size > 10 * 1024 * 1024) throw new Error("clip exceeds 10 MB");
} finally {
  await film.browser.close();
  film.server.stop();
}
