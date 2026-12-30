import * as THREE from "three";
import type { FaunaDef } from "../../content/biomes/types.ts";
import type { Animal } from "../../game/systems/fauna.ts";
import type { Place } from "../../game/place.ts";
import { buildFaunaSpecies, disposeFaunaSpecies, rigFauna, type FaunaRig, type FaunaSpecies } from "../../render/models/fauna.ts";
import type { Stage } from "../stage.ts";

/** Metres beyond which the lite species build is shown. */
const LOD = 52;

interface Creature {
  def: FaunaDef;
  near: FaunaRig;
  far: FaunaRig;
  animal: Animal;
  scale: number;
  stride: number;
}

const dir = new THREE.Vector3();
const bankQ = new THREE.Quaternion();
const pitchQ = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/** Draws the planetary wildlife simulated by the game. */
export class Fauna {
  readonly group = new THREE.Group();
  private readonly place: Place;
  private readonly species: FaunaSpecies[] = [];
  private readonly list: Creature[] = [];

  private readonly lod: number;

  constructor(place: Place, stage: Stage, animals: readonly Animal[], lod = LOD) {
    this.place = place;
    this.lod = lod;
    const nearMap = new Map<FaunaDef, FaunaSpecies>();
    const farMap = new Map<FaunaDef, FaunaSpecies>();
    for (const animal of animals) {
      const def = animal.def;
      let near = nearMap.get(def);
      let far = farMap.get(def);
      if (!near) {
        near = buildFaunaSpecies(def, false);
        far = buildFaunaSpecies(def, true);
        nearMap.set(def, near);
        farMap.set(def, far!);
        this.species.push(near, far!);
      }
      const nearRig = rigFauna(near, stage.lib);
      const farRig = rigFauna(far!, stage.lib);
      for (const rig of [nearRig, farRig]) {
        rig.group.scale.setScalar(animal.scale);
        rig.group.visible = false;
        this.group.add(rig.group);
      }
      this.list.push({ def, near: nearRig, far: farRig, animal, scale: animal.scale, stride: animal.phase });
    }
  }

  update(dt: number, t: number, focus: THREE.Vector3, active: boolean): void {
    const planet = this.place.planet;
    if (!planet || this.list.length === 0) return;
    const show = active && this.place.altitude(focus) < 240;
    this.group.visible = show;
    if (!show) return;

    for (const c of this.list) {
      const a = c.animal;
      const flyer = c.def.altitude !== undefined;
      const far = a.pos.distanceToSquared(focus) > this.lod * this.lod;
      c.near.group.visible = a.visible && !far;
      c.far.group.visible = a.visible && far;
      if (!a.visible) continue;
      const rig = far ? c.far : c.near;
      dir.copy(a.pos).normalize();
      for (const r of [c.near, c.far]) {
        r.group.position.copy(a.pos);
        r.group.quaternion.copy(a.quat);
      }
      if (a.mood === "dead") {
        const fall = Math.min(1, a.deadFor / 0.5);
        for (const r of [c.near, c.far]) r.group.quaternion.multiply(bankQ.setFromAxisAngle(Z, fall * Math.PI * 0.45));
        continue;
      }

      if (flyer && rig.wings) {
        const bank = (a.mood === "patrol" ? Math.sign(a.omega) * 0.36 : 0) + Math.sin(t * 1.1 + a.phase) * 0.06;
        const glidePitch = Math.cos(t * 1.4 + a.phase) * 0.12;
        for (const r of [c.near, c.far]) {
          r.group.quaternion.multiply(bankQ.setFromAxisAngle(Z, bank)).multiply(pitchQ.setFromAxisAngle(X, glidePitch));
          if (!r.wings) continue;
          const flap = t * 3.1 + a.phase;
          const w1 = Math.sin(flap) * 0.34;
          const w2 = Math.sin(flap - 0.95) * 0.42;
          r.wings.inL.rotation.z = -w1;
          r.wings.outL.rotation.z = -w2;
          r.wings.inR.rotation.z = w1;
          r.wings.outR.rotation.z = w2;
          r.wings.tail.rotation.x = Math.sin(flap - 1.4) * 0.24;
          r.wings.tail.rotation.y = Math.cos(flap * 0.65) * 0.2;
        }
      } else {
        const spd = a.speed;
        c.stride += dt * spd * (c.def.kind === "strider" ? 2.4 : 4.2);
        const gaitAmp = Math.min(1, spd / Math.max(0.5, c.def.speed));
        const stepBounce = Math.abs(Math.sin(c.stride)) * (c.def.kind === "strider" ? 0.048 : 0.022) * gaitAmp;
        const stepRoll = Math.sin(c.stride) * (c.def.kind === "strider" ? 0.036 : 0.024) * gaitAmp;
        for (const r of [c.near, c.far]) {
          r.group.position.addScaledVector(dir, stepBounce * c.scale);
          r.group.quaternion.multiply(bankQ.setFromAxisAngle(Z, stepRoll));
          if (r.legs) {
            if (c.def.kind === "strider") {
              for (const l of r.legs) {
                const s = Math.sin(c.stride + l.phase);
                const lift = Math.max(0, Math.cos(c.stride + l.phase));
                l.hip.rotation.x = s * 0.42 * gaitAmp;
                l.knee.rotation.x = -0.14 - lift * 0.52 * gaitAmp;
              }
            } else {
              for (const l of r.legs) {
                const s = Math.sin(c.stride + l.phase);
                const lift = Math.max(0, Math.cos(c.stride + l.phase));
                l.hip.rotation.y = l.baseYaw + s * 0.24 * gaitAmp;
                l.hip.rotation.z = l.side * (0.72 + lift * 0.26 * gaitAmp);
                l.knee.rotation.z = -l.side * (1.02 + lift * 0.2 * gaitAmp);
              }
            }
          }
          if (r.head) {
            r.head.rotation.y = Math.sin(t * 0.85 + a.phase) * 0.28 + Math.sin(t * 0.37 + a.phase * 2) * 0.1;
            r.head.rotation.x = Math.sin(t * 1.4 + a.phase) * 0.08 - Math.sin(c.stride * 2) * 0.04 * gaitAmp;
          }
          if (r.tail) {
            r.tail.rotation.y = Math.sin(c.stride + a.phase) * 0.24 * gaitAmp + Math.sin(t * 1.2 + a.phase) * 0.08;
            r.tail.rotation.x = Math.sin(c.stride * 2) * 0.06 * gaitAmp;
          }
        }
      }
    }
  }

  dispose(): void {
    for (const c of this.list) {
      c.near.dispose();
      c.far.dispose();
    }
    for (const s of this.species) disposeFaunaSpecies(s);
    this.species.length = 0;
    this.list.length = 0;
  }
}
