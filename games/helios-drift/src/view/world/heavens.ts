import * as THREE from "three";
import { BIOMES } from "../../content/biomes/index.ts";
import { BODIES, BODY_IDS } from "../../content/bodies.ts";
import type { Game } from "../../game/game.ts";
import { Sky } from "../../render/sky.ts";
import type { Stage } from "../stage.ts";

const dir = new THREE.Vector3();
const light = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** Stars, the star, and every other world where it really is, though not as small as it would really look. */
export class Heavens {
  private readonly game: Game;
  private readonly stage: Stage;
  readonly sky: Sky;

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.sky = new Sky(stage.lib, game.state.seed);
    for (const id of BODY_IDS) {
      const b = BODIES[id];
      if (b.realRadius === 0) continue;
      const giant = b.kind === "giant";
      const biome = b.biome ? BIOMES[b.biome] : null;
      const second = giant ? 0x6e4a34 : biome!.ground.low;
      const looms = BODY_IDS.some((o) => BODIES[o].parent === id);
      this.sky.add(id, { looms, tint: b.tint, second, bands: giant ? 1 : 0, ring: giant ? 2.35 : 0, air: giant ? 0.5 : Math.min(1, biome!.air.density) });
    }
    stage.scene.add(this.sky.group);
  }

  update(): void {
    const { game, sky } = this;
    const { state, orbits, place, sys } = game;
    const now = state.time;
    const here = place.body ? orbits.at(place.body, now) : (sys.transit.now?.pos ?? orbits.at(state.body, now));
    const sun = place.sun(now);
    sky.yaw = place.body ? Math.atan2(sun.z, sun.x) - Math.atan2(-here.z, -here.x) : 0;
    for (const id of BODY_IDS) {
      const b = BODIES[id];
      if (b.realRadius === 0) continue;
      const p = orbits.at(id, now);
      dir.set(p.x - here.x, p.y - here.y, p.z - here.z);
      const far = Math.max(dir.length(), 5e7);
      if (dir.lengthSq() < 1) dir.copy(Y);
      dir.normalize().applyAxisAngle(Y, -sky.yaw);
      light.set(-p.x, -p.y, -p.z).normalize().applyAxisAngle(Y, -sky.yaw);
      // Eyes and lenses make bright things larger, and this makes them larger still, keeping their order.
      const near = place.body && BODIES[place.body].parent === id ? 1.7 : 1;
      sky.place(id, dir, near * 1.3 * ((b.realRadius * 1000) / far) ** 0.6, light, id !== place.body);
    }
    sky.update(this.stage.pixelRatio);
  }

  dispose(): void {
    this.sky.dispose();
  }
}
