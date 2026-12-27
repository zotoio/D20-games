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
  /** Volcanic slope fumarole vents for local geothermal steam & ember wisps. */
  fumaroles?: readonly { x: number; y: number; z: number }[];
}

/** What drifts through the air of a biome. A biome names its own in the content table. */
const MOTES: Readonly<Record<MotesId, (v: AmbienceView) => void>> = {
  pollen(v) {
    if (v.under >= 0.1) return;
    if (Math.random() < 0.72 * v.scale) {
      // Golden sunlit pollen by day; glowing bioluminescent fireflies at dusk/night.
      const col = v.light < 0.35 ? new THREE.Color(1.4, 2.4, 0.7) : new THREE.Color(1.7, 1.85, 0.85).multiplyScalar(0.35 + v.light);
      v.fx.particle({ x: v.eye.x + r(-16, 16), y: v.eye.y + r(-1.2, 4.6), z: v.eye.z + r(-16, 16), vx: r(-0.35, 0.35), vy: r(-0.1, 0.28), vz: r(-0.35, 0.35), life: r(4, 8), s0: 0.036, s1: 0.025, color: col, add: 1, alpha: 0.72, cell: CELL_GLOW });
    }
    if (Math.random() < 0.16 * v.scale) {
      const x = v.eye.x + r(-48, 48);
      const z = v.eye.z + r(-48, 48);
      v.fx.particle({ x, y: terrainHeight(v.world.height, x, z) + r(0.5, 2.6), z, vx: r(-0.25, 0.25), vz: r(-0.25, 0.25), life: r(8, 14), s0: 7.5, s1: 17, color: new THREE.Color(0xb8c8bd).multiplyScalar(0.14 + v.light * 0.72), add: 0, alpha: 0.13, cell: CELL_SMOKE });
    }
  },
  sparks(v) {
    if (Math.random() >= 0.11 * v.scale) return;
    const p = v.world.pylons[Math.floor(Math.random() * v.world.pylons.length)];
    if (p && Math.hypot(p.x - v.eye.x, p.z - v.eye.z) < 110) for (let i = 0; i < 7; i++) v.fx.particle({ x: p.x, y: p.y + r(8, 17), z: p.z, vx: r(-3.2, 3.2), vy: r(0, 3.4), vz: r(-3.2, 3.2), life: r(0.5, 1.3), s0: 0.055, s1: 0.02, color: new THREE.Color(9, 2.8, 1), add: 1, cell: CELL_SPARK, gravity: 9, drag: 0.6 });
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
  if (v.crater < 460 && v.under < 0.5) {
    const near = 1 - smoothstep(60, 460, v.crater);
    if (Math.random() < near * v.scale * 1.35) v.fx.particle({ x: v.eye.x + r(-24, 24), y: v.eye.y + r(3, 13), z: v.eye.z + r(-24, 24), vx: r(-0.7, 0.7), vy: r(-1.35, -0.55), vz: r(-0.7, 0.7), life: r(5, 9), s0: 0.055, s1: 0.045, color: new THREE.Color(0xb8aea6).multiplyScalar(0.16 + v.light * 0.7), add: 0, alpha: 0.78, cell: CELL_GLOW });
    // Glowing drifting embers across the volcanic slopes & rim.
    if (Math.random() < near * v.scale * 0.85) v.fx.particle({ x: v.eye.x + r(-20, 20), y: v.eye.y + r(-1, 6), z: v.eye.z + r(-20, 20), vx: r(-1.1, 1.1), vy: r(0.5, 2.4), vz: r(-1.1, 1.1), life: r(2.5, 5.5), s0: 0.06, s1: 0.015, color: new THREE.Color(8.5, 2.4, 0.45), add: 1, alpha: 0.85, cell: CELL_GLOW, drag: 0.35 });
    if (v.crater < 190) for (let i = 0; i < 3; i++) v.fx.particle({ x: c.x + r(-58, 58), y: LAVA_LEVEL + 1, z: c.z + r(-58, 58), vx: r(-2.2, 2.2), vy: r(3.2, 10), vz: r(-2.2, 2.2), life: r(3, 7.5), s0: 0.17, s1: 0.03, color: new THREE.Color(9, 2.4, 0.45), add: 1, cell: CELL_GLOW, drag: 0.2 });
  }
}

function caveDust(v: AmbienceView): void {
  if (v.under > 0.35 && Math.random() < 0.78 * v.scale) {
    const violet = Math.random() < 0.28;
    const col = violet ? new THREE.Color(0.95, 0.55, 1.6) : new THREE.Color(0.35, 1.35, 1.25);
    v.fx.particle({ x: v.eye.x + r(-11, 11), y: v.eye.y + r(-1.2, 3.8), z: v.eye.z + r(-11, 11), vx: r(-0.14, 0.14), vy: r(-0.08, 0.14), vz: r(-0.14, 0.14), life: r(4.5, 9), s0: 0.028, s1: 0.02, color: col, add: 1, alpha: 0.65, cell: CELL_GLOW });
  }
}

function fumarolePlumes(v: AmbienceView): void {
  if (!v.fumaroles || v.under > 0.5 || v.crater > 440) return;
  for (const f of v.fumaroles) {
    if (Math.hypot(f.x - v.eye.x, f.z - v.eye.z) > 95) continue;
    if (Math.random() < 0.28 * v.scale) {
      v.fx.particle({ x: f.x + r(-0.25, 0.25), y: f.y + 0.2, z: f.z + r(-0.25, 0.25), vx: r(-0.25, 0.25), vy: r(1.6, 3.2), vz: r(-0.25, 0.25), life: r(2.2, 4.5), s0: 0.45, s1: 2.8, color: new THREE.Color(0x9a918a).multiplyScalar(0.16 + v.light * 0.65), add: 0, alpha: 0.22, cell: CELL_SMOKE, drag: 0.2 });
    }
    if (Math.random() < 0.14 * v.scale) {
      v.fx.particle({ x: f.x + r(-0.2, 0.2), y: f.y + 0.15, z: f.z + r(-0.2, 0.2), vx: r(-0.5, 0.5), vy: r(2.0, 4.6), vz: r(-0.5, 0.5), life: r(1.2, 2.4), s0: 0.055, s1: 0.015, color: FLAME[1]!, add: 1, alpha: 0.85, cell: CELL_GLOW, drag: 0.35 });
    }
  }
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
    fumarolePlumes(v);
    caveDust(v);
    const { motes } = BIOMES[v.biome];
    if (motes) MOTES[motes](v);
  }

  private plume(v: AmbienceView): void {
    const c = v.world.volcano;
    const rate = 0.22 * v.scale + 0.08;
    const smoke = (age: number) => {
      const a = r(0, 6.28);
      const d = r(0, 34);
      // Sunlit cool volcanic steam-and-ash plume drifting wind-swept across the trade winds.
      const color = new THREE.Color(0x9ea8b4).multiplyScalar(0.24 + v.light * r(0.65, 0.96));
      v.fx.particle({ x: c.x + Math.cos(a) * d, y: LAVA_LEVEL + 14, z: c.z + Math.sin(a) * d, vx: r(4.8, 8.2), vy: r(6.2, 11.2), vz: r(2.0, 4.4), life: r(20, 30), s0: 26, s1: r(150, 240), color, add: 0, alpha: 0.14, cell: CELL_SMOKE, drag: 0.028, age });
    };
    if (!this.plumeReady) {
      this.plumeReady = true;
      for (let age = 28; age > 0; age -= 0.06 / rate) smoke(age);
    }
    if (v.under < 0.8 && Math.random() < rate) {
      smoke(0);
      const a = r(0, 6.28);
      const d = r(0, 32);
      if (v.crater > 140) v.fx.particle({ x: c.x + Math.cos(a) * d, y: LAVA_LEVEL + 10, z: c.z + Math.sin(a) * d, vx: r(1.4, 3.0), vy: r(6, 11), vz: r(0.6, 1.8), life: r(4, 7), s0: 28, s1: 58, color: new THREE.Color(0.95, 0.22, 0.04), add: 1, alpha: 0.22, cell: CELL_SMOKE, drag: 0.05 });
    }
  }
}
