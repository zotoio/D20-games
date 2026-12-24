import * as THREE from "three";
import { smoothstep } from "@demos/core";
import { BIOMES, type BiomeId, type MotesId } from "../content/biomes.ts";
import { terrainHeight } from "../world/sample.ts";
import { LAVA_LEVEL, type World } from "../world/types.ts";
import { CELL_GLOW, CELL_SMOKE, CELL_SPARK, type Fx } from "./fx.ts";

const FLAME = [new THREE.Color(3.4, 1.0, 0.16), new THREE.Color(4.2, 1.7, 0.35), new THREE.Color(2.2, 0.45, 0.07)] as const;
const r = (a: number, b: number) => a + Math.random() * (b - a);

export interface AmbienceView {
  fx: Fx;
  world: World;
  eye: { x: number; y: number; z: number };
  biome: BiomeId;
  under: number;
  /** Particle budget, where 1 is the medium preset. */
  scale: number;
  /** Daylight on a particle, 0 to 1. */
  light: number;
  /** Metres to the middle of the crater. */
  crater: number;
}

/** What drifts through the air of a biome. A biome names its own in the content table. */
const MOTES: Readonly<Record<MotesId, (v: AmbienceView) => void>> = {
  pollen(v) {
    if (v.under >= 0.1) return;
    if (Math.random() < 0.5 * v.scale) v.fx.particle({ x: v.eye.x + r(-14, 14), y: v.eye.y + r(-1, 4), z: v.eye.z + r(-14, 14), vx: r(-0.3, 0.3), vy: r(-0.1, 0.25), vz: r(-0.3, 0.3), life: r(4, 8), s0: 0.03, s1: 0.03, color: new THREE.Color(1.6, 1.7, 0.8).multiplyScalar(0.25 + v.light), add: 1, alpha: 0.6, cell: CELL_GLOW });
    if (Math.random() < 0.12 * v.scale) {
      const x = v.eye.x + r(-46, 46);
      const z = v.eye.z + r(-46, 46);
      v.fx.particle({ x, y: terrainHeight(v.world.height, x, z) + r(0.5, 2.5), z, vx: r(-0.2, 0.2), vz: r(-0.2, 0.2), life: r(8, 14), s0: 7, s1: 16, color: new THREE.Color(0xb7c6bb).multiplyScalar(0.12 + v.light * 0.72), add: 0, alpha: 0.12, cell: CELL_SMOKE });
    }
  },
  sparks(v) {
    if (Math.random() >= 0.08) return;
    const p = v.world.pylons[Math.floor(Math.random() * v.world.pylons.length)];
    if (p && Math.hypot(p.x - v.eye.x, p.z - v.eye.z) < 90) for (let i = 0; i < 6; i++) v.fx.particle({ x: p.x, y: p.y + r(8, 16), z: p.z, vx: r(-3, 3), vy: r(0, 3), vz: r(-3, 3), life: r(0.5, 1.2), s0: 0.05, s1: 0.02, color: new THREE.Color(9, 2.6, 1), add: 1, cell: CELL_SPARK, gravity: 9, drag: 0.6 });
  },
};

function fires(v: AmbienceView): void {
  for (const f of v.world.lights) {
    if (!f.flame || Math.hypot(f.x - v.eye.x, f.z - v.eye.z) > 110) continue;
    const y = f.y - 0.75;
    for (let i = 0; i < 3; i++) v.fx.particle({ x: f.x + r(-0.22, 0.22), y: y + r(0, 0.12), z: f.z + r(-0.22, 0.22), vx: r(-0.15, 0.15), vy: r(0.7, 1.7), vz: r(-0.15, 0.15), life: r(0.35, 0.75), s0: r(0.4, 0.6), s1: 0.08, color: FLAME[i]!, add: 1, alpha: 0.7, cell: CELL_SMOKE, drag: 0.4 });
    if (Math.random() < 0.25) v.fx.particle({ x: f.x + r(-0.2, 0.2), y: y + 0.4, z: f.z + r(-0.2, 0.2), vx: r(-0.5, 0.5), vy: r(1.2, 2.8), vz: r(-0.5, 0.5), life: r(0.8, 1.8), s0: 0.035, s1: 0.01, color: FLAME[1]!, add: 1, cell: CELL_GLOW, drag: 0.4 });
    if (Math.random() < 0.18) v.fx.particle({ x: f.x, y: y + 1.1, z: f.z, vx: r(-0.2, 0.2), vy: r(0.9, 1.5), vz: r(-0.2, 0.2), life: r(3, 6), s0: 0.4, s1: 2.2, color: new THREE.Color(0x8a8680).multiplyScalar(0.12 + v.light * 0.7), add: 0, alpha: 0.16, cell: CELL_SMOKE, drag: 0.1 });
  }
}

function ashfall(v: AmbienceView): void {
  const c = v.world.volcano;
  if (v.crater < 420 && v.under < 0.5) {
    const near = 1 - smoothstep(60, 420, v.crater);
    if (Math.random() < near * v.scale) v.fx.particle({ x: v.eye.x + r(-22, 22), y: v.eye.y + r(3, 12), z: v.eye.z + r(-22, 22), vx: r(-0.6, 0.6), vy: r(-1.3, -0.6), vz: r(-0.6, 0.6), life: r(5, 9), s0: 0.05, s1: 0.05, color: new THREE.Color(0xb5aca4).multiplyScalar(0.15 + v.light * 0.7), add: 0, alpha: 0.75, cell: CELL_GLOW });
    if (v.crater < 170) for (let i = 0; i < 2; i++) v.fx.particle({ x: c.x + r(-56, 56), y: LAVA_LEVEL + 1, z: c.z + r(-56, 56), vx: r(-2, 2), vy: r(3, 9), vz: r(-2, 2), life: r(3, 7), s0: 0.16, s1: 0.03, color: new THREE.Color(8, 2.2, 0.4), add: 1, cell: CELL_GLOW, drag: 0.2 });
  }
}

function caveDust(v: AmbienceView): void {
  if (v.under > 0.4 && Math.random() < 0.5) v.fx.particle({ x: v.eye.x + r(-9, 9), y: v.eye.y + r(-1, 3), z: v.eye.z + r(-9, 9), vx: r(-0.1, 0.1), vy: r(-0.12, 0.06), vz: r(-0.1, 0.1), life: r(4, 8), s0: 0.02, s1: 0.02, color: new THREE.Color(0.4, 1.1, 1), add: 1, alpha: 0.5, cell: CELL_GLOW });
}

/** Everything that hangs in the air: fires, the volcano's plume and ash, cave dust, and each biome's own motes. */
export class Ambience {
  private clock = 0;
  private plumeReady = false;

  update(dt: number, view: () => AmbienceView): void {
    this.clock += dt;
    if (this.clock < 0.05) return;
    this.clock = 0;
    const v = view();
    fires(v);
    this.plume(v);
    ashfall(v);
    caveDust(v);
    const { motes } = BIOMES[v.biome];
    if (motes) MOTES[motes](v);
  }

  private plume(v: AmbienceView): void {
    const c = v.world.volcano;
    const rate = 0.32 * v.scale + 0.1;
    const smoke = (age: number) => {
      const a = r(0, 6.28);
      const d = r(0, 34);
      const color = new THREE.Color(0x6d615a).multiplyScalar(0.12 + v.light * r(0.5, 0.85)).add(new THREE.Color(0.012, 0.003, 0.001));
      v.fx.particle({ x: c.x + Math.cos(a) * d, y: LAVA_LEVEL + 12, z: c.z + Math.sin(a) * d, vx: r(-1, 1), vy: r(9, 15), vz: r(-1, 1), life: r(20, 30), s0: 24, s1: r(110, 190), color, add: 0, alpha: 0.4, cell: CELL_SMOKE, drag: 0.045, age });
    };
    if (!this.plumeReady) {
      this.plumeReady = true;
      for (let age = 26; age > 0; age -= 0.05 / rate) smoke(age);
    }
    if (v.under < 0.8 && Math.random() < rate) {
      smoke(0);
      const a = r(0, 6.28);
      const d = r(0, 30);
      if (v.crater > 160) v.fx.particle({ x: c.x + Math.cos(a) * d, y: LAVA_LEVEL + 10, z: c.z + Math.sin(a) * d, vy: r(8, 13), life: r(4, 7), s0: 26, s1: 50, color: new THREE.Color(0.55, 0.12, 0.03), add: 1, alpha: 0.2, cell: CELL_SMOKE, drag: 0.05 });
    }
  }
}
