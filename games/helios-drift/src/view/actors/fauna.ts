import { SeededRng } from "@demos/core";
import * as THREE from "three";
import type { FaunaDef } from "../../content/biomes/types.ts";
import { frame } from "../../game/crew.ts";
import type { Place } from "../../game/place.ts";
import { buildFaunaSpecies, disposeFaunaSpecies, rigFauna, type FaunaRig, type FaunaSpecies } from "../../render/models/fauna.ts";
import type { Stage } from "../stage.ts";

interface Creature {
  def: FaunaDef;
  rig: FaunaRig;
  /** Local orbit/patrol anchor direction on unit sphere. */
  anchor: THREE.Vector3;
  east: THREE.Vector3;
  north: THREE.Vector3;
  /** Patrol ellipse radii (m), angular velocity, and phase. */
  rx: number;
  rz: number;
  omega: number;
  phase: number;
  alt: number;
  scale: number;
  stride: number;
  seeded: boolean;
}

const up = new THREE.Vector3();
const dir = new THREE.Vector3();
const pos = new THREE.Vector3();
const fwd = new THREE.Vector3();
const bankQ = new THREE.Quaternion();
const pitchQ = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/** Native planetary wildlife flocks & herds patrolling around the explorer on habitable/exotic worlds. */
export class Fauna {
  readonly group = new THREE.Group();
  private readonly place: Place;
  private readonly species: FaunaSpecies[] = [];
  private readonly list: Creature[] = [];
  private readonly rng: SeededRng;

  constructor(place: Place, stage: Stage, density: number) {
    this.place = place;
    this.rng = new SeededRng((place.planet?.seed ?? 17) ^ 0x51a7);
    const defs = place.biome?.fauna ?? [];
    for (const def of defs) {
      const sp = buildFaunaSpecies(def);
      this.species.push(sp);
      const count = Math.max(2, Math.round(def.count * Math.max(0.6, Math.min(1.25, density))));
      for (let i = 0; i < count; i++) {
        const rig = rigFauna(sp, stage.lib);
        const scale = this.rng.range(def.scale[0], def.scale[1]);
        rig.group.scale.setScalar(scale);
        rig.group.visible = false;
        this.group.add(rig.group);
        const flyer = def.altitude !== undefined;
        const rx = flyer ? this.rng.range(10, 26) : this.rng.range(4.5, 13.5);
        const rz = flyer ? this.rng.range(8, 22) : this.rng.range(3.5, 11.5);
        const avgR = Math.max(3, (rx + rz) * 0.5);
        this.list.push({
          def,
          rig,
          anchor: new THREE.Vector3(0, 1, 0),
          east: new THREE.Vector3(1, 0, 0),
          north: new THREE.Vector3(0, 0, 1),
          rx,
          rz,
          omega: (def.speed / avgR) * (i % 2 === 0 ? 1 : -1),
          phase: this.rng.range(0, Math.PI * 2),
          alt: flyer ? this.rng.range(def.altitude![0], def.altitude![1]) : 0,
          scale,
          stride: this.rng.range(0, 20),
          seeded: false,
        });
      }
    }
  }

  /** Anchors a creature smoothly into the local hemisphere around `focus` (on the planet surface). */
  private placeNear(c: Creature, focus: THREE.Vector3, index: number): void {
    const planet = this.place.planet!;
    up.copy(focus).normalize();
    const ref = Math.abs(up.y) > 0.9 ? X : THREE.Object3D.DEFAULT_UP;
    c.east.crossVectors(ref, up).normalize();
    c.north.crossVectors(up, c.east).normalize();

    // Spread creatures deterministically across a scenic 9-34m ring so several always graze & glide in mid-ground.
    const a = (index * 2.39996 + this.rng.range(-0.22, 0.22)) % (Math.PI * 2);
    const flyer = c.def.altitude !== undefined;
    const dist = index < 4 ? this.rng.range(9.5, 17.5) : this.rng.range(14, flyer ? 34 : 28);
    pos
      .copy(up)
      .multiplyScalar(planet.radius)
      .addScaledVector(c.east, Math.cos(a) * dist)
      .addScaledVector(c.north, Math.sin(a) * dist)
      .normalize();
    c.anchor.copy(pos);
    // Re-orthonormalize local tangent frame at the creature's own anchor point.
    c.east.crossVectors(ref, c.anchor).normalize();
    c.north.crossVectors(c.anchor, c.east).normalize();
    c.seeded = true;
  }

  update(dt: number, t: number, focus: THREE.Vector3): void {
    const planet = this.place.planet;
    if (!planet || this.list.length === 0) return;
    // Height above local terrain — volcanic/crystal/jungle pads sit well above base radius.
    const show = this.place.altitude(focus) < 240;
    this.group.visible = show;
    if (!show) return;

    const sea = this.place.biome?.sea?.level ?? -1e6;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i]!;
      const flyer = c.def.altitude !== undefined;
      if (!c.seeded) this.placeNear(c, focus, i);
      else {
        // Tangential surface distance — ignore camera height so climbing above wildlife
        // does not exceed 64 m every frame and reseed the patrol.
        up.copy(focus).normalize();
        dir.copy(c.rig.group.position).normalize();
        pos.copy(up).multiplyScalar(planet.radius);
        fwd.copy(dir).multiplyScalar(planet.radius);
        if (pos.distanceToSquared(fwd) > 64 * 64) this.placeNear(c, focus, i);
      }

      const ang = c.phase + t * c.omega;
      const ox = Math.cos(ang) * c.rx;
      const oz = Math.sin(ang) * c.rz;
      const vx = -Math.sin(ang) * c.rx * c.omega;
      const vz = Math.cos(ang) * c.rz * c.omega;

      // Project patrol position onto planetary surface + terrain height (+ glide altitude for flyers).
      dir
        .copy(c.anchor)
        .multiplyScalar(planet.radius)
        .addScaledVector(c.east, ox)
        .addScaledVector(c.north, oz)
        .normalize();
      const hGround = Math.max(planet.height(dir), sea + 0.5);
      const bob = flyer ? Math.sin(t * 1.4 + c.phase) * 0.85 : 0;
      const h = hGround + c.alt + bob;
      pos.copy(dir).multiplyScalar(planet.radius + h);

      // Avoid intersecting station pads or ocean surface for ground walkers.
      let onPad = false;
      for (const port of this.place.ports) {
        if (port.surface && pos.distanceToSquared(port.pos) < 30 * 30) {
          onPad = true;
          break;
        }
      }
      if (!flyer && (onPad || planet.height(dir) < sea + 0.8)) {
        c.rig.group.visible = false;
        continue;
      }

      c.rig.group.visible = true;
      c.rig.group.position.copy(pos);
      fwd.copy(c.east).multiplyScalar(vx).addScaledVector(c.north, vz);
      fwd.addScaledVector(dir, -fwd.dot(dir)).normalize();
      frame(fwd, dir, c.rig.group.quaternion);

      if (flyer && c.rig.wings) {
        // Bank gracefully into turns and ripple 2-segment cambered manta wings with organic glide heave.
        const bank = Math.sign(c.omega) * 0.36 + Math.sin(t * 1.1 + c.phase) * 0.06;
        const glidePitch = Math.cos(t * 1.4 + c.phase) * 0.12;
        c.rig.group.quaternion.multiply(bankQ.setFromAxisAngle(Z, bank)).multiply(pitchQ.setFromAxisAngle(X, glidePitch));
        const flap = t * 3.1 + c.phase;
        const w1 = Math.sin(flap) * 0.34;
        const w2 = Math.sin(flap - 0.95) * 0.42;
        c.rig.wings.inL.rotation.z = -w1;
        c.rig.wings.outL.rotation.z = -w2;
        c.rig.wings.inR.rotation.z = w1;
        c.rig.wings.outR.rotation.z = w2;
        c.rig.wings.tail.rotation.x = Math.sin(flap - 1.4) * 0.24;
        c.rig.wings.tail.rotation.y = Math.cos(flap * 0.65) * 0.2;
      } else {
        const spd = Math.hypot(vx, vz);
        c.stride += dt * spd * (c.def.kind === "strider" ? 2.4 : 4.2);
        const gaitAmp = Math.min(1, spd / Math.max(0.5, c.def.speed));
        // Subtle organic body heave & lateral weight-shift roll synchronized to footsteps.
        const stepBounce = Math.abs(Math.sin(c.stride)) * (c.def.kind === "strider" ? 0.048 : 0.022) * gaitAmp;
        c.rig.group.position.addScaledVector(dir, stepBounce * c.scale);
        const stepRoll = Math.sin(c.stride) * (c.def.kind === "strider" ? 0.036 : 0.024) * gaitAmp;
        c.rig.group.quaternion.multiply(bankQ.setFromAxisAngle(Z, stepRoll));
        if (c.rig.legs) {
          if (c.def.kind === "strider") {
            for (const l of c.rig.legs) {
              const s = Math.sin(c.stride + l.phase);
              const lift = Math.max(0, Math.cos(c.stride + l.phase));
              l.hip.rotation.x = s * 0.42 * gaitAmp;
              l.knee.rotation.x = -0.14 - lift * 0.52 * gaitAmp;
            }
          } else {
            // Insectoid/crustacean alternating tripod gait for crawlers & beetles.
            for (const l of c.rig.legs) {
              const s = Math.sin(c.stride + l.phase);
              const lift = Math.max(0, Math.cos(c.stride + l.phase));
              l.hip.rotation.y = l.baseYaw + s * 0.24 * gaitAmp;
              l.hip.rotation.z = l.side * (0.72 + lift * 0.26 * gaitAmp);
              l.knee.rotation.z = -l.side * (1.02 + lift * 0.2 * gaitAmp);
            }
          }
        }
        if (c.rig.head) {
          // Counter-stabilized inquisitive head drift + breathing nod.
          c.rig.head.rotation.y = Math.sin(t * 0.85 + c.phase) * 0.28 + Math.sin(t * 0.37 + c.phase * 2) * 0.1;
          c.rig.head.rotation.x = Math.sin(t * 1.4 + c.phase) * 0.08 - Math.sin(c.stride * 2) * 0.04 * gaitAmp;
        }
        if (c.rig.tail) {
          c.rig.tail.rotation.y = Math.sin(c.stride + c.phase) * 0.24 * gaitAmp + Math.sin(t * 1.2 + c.phase) * 0.08;
          c.rig.tail.rotation.x = Math.sin(c.stride * 2) * 0.06 * gaitAmp;
        }
      }
    }
  }

  dispose(): void {
    for (const c of this.list) c.rig.dispose();
    for (const s of this.species) disposeFaunaSpecies(s);
    this.species.length = 0;
    this.list.length = 0;
  }
}
