import type * as THREE from "three";
import type { EnemyKind } from "../../content/enemies.ts";
import type { VehicleKind } from "../../content/vehicles.ts";
import type { WeaponId } from "../../content/weapons.ts";
import { ENEMY_RIGS } from "./enemies/index.ts";
import { human, type Look } from "./human.ts";
import { canister, crate, pickup, pylon, relay, terminal } from "./props.ts";
import { VEHICLE_RIGS } from "./vehicles/index.ts";
import { weaponRig } from "./weapons/index.ts";
import { Workshop, type Rig } from "./workshop.ts";

export { poseLeg } from "./pose.ts";
export type { Rig } from "./workshop.ts";

/** Every machine, person, vehicle, weapon and prop, as cheap copies that share geometry. */
export class ModelFactory extends Workshop {
  enemy(kind: EnemyKind): Rig {
    return ENEMY_RIGS[kind](this);
  }

  vehicle(kind: VehicleKind): Rig {
    return VEHICLE_RIGS[kind](this);
  }

  weapon(id: WeaponId, quality: "mobile" | "low" | "medium" | "high" | "ultra" = "ultra"): Rig {
    return weaponRig(this, id, quality);
  }

  human(id: string, suit: number, armor: number, accent: THREE.Material, look?: Look): Rig {
    return human(this, id, suit, armor, accent, look);
  }

  relay(): Rig {
    return relay(this);
  }

  terminal(): Rig {
    return terminal(this);
  }

  crate(tier: number): Rig {
    return crate(this, tier);
  }

  canister(): THREE.Group {
    return canister(this);
  }

  pickup(kind: string): THREE.Group {
    return pickup(this, kind);
  }

  pylonGeometry(): { body: THREE.BufferGeometry; eye: THREE.BufferGeometry } {
    return pylon(this);
  }
}
