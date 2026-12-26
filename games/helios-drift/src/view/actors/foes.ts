import { damp } from "@demos/core";
import * as THREE from "three";
import type { EnemyId } from "../../content/enemies.ts";
import type { Foe } from "../../game/enemies/foe.ts";
import type { Game } from "../../game/game.ts";
import { Flames } from "../../render/fx/flames.ts";
import { disposeEnemy, enemyModel, rigEnemy, type EnemyModel, type EnemyRig } from "../../render/models/enemies/index.ts";
import type { Stage } from "../stage.ts";

interface Body {
  rig: EnemyRig;
  flames: Flames | null;
  walk: number;
}

const flat = new THREE.Vector3();
const side = new THREE.Vector3();
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const inv = new THREE.Quaternion();

/** Everyone who shoots back. */
export class Foes {
  readonly group = new THREE.Group();
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly models = new Map<EnemyId, EnemyModel>();
  private readonly bodies = new Map<Foe, Body>();

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
  }

  private body(f: Foe): Body {
    let b = this.bodies.get(f);
    if (b) return b;
    let model = this.models.get(f.kind);
    if (!model) this.models.set(f.kind, (model = enemyModel(f.kind)));
    const rig = rigEnemy(model, this.stage.lib);
    const flames = model.nozzles.length ? new Flames(model.nozzles, 0xff7a4a) : null;
    if (flames) rig.group.add(flames.group);
    b = { rig, flames, walk: 0 };
    this.bodies.set(f, b);
    this.group.add(rig.group);
    return b;
  }

  update(dt: number): void {
    const { list } = this.game.sys.enemies;
    for (const [f, b] of this.bodies) {
      if (list.includes(f)) continue;
      this.group.remove(b.rig.group);
      b.flames?.dispose();
      this.bodies.delete(f);
    }
    for (const f of list) {
      const b = this.body(f);
      const { rig } = b;
      rig.group.position.copy(f.pos);
      if (!rig.head && rig.legs.length === 0) {
        rig.group.quaternion.copy(f.quat);
        b.flames?.set(Math.min(1, f.vel.length() / f.def.speed));
        continue;
      }
      // Feet stay flat on the ground. Only the head (if present) looks up and down.
      flat.copy(f.forward).addScaledVector(f.up, -f.forward.dot(f.up));
      if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0).addScaledVector(f.up, -f.up.x);
      flat.normalize().negate();
      side.crossVectors(f.up, flat).normalize();
      q.setFromRotationMatrix(m.makeBasis(side, f.up, flat));
      if (f.def.speed > 0) rig.group.quaternion.slerp(q, 1 - Math.exp(-dt * 7));
      else if (b.walk === 0) {
        rig.group.quaternion.copy(q);
        b.walk = 1;
      }
      if (rig.head) rig.head.quaternion.copy(inv.copy(rig.group.quaternion).invert()).multiply(f.quat);
      const going = damp(b.walk, Math.min(1, f.vel.length() / 2), 8, dt);
      if (f.def.speed > 0) b.walk = going;
      for (const l of rig.legs) {
        const s = Math.sin(f.stride * 2.6 + l.phase);
        const lift = Math.max(0, Math.cos(f.stride * 2.6 + l.phase));
        l.hip.rotation.x = -0.82 + s * 0.28 * going - lift * 0.22 * going;
        l.knee.rotation.x = 1.06 + lift * 0.34 * going;
      }
    }
  }

  dispose(): void {
    for (const b of this.bodies.values()) b.flames?.dispose();
    for (const model of this.models.values()) disposeEnemy(model);
  }
}
