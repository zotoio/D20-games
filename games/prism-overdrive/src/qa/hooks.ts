import type { App } from "../app/app.ts";
import type { CircuitId } from "../content/circuits.ts";
import type { CraftId } from "../content/crafts.ts";
import type { ComfortId } from "../content/effects.ts";

/** Automation surface for scripts/qa.mjs. Loaded only in development or with ?qa=1. */
export function installHooks(app: App): void {
  const round = (n: number, k = 100) => Math.round(n * k) / k;
  const { renderer } = app.stage;
  const gl = renderer.getContext();
  const hooks = {
    app,
    /** One plain object that says what is going on, for assertions. */
    getDiagnostics() {
      const { race, view } = app;
      const { player } = race;
      return {
        page: app.page,
        circuit: race.world.id,
        seed: race.world.seed,
        phase: race.phase,
        time: round(race.time),
        lap: player.lap,
        place: player.place,
        speed: round(player.speed, 10),
        drift: { on: player.drift.on, tier: player.drift.tier, charge: round(player.drift.charge) },
        gauge: round(player.gauge),
        overdrive: round(player.overdrive),
        rift: {
          open: race.course.open,
          law: race.course.lawId(player.pose.run),
          dimension: race.course.stretchAt(player.pose.run)?.dimension ?? null,
          rifts: race.sys.rifting.count,
        },
        split: { count: race.sys.splitting.count, spread: round(race.sys.splitting.spread) },
        psi: round(race.sys.psyche.psi),
        wrath: race.crafts.filter((c) => c.wrath !== null).length,
        warning: race.sys.wrathing.warning?.name ?? null,
        darts: race.sys.wrathing.darts.filter((d) => d.live).length,
        stage: { index: race.index, name: race.stage.name, total: race.stages.length },
        tour: app.tour ? { phase: app.tour.phase, stage: app.tour.stage, points: app.tour.points, bonus: app.tour.bonus, shop: app.tour.shop, levels: { ...app.tour.levels } } : null,
        crafts: race.crafts.length,
        shards: race.sys.breaking.shards.length,
        camera: view.rig.id,
        comfort: app.settings.comfort,
        quality: app.stage.quality,
        override: app.qualityOverride,
        pixelRatio: renderer.getPixelRatio(),
        drawingPixels: renderer.domElement.width * renderer.domElement.height,
        levels: { ...app.settings.levels },
        audio: app.audio.running,
        hand: { ...app.hand },
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
      };
    },
    /** Takes over the clock. Frames then only happen through step(). */
    manual(on: boolean) {
      app.manual = on;
    },
    /** Runs game time without drawing, then draws the last frame and waits for the graphics card. */
    step(seconds: number, draw = true) {
      const n = Math.max(1, Math.round(seconds * 60));
      for (let i = 1; i <= n; i++) {
        app.stage.idle = !(draw && i === n);
        app.frame(1 / 60);
      }
      app.stage.idle = false;
      if (draw) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    /** Goes to another world and waits until it stands. */
    async enter(circuit: CircuitId, seed = "", craft?: CraftId) {
      app.settings = { ...app.settings, circuit, craft: craft ?? app.settings.craft, seeds: { ...app.settings.seeds, [circuit]: seed } };
      if (app.page !== "title") app.leave();
      app.setSeed(seed);
      await app.ready;
    },
    comfort: (id: ComfortId) => app.setComfort(id),
    /** Starts a race, with the computer at the player's wheel if asked. */
    race(auto = false) {
      app.go();
      app.race.autopilot = auto;
    },
    /** Runs until something is true, or the time is up. */
    until(done: (a: App) => boolean, limit: number) {
      for (let t = 0; t < limit; t += 1 / 60) {
        if (done(app)) return true;
        hooks.step(1 / 60, false);
      }
      return done(app);
    },
    /** How bright the last picture is, over a grid of points: share of black, share of white, mean, and how much colours differ. */
    look() {
      const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      hooks.step(1 / 60);
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let [n, black, white, sum, square, colour] = [0, 0, 0, 0, 0, 0];
      for (let i = 0; i < px.length; i += 4 * 17) {
        const [r, g, b] = [px[i]!, px[i + 1]!, px[i + 2]!];
        const v = (r * 0.2126 + g * 0.7152 + b * 0.0722) / 255;
        n++;
        if (v < 0.02) black++;
        if (v > 0.97) white++;
        sum += v;
        square += v * v;
        colour += (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      }
      const mean = sum / n;
      return { black: round(black / n, 1000), white: round(white / n, 1000), mean: round(mean, 1000), spread: round(Math.sqrt(Math.max(0, square / n - mean * mean)), 1000), colour: round(colour / n, 1000) };
    },
  };
  Object.assign(window, { __GAME_TEST_HOOKS__: hooks });
}
