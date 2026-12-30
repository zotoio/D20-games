import type { App } from "../app/app.ts";
import type { BodyId } from "../content/bodies.ts";
import { SHIPS, type ShipId } from "../content/ships/index.ts";
import { frame } from "../game/crew.ts";
import { Ship } from "../game/ship.ts";
import { newShip } from "../game/state.ts";
import { Vector3 } from "three";

/** Automation surface for scripts/qa.mjs. Loaded only in development or with ?qa=1. */
export function installHooks(app: App): void {
  const game = () => {
    if (!app.game) throw new Error("no game running");
    return app.game;
  };
  const round = (n: number) => Math.round(n * 10) / 10;
  const hooks = {
    app,
    /** One plain object that says what is going on, for assertions. */
    getDiagnostics() {
      const { stage, view, game: g } = app;
      const gl = stage.renderer.getContext();
      return {
        page: app.pageId,
        locked: app.input.locked,
        audio: app.audio.running,
        webgl: String(gl.getParameter(gl.VERSION)),
        calls: stage.renderer.info.render.calls,
        triangles: stage.renderer.info.render.triangles,
        geometries: stage.renderer.info.memory.geometries,
        textures: stage.renderer.info.memory.textures,
        settled: view?.settled ?? false,
        quality: app.stage.quality,
        override: app.settings.quality,
        pixelRatio: stage.pixelRatio,
        drawingPixels: stage.renderer.domElement.width * stage.renderer.domElement.height,
        game: g && {
          seed: g.state.seed,
          day: round(g.state.time / 86400),
          credits: g.state.credits,
          ship: g.state.ship.id,
          body: g.state.body,
          docked: g.state.docked,
          landed: g.ship.landed,
          mode: g.crew.mode,
          altitude: round(g.sys.flight.altitude),
          speed: round(g.sys.flight.speed),
          hull: round(g.state.ship.hull),
          fuel: round(g.state.ship.fuel),
          supplies: round(g.state.ship.supplies),
          cargo: { ...g.state.ship.cargo },
          carried: { ...g.state.pilot.carried },
          voyage: g.state.voyage && { to: g.state.voyage.to, along: g.sys.transit.now?.along ?? 0, asleep: g.sys.transit.asleep, halted: g.sys.transit.halted },
          encounter: g.sys.encounters.current?.id ?? null,
          foes: g.sys.enemies.list.length,
          faults: [...g.state.ship.faults],
        },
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
      const gl = app.stage.renderer.getContext();
      if (draw) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    /** Lets the ground finish loading, without game time passing. */
    settle(tries = 200) {
      app.stage.idle = true;
      for (let i = 0; i < tries && !(app.view!.settled && app.view!.ready); i++) app.view!.frame(1 / 30, 1, 0);
      app.stage.idle = false;
      return app.view!.settled;
    },
    /** Skips a crossing: the ship appears over a world as if it had just arrived. */
    travel(body: BodyId) {
      const g = game();
      g.state.voyage = null;
      g.state.docked = false;
      g.state.body = body;
      g.ship.landed = false;
      g.crew.mode = "seat";
      g.enter(body);
      g.sys.transit.park();
    },
    /** Hands over a ship, fuelled and whole. */
    give(id: ShipId) {
      const g = game();
      const { pos, quat } = g.ship;
      g.state.ship = newShip(id, g.state.seed, SHIPS[id].price);
      g.ship = new Ship(id);
      g.ship.pos.copy(pos);
      g.ship.quat.copy(quat);
      g.crew.mode = "seat";
      g.crew.yaw = g.crew.pitch = 0;
    },
    /** Puts the ship at a distance from a point, looking at it from where it was. */
    face(pos: Vector3, distance: number, lift = 0) {
      const { ship, up } = game();
      const away = ship.pos.clone().sub(pos).normalize();
      ship.pos.copy(pos).addScaledVector(away, distance).addScaledVector(up, lift);
      frame(pos.clone().sub(ship.pos).normalize(), up, ship.quat);
      ship.vel.set(0, 0, 0);
      ship.throttle = 0;
    },
    /** Hangs the ship over a site at a height and level, with north ahead. */
    hover(site: string, height: number, back = 0, east = 0) {
      const g = game();
      const p = g.place.planet!;
      const s = p.sites.find((x) => x.id === site)!;
      const up = new Vector3(s.dir.x, s.dir.y, s.dir.z);
      const side = new Vector3().crossVectors(new Vector3(0, 1, 0), up).normalize();
      const north = new Vector3().crossVectors(up, side);
      const at = up.clone().multiplyScalar(p.radius).addScaledVector(north, -back).addScaledVector(side, east).normalize();
      g.ship.pos.copy(at).multiplyScalar(p.radius + p.height(at) + height + g.ship.def.gear);
      frame(north, at, g.ship.quat);
      g.ship.vel.set(0, 0, 0);
      g.ship.throttle = 0;
      g.ship.landed = false;
      g.crew.mode = "seat";
      g.crew.yaw = g.crew.pitch = 0;
      g.sys.flight.enter();
    },
  };
  Object.assign(window, { __GAME_TEST_HOOKS__: hooks });
}
