import { clamp01, smoothstep } from "@demos/core";
import * as THREE from "three";
import { COMMODITIES } from "../content/commodities.ts";
import { SIGNAL } from "../content/palette.ts";
import { RULES } from "../content/rules.ts";
import type { Game } from "../game/game.ts";
import type { Ship } from "../game/ship.ts";
import { entries, faulty } from "../game/stats.ts";
import { Flames } from "../render/fx/flames.ts";
import { HoloGlobe } from "../render/fx/globe.ts";
import { inside, ROOMS } from "../render/materials.ts";
import { buildInterior, type InteriorModel } from "../render/models/interior.ts";
import { buildExterior } from "../render/models/ships/index.ts";
import type { Rig } from "./rig.ts";
import { Screens } from "./screens/index.ts";
import type { Stage } from "./stage.ts";

const local = new THREE.Vector3();
const c = new THREE.Color();
const nose = new THREE.Vector3();

/** The player's ship, inside and out, following the simulation. */
export class ShipView {
  private readonly game: Game;
  private readonly stage: Stage;
  private readonly group = new THREE.Group();
  readonly screens: Screens;
  private ship: Ship | null = null;
  private exterior: ReturnType<typeof buildExterior> | null = null;
  private interior: InteriorModel | null = null;
  private flames: Flames | null = null;
  private globe: HoloGlobe | null = null;
  private pinned = -1;
  private load = "";

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    this.screens = new Screens(game);
    stage.scene.add(this.group);
  }

  private build(ship: Ship): void {
    this.clear();
    this.ship = ship;
    const { lib } = this.stage;
    this.exterior = buildExterior(this.game.state.ship.id, lib);
    this.interior = buildInterior(ship.def, ship.hull, lib);
    this.flames = new Flames(ship.def.nozzles);
    this.group.add(this.exterior.group, this.interior.group, this.flames.group);
    for (const s of this.interior.screens) s.mesh.material = this.screens.material(s.kind);
    const table = ship.hull.spots.find((s) => s.def.use === "scan");
    if (table) {
      this.globe = new HoloGlobe(SIGNAL.instrument);
      this.globe.group.position.set(table.x, table.y + 1.62, table.z);
      this.globe.group.scale.setScalar(0.52);
      this.group.add(this.globe.group);
    }
    this.pinned = -1;
    this.load = "";
  }

  private clear(): void {
    this.group.clear();
    for (const d of [this.exterior, this.interior, this.flames, this.globe]) d?.dispose();
    this.exterior = this.interior = this.flames = this.globe = null;
  }

  update(dt: number, rig: Rig, map: THREE.Texture): void {
    const { game, stage } = this;
    const { ship, crew, sys, state } = game;
    if (ship !== this.ship) this.build(ship);
    this.group.position.copy(rig.ship.pos);
    this.group.quaternion.copy(rig.ship.quat);
    this.group.updateMatrixWorld();
    const { camera } = stage;
    local.copy(camera.position);
    this.group.worldToLocal(local);

    const { within } = rig;
    const near = local.length() < ship.def.radius * 2.4;
    const { interior, exterior, flames, globe } = this;
    interior!.group.visible = within || (near && (ship.ramp > 0.02 || rig.outsideView));
    // From inside, the rooms cast the shadows, so sunlight comes in where the windows are.
    exterior!.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = !within && o !== exterior!.canopy;
    });
    exterior!.setWithin(within);
    exterior!.setGear(smoothstep(0, 1, ship.gear));
    interior!.setRamp(ship.ramp);
    flames!.set(state.docked ? 0 : ship.burn);
    if (interior!.group.visible) this.light(interior!);

    const key = JSON.stringify(state.ship.cargo);
    if (key !== this.load) {
      this.load = key;
      this.stack(interior!);
    }
    if (within) this.screens.update(dt, crew.mode === "seat");
    if (globe) {
      globe.group.visible = interior!.group.visible;
      globe.group.rotation.y = state.played * 0.12;
      globe.set(game.place.planet ? map : null, sys.scanner.sweep);
      if (this.pinned !== sys.scanner.version) {
        this.pinned = sys.scanner.version;
        globe.pin(sys.scanner.known.filter((s) => s.kind === "deposit" || s.kind === "wreck").map((s) => ({ dir: s.dir, color: new THREE.Color(s.item ? COMMODITIES[s.item].color : SIGNAL.friendly), tall: 0.06 + s.richness * 0.24 })));
      }
    }
    this.headlamp(rig);
  }

  /** The six rooms nearest the eye get their lights. */
  private light(m: InteriorModel): void {
    const { state } = this.game;
    const gap = (r: InteriorModel["lights"][number]) => Math.hypot(Math.max(0, r.lo.x - local.x, local.x - r.hi.x), Math.max(0, r.lo.y - local.y, local.y - r.hi.y), Math.max(0, r.lo.z - local.z, local.z - r.hi.z));
    const near = [...m.lights].sort((a, b) => gap(a) - gap(b));
    const t = state.played;
    const failing = faulty(state, "reactor") || state.ship.faults.length > 2;
    const mains = failing ? 0.42 + 0.3 * clamp01(Math.sin(t * 9) + Math.sin(t * 23.7) * 0.8 + 0.4) : 1;
    // Lights go down for the night when the pilot does.
    const dim = mains * (1 - this.game.sys.transit.drowsy * 0.8);
    inside.uMains.value = dim;
    for (let i = 0; i < ROOMS; i++) {
      const r = near[i];
      if (!r) {
        inside.uRoomColor.value[i]!.setRGB(0, 0, 0);
        continue;
      }
      inside.uRoomA.value[i]!.set(r.a.x, r.a.y, r.a.z, r.power);
      inside.uRoomB.value[i]!.copy(r.b);
      inside.uRoomLo.value[i]!.copy(r.lo);
      inside.uRoomHi.value[i]!.copy(r.hi);
      inside.uRoomColor.value[i]!.copy(r.color).multiplyScalar(dim);
    }
    inside.uShipView.value.multiplyMatrices(this.stage.camera.matrixWorldInverse, this.group.matrixWorld);
    inside.uIntoShip.value.copy(this.group.matrixWorld).invert();
    inside.uSunIn.value = this.stage.sun.castShadow ? 1 : 0.18;
  }

  /** Shows a crate for every crate in the hold, in the colour of what it holds. */
  private stack(m: InteriorModel): void {
    let i = 0;
    const slots = m.crates.instanceMatrix.count;
    for (const [id, n] of entries(this.game.state.ship.cargo)) {
      for (let k = 0; k < Math.ceil(n / RULES.cargo.unitsPerCrate) && i < slots; k++) m.crates.setColorAt(i++, c.set(COMMODITIES[id].color).lerp(new THREE.Color(0.55, 0.53, 0.48), 0.45).multiplyScalar(1.5));
    }
    m.crates.count = i;
    if (m.crates.instanceColor) m.crates.instanceColor.needsUpdate = true;
  }

  private headlamp(rig: Rig): void {
    const { game, stage } = this;
    const { lamp } = stage;
    const { crew, ship } = game;
    if (!ship.lamp) return void (lamp.intensity = 0);
    const seated = crew.mode === "seat";
    lamp.intensity = seated ? 5200 : 260;
    lamp.distance = seated ? 700 : 110;
    lamp.angle = seated ? 0.4 : 0.55;
    if (seated) {
      lamp.position.copy(nose.set(0, -0.6, -ship.def.radius * 0.9)).applyMatrix4(this.group.matrixWorld);
      lamp.target.position.copy(nose.set(0, -8, -ship.def.radius * 0.9 - 60)).applyMatrix4(this.group.matrixWorld);
    } else if (rig.outsideView && (crew.mode === "foot" || crew.mode === "eva")) {
      // Seen from behind, the light still comes from the helmet, just ahead of it so the pilot is not lit from within.
      const { pos, quat } = rig.eye;
      lamp.position.copy(nose.set(0.14, 0.14, -0.24)).applyQuaternion(quat).add(pos);
      lamp.target.position.copy(nose.set(0, -0.6, -20)).applyQuaternion(quat).add(pos);
    } else {
      lamp.position.copy(nose.set(0.12, 0.12, 0)).applyMatrix4(stage.camera.matrixWorld);
      lamp.target.position.copy(nose.set(0, -0.6, -20)).applyMatrix4(stage.camera.matrixWorld);
    }
  }

  dispose(): void {
    this.clear();
    this.screens.dispose();
  }
}
