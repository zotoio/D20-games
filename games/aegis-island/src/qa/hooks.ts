import type { App } from "../app/app.ts";
import { BIOME_IDS, type BiomeId } from "../content/biomes.ts";
import { SETTING_IDS, defOf, type Settings } from "../content/settings/index.ts";
import { SPECIES_BY_ID, speciesOf } from "../content/species/index.ts";
import type { Action } from "../game/input.ts";
import { objective } from "../game/objective.ts";
import type { SaveData } from "../game/save.ts";
import { HackPanel } from "../ui/screens/hack.ts";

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
    /** Changes settings the way the settings screen does. */
    settings(patch: Partial<Settings>) {
      app.change({ ...app.settings(), ...patch }, true);
      return app.settings();
    },
    /** Every setting with its default and the furthest values it can take. */
    settingLimits: () => SETTING_IDS.map((id) => {
      const d = defOf(id);
      return { id, def: d.def, values: d.kind === "range" ? [d.min, d.max] : d.kind === "toggle" ? [!d.def] : d.options.map((o) => o[0]) };
    }),
    speciesIds: Object.fromEntries(BIOME_IDS.map((b) => [b, speciesOf(b).map((s) => s.id)])) as Record<BiomeId, string[]>,
    /** A field guide portrait as a data URL. */
    portrait: (species: string, variant: number, w = 300, h = 200) => {
      const g = game();
      const genome = g.sys.fauna.wildlife.genome(SPECIES_BY_ID.get(species)!, variant);
      return { name: genome.name, image: g.stage.portrait(genome, w, h).toDataURL() };
    },
    /** Puts animals in the world at a point. Returns how many arrived. */
    spawn(species: string, x: number, z: number, count = 1, variant?: number) {
      const g = game();
      const s = SPECIES_BY_ID.get(species)!;
      const c = g.stage.collision;
      const cave = s.habitat === "cave" || s.habitat === "caveAir";
      return g.sys.fauna.wildlife.introduce(s, { x, y: c.groundAt(x, z, cave ? g.player.y + 2 : 1e4, 0), z }, count, variant);
    },
    creatures: () => game().sys.fauna.wildlife.list.map((c) => ({ species: c.species.id, key: c.genome.key, name: c.genome.name, mood: c.mood, x: c.x, y: c.y, z: c.z, h: c.h, hp: c.hp, alive: c.alive })),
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
    /** The open relay breach, if there is one. */
    hack: () => (app.screens.view instanceof HackPanel ? app.screens.view : null),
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
        objects: app.stage?.objectCounts ?? null,
        pointerLocked: app.input.locked,
        audio: app.audio.running,
        vehicleAudio: app.audio.vehicleDebug(),
        sky: app.stage && { time: app.stage.sky.time, day: app.stage.sky.day, night: app.stage.sky.night, phase: app.stage.sky.phase, kind: app.stage.climate.kind, wet: app.stage.climate.wet, ...app.stage.climate.now },
        game: g && {
          x: g.player.x, y: g.player.y, z: g.player.z, yaw: g.player.yaw, hp: g.player.hp, shield: g.player.shield, alive: g.player.alive, biome: g.sys.surroundings.biome, under: g.stage.under,
          riding: g.sys.garage.riding?.id ?? null, speed: g.sys.garage.riding?.speed ?? g.player.speed, enemies: g.sys.machines.list.map((e) => [e.id, e.state, Math.round(e.hp)]), bots: g.sys.skirmish.bots.filter((b) => b.alive).length, alert: g.story.alert, relays: [...g.story.relays], prompt: g.sys.interaction.prompt?.text ?? null, objective: objective(g).title,
          creatures: g.sys.fauna.wildlife.list.length, watching: g.sys.guide.watching?.genome.key ?? null, guide: [...g.sys.guide.entries], carry: g.combat.carry, sight: g.combat.sight, grip: g.combat.grip,
          net: g.net && { state: g.net.client.state, remotes: [...g.net.remotes.values()].map((r) => ({ name: r.name, x: r.x, y: r.y, z: r.z, alive: r.alive, riding: r.vehicle?.id ?? null })), mirrors: g.net.mirrors.size },
        },
      };
    },
  };
  Object.assign(window, { __GAME_TEST_HOOKS__: hooks });
}
