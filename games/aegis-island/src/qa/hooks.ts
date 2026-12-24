import type { App } from "../app.ts";
import type { Action } from "../game/input.ts";
import type { SaveData } from "../game/save.ts";

/** Automation surface for scripts/qa.mjs. Loaded only in development or with ?qa=1. */
export function installHooks(app: App): void {
  const game = () => {
    if (!app.game) throw new Error("no run in progress");
    return app.game;
  };
  const hooks = {
    app,
    /** Takes over the clock. Frames then only happen through step(). */
    manual(on: boolean) {
      app.manual = on;
    },
    setSeed(seed: number, mode: "story" | "skirmish" = "story", chaos = false) {
      app.newIsland(seed, mode, chaos);
    },
    setState(s: { x?: number; y?: number; z?: number; yaw?: number; pitch?: number; hp?: number; time?: number; god?: boolean }) {
      const g = game();
      const p = g.player;
      if (s.x !== undefined && s.z !== undefined) p.place(s.x, s.y ?? g.stage.collision.groundAt(s.x, s.z, 1e4, 0), s.z, s.yaw ?? p.yaw);
      if (s.yaw !== undefined) p.yaw = s.yaw;
      if (s.pitch !== undefined) p.pitch = s.pitch;
      if (s.hp !== undefined) p.hp = s.hp;
      if (s.time !== undefined) g.stage.sky.time = s.time;
      if (s.god) p.invulnerable = 1e6;
    },
    hold(a: Action, on: boolean) {
      app.input.simulate(a, on);
    },
    /** Runs frames without drawing, then draws the last one and waits for the GPU. */
    step(seconds: number, draw = true) {
      const n = Math.max(1, Math.round(seconds * 60));
      for (let i = 1; i <= n; i++) {
        app.draw = draw && i === n;
        app.frame(1 / 60);
      }
      app.draw = true;
      const gl = app.renderer.getContext();
      if (draw) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    save: (): SaveData => game().snapshot(),
    getDiagnostics() {
      const g = app.game;
      const i = app.renderer.info;
      return {
        screen: app.screen,
        seed: app.stage?.world.seed ?? null,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        calls: i.render.calls,
        triangles: i.render.triangles,
        pointerLocked: app.input.locked,
        audio: app.audio.running,
        game: g && {
          x: g.player.x, y: g.player.y, z: g.player.z, yaw: g.player.yaw, hp: g.player.hp, shield: g.player.shield, alive: g.player.alive, biome: g.biome, under: g.stage.under,
          riding: g.riding?.id ?? null, speed: g.riding?.speed ?? g.player.speed, enemies: g.enemies.map((e) => [e.id, e.state, Math.round(e.hp)]), bots: g.bots.filter((b) => b.alive).length, alert: g.story.alert, relays: [...g.story.relays], prompt: g.prompt?.text ?? null, objective: g.objective().title,
          net: g.net && { state: g.net.client.state, remotes: [...g.net.remotes.values()].map((r) => ({ name: r.name, x: r.x, y: r.y, z: r.z, alive: r.alive, riding: r.vehicle?.id ?? null })), mirrors: g.net.mirrors.size },
        },
      };
    },
  };
  Object.assign(window, { __GAME_TEST_HOOKS__: hooks });
}
