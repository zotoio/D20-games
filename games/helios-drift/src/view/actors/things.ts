import {
  TRIGGER_POSE,
  WRAP_POSE,
  attachHeldArms,
  disposeSkinnedArms,
  markGripSocket,
  poseHeldArms,
} from "@demos/fps-arms";
import { ChassisSpring, configureGlbDecoders, createContactShadowMaterial, createContactShadowMesh, loadGlb, publicAssetUrl, WeaponMotionSpring } from "@demos/render";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { COMMODITIES, type CommodityId } from "../../content/commodities.ts";
import { STATIONS } from "../../content/stations.ts";
import { frame } from "../../game/crew.ts";
import type { Game } from "../../game/game.ts";
import type { Hulk, Place } from "../../game/place.ts";
import type { Vein } from "../../game/systems/veins.ts";
import { oreShape, spireShape } from "../../render/models/minerals.ts";
import { cache, chunk, cutterRig, fpSleeve, hulk, pulseRig, roverBody, roverWheel, ROVER_WHEELS, wreckPanel, type ToolRig } from "../../render/models/props.ts";
import { buildStation, type StationRig } from "../../render/models/stations/index.ts";
import type { Stage } from "../stage.ts";

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const v = new THREE.Vector3();
const s = new THREE.Vector3();
const c = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);
const HULK = 46;

/** Stations, wrecks, ore, dropped cargo, caches, the rover, and the tool in the pilot's hand. */
export class Things {
  readonly group = new THREE.Group();
  private readonly game: Game;
  private readonly stage: Stage;
  private place: Place | null = null;
  private readonly stations: StationRig[] = [];
  private readonly shapes = new Map<string, THREE.BufferGeometry>();
  private veins: THREE.InstancedMesh[] = [];
  private veinsAt = -1;
  private readonly hulks = new Map<Hulk, THREE.Mesh>();
  private fallen: THREE.InstancedMesh | null = null;
  private readonly drops: THREE.InstancedMesh;
  private readonly caches: THREE.InstancedMesh;
  private readonly rover = new THREE.Group();
  private readonly roverBodyMesh: THREE.Mesh;
  private readonly roverShadowGeo: THREE.PlaneGeometry;
  private readonly roverShadowMat: THREE.ShaderMaterial;
  private readonly roverSpring = new ChassisSpring();
  private lastRoverSpeed = 0;
  private readonly wheels: THREE.Mesh[] = [];
  private roll = 0;
  private readonly tool = new THREE.Group();
  private readonly fpRoot = new THREE.Group();
  private readonly fpHandMount = new THREE.Group();
  private readonly fpCutterMount = new THREE.Group();
  private readonly fpPulseMount = new THREE.Group();
  private fpCutterSlide: THREE.Object3D | null = null;
  private fpPulseSlide: THREE.Object3D | null = null;
  private fpReady = false;
  private fpArmsReady = false;
  private readonly fpGripL = new THREE.Object3D();
  private readonly fpGripR = new THREE.Object3D();
  private disposed = false;
  private readonly fpMuzzleLocal = new THREE.Vector3();
  private readonly fpOwnedGeo = new Set<THREE.BufferGeometry>();
  private readonly fpOwnedMat = new Set<THREE.Material>();
  private readonly fpOwnedTex = new Set<THREE.Texture>();
  private readonly cutterWeapon: ToolRig;
  private readonly pulseWeapon: ToolRig;
  private readonly sleeve: { group: THREE.Group; dispose(): void };
  private readonly toolSpring = new WeaponMotionSpring();
  private recoil = 0;
  private heatPhase = 0;
  private lastTool: "cutter" | "pulse" = "cutter";
  private lastStride = 0;
  private wasFiring = false;
  private equip = 0;
  /** Where the held tool's muzzle is, for the beam to start from. */
  readonly muzzle = new THREE.Vector3();

  constructor(game: Game, stage: Stage) {
    this.game = game;
    this.stage = stage;
    const { lib } = stage;
    this.drops = this.many(this.shape("chunk", chunk), 60, lib.prop);
    this.caches = this.many(this.shape("cache", cache), 24, lib.prop);
    this.roverBodyMesh = this.solid(this.shape("rover", roverBody));
    this.rover.add(this.roverBodyMesh);
    this.roverShadowGeo = new THREE.PlaneGeometry(1, 1);
    this.roverShadowGeo.rotateX(-Math.PI / 2);
    this.roverShadowMat = createContactShadowMaterial(0.46);
    this.rover.add(createContactShadowMesh(this.roverShadowGeo, this.roverShadowMat, 1.45, 2.25, 0.04));
    for (const w of ROVER_WHEELS) {
      const mesh = this.solid(this.shape("wheel", roverWheel));
      mesh.position.set(...w);
      this.rover.add(mesh);
      this.wheels.push(mesh);
    }
    this.cutterWeapon = cutterRig(lib);
    this.pulseWeapon = pulseRig(lib);
    this.sleeve = fpSleeve(lib);
    this.pulseWeapon.group.visible = false;
    this.tool.add(this.cutterWeapon.group, this.pulseWeapon.group, this.sleeve.group);
    this.group.add(this.rover, this.tool, this.drops, this.caches);

    // Hero first-person viewmodel layer mounted in `stage.vmScene` (separate depth-cleared camera)
    this.fpRoot.visible = false;
    this.fpPulseMount.visible = false;
    this.fpRoot.add(this.fpHandMount, this.fpCutterMount, this.fpPulseMount);
    markGripSocket(this.fpGripL, "GripSocket_L", [0.16, 0.96, 0.22], [0.28, 0.54, -0.79]);
    markGripSocket(this.fpGripR, "GripSocket_R", [-0.98, 0.04, 0.18], [0.04, -0.26, -0.96]);
    this.fpRoot.add(this.fpGripL, this.fpGripR);
    this.fpGripL.position.set(-0.01, -0.03, -0.18);
    this.fpGripR.position.set(0.00, -0.118, 0.105);
    this.stage.vmScene.add(this.fpRoot);
    configureGlbDecoders({ dracoDecoderPath: publicAssetUrl("assets/draco/") });
    void this.loadFpViewModels();
  }

  private async loadFpViewModels(): Promise<void> {
    const base = typeof window !== "undefined" && window.location?.pathname?.includes("/play") ? "../assets/models/" : "./assets/models/";
    const search = typeof window !== "undefined" ? window.location?.search ?? "" : "";
    const useLod = search.includes("vm=lod") || (typeof window !== "undefined" && Math.min(window.innerWidth || 1280, window.innerHeight || 720) < 520 && (window.devicePixelRatio || 1) < 1.5);
    const suf = useLod ? "-lod.glb" : ".glb";
    const loader = new GLTFLoader();
    const loadOne = async (name: string): Promise<THREE.Group | null> => {
      try {
        return (await loader.loadAsync(`${base}${name}${suf}`)).scene;
      } catch {
        return null;
      }
    };
    const armsName = useLod ? "fp-arms-lod.glb" : "fp-arms.glb";
    const [armsGltf, cutterObj, pulseObj] = await Promise.all([
      loadGlb(`${base}${armsName}`).catch(() => null),
      loadOne("fp-cutter"),
      loadOne("fp-pulse"),
    ]);
    if (this.disposed) return;

    const prep = (obj: THREE.Group) => {
      obj.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        child.frustumCulled = false;
        child.castShadow = false;
        child.receiveShadow = false;
        if (child.geometry) this.fpOwnedGeo.add(child.geometry);
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          this.fpOwnedMat.add(m);
          const std = m as THREE.MeshStandardMaterial;
          if (std.map) {
            std.map.colorSpace = THREE.SRGBColorSpace;
            std.map.anisotropy = 4;
            this.fpOwnedTex.add(std.map);
          }
          if (std.normalMap) this.fpOwnedTex.add(std.normalMap);
          if (std.roughnessMap) this.fpOwnedTex.add(std.roughnessMap);
          if (std.aoMap) this.fpOwnedTex.add(std.aoMap);
          if (std.emissiveIntensity > 0) {
            std.emissiveIntensity = Math.min(1.6, std.emissiveIntensity * 0.55);
          }
        }
      });
    };

    if (armsGltf) {
      attachHeldArms(armsGltf, this.fpRoot, "eva", 1.0);
      this.fpArmsReady = true;
      this.fpHandMount.visible = false;
    }
    if (cutterObj) {
      prep(cutterObj);
      this.fpCutterSlide = cutterObj.getObjectByName("BarrelSlide") ?? null;
      this.fpCutterMount.add(cutterObj);
    }
    if (pulseObj) {
      prep(pulseObj);
      this.fpPulseSlide = pulseObj.getObjectByName("BarrelSlide") ?? null;
      this.fpPulseMount.add(pulseObj);
    }
    this.fpReady = Boolean(this.fpArmsReady && (cutterObj || pulseObj));
  }

  private shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
    let g = this.shapes.get(key);
    if (!g) this.shapes.set(key, (g = make()));
    return g;
  }

  private solid(g: THREE.BufferGeometry, mat: THREE.Material = this.stage.lib.prop): THREE.Mesh {
    const mesh = new THREE.Mesh(g, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  private many(g: THREE.BufferGeometry, n: number, mat: THREE.Material): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(g, mat, Math.max(1, n));
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    return mesh;
  }

  private enter(): void {
    const { place } = this.game;
    this.leave();
    this.place = place;
    this.veinsAt = -1;
    for (const p of place.ports) {
      const rig = buildStation(STATIONS[p.id].kind, p.surface, this.stage.lib);
      rig.group.position.copy(p.core);
      // The model's dock faces +z and its own forward is the way ships come in.
      frame(p.toward, p.up, rig.group.quaternion);
      this.stations.push(rig);
      this.group.add(rig.group);
    }
    if (place.fallen.length) {
      this.fallen = this.many(this.shape("hulk", () => hulk(HULK)), place.fallen.length, this.stage.lib.prop);
      place.fallen.forEach((f, i) => {
        frame(f.axis, f.up, q).multiply(turn.setFromAxisAngle(v.set(0.4, 0.1, 1).normalize(), 0.5 + i));
        const k = f.length / HULK;
        this.fallen!.setMatrixAt(i, m.compose(v.copy(f.pos).addScaledVector(f.up, 1.2), q, s.set(0.72, 0.72, k * 1.35)));
      });
      this.fallen.count = place.fallen.length;
      this.group.add(this.fallen);
    }
  }

  private leave(): void {
    for (const r of this.stations) {
      this.group.remove(r.group);
      r.dispose();
    }
    this.stations.length = 0;
    for (const mesh of this.hulks.values()) this.group.remove(mesh);
    this.hulks.clear();
    if (this.fallen) {
      this.group.remove(this.fallen);
      this.fallen.dispose();
      this.fallen = null;
    }
  }

  /** `hand` is set when the pilot is seen from outside. */
  update(dt: number, inside: boolean, hand: THREE.Vector3 | null): void {
    const { game } = this;
    if (game.place !== this.place) this.enter();
    for (const r of this.stations) {
      if (r.rim) r.rim.rotation.z += dt * 0.06;
      r.agents.update(game.state.played);
    }
    this.wrecks();
    if (this.veinsAt !== game.sys.veins.version) {
      this.veinsAt = game.sys.veins.version;
      this.seams();
    }
    this.loose();
    this.drive(dt);
    this.hold(dt, inside, hand);
  }

  private wrecks(): void {
    const { hulks } = this.game.place;
    for (const [h, mesh] of this.hulks) {
      if (hulks.includes(h)) continue;
      this.group.remove(mesh);
      this.hulks.delete(h);
    }
    for (const h of hulks) {
      if (this.hulks.has(h)) continue;
      const mesh = this.solid(this.shape("hulk", () => hulk(HULK)));
      mesh.position.copy(h.pos);
      mesh.quaternion.setFromUnitVectors(Y, h.up).multiply(turn.setFromAxisAngle(Y, h.yaw));
      mesh.scale.setScalar(h.length / HULK);
      this.hulks.set(h, mesh);
      this.group.add(mesh);
    }
  }

  private geometry(d: Vein): THREE.BufferGeometry | null {
    if (d.kind === "rock") return null;
    if (d.kind === "panel") return this.shape("panel", wreckPanel);
    const item: CommodityId = d.item;
    return d.kind === "ore" ? this.shape(`ore-${item}`, () => oreShape(item)) : this.shape(`spire-${item}`, () => spireShape(item));
  }

  private seams(): void {
    for (const mesh of this.veins) {
      this.group.remove(mesh);
      mesh.dispose();
    }
    this.veins = [];
    const by = new Map<THREE.BufferGeometry, Vein[]>();
    for (const d of this.game.sys.veins.list) {
      const g = d.left > 0 ? this.geometry(d) : null;
      if (!g) continue;
      const l = by.get(g);
      if (l) l.push(d);
      else by.set(g, [d]);
    }
    for (const [g, list] of by) {
      const mesh = this.many(g, list.length, this.stage.lib.stone);
      const base = list[0]!.pos;
      mesh.position.copy(base);
      list.forEach((d, i) => {
        q.setFromUnitVectors(Y, d.up).multiply(turn.setFromAxisAngle(Y, d.turn));
        const k = d.kind === "spire" ? d.size * 0.6 : d.size * (d.kind === "panel" ? 0.8 : 1);
        mesh.setMatrixAt(i, m.compose(v.copy(d.pos).sub(base), q, s.setScalar(k)));
      });
      mesh.count = list.length;
      this.group.add(mesh);
      this.veins.push(mesh);
    }
  }

  private loose(): void {
    const { sys, state, place } = this.game;
    let i = 0;
    for (const d of sys.mining.drops) {
      if (i >= this.drops.instanceMatrix.count) break;
      q.setFromAxisAngle(v.set(0.3, 0.9, 0.2).normalize(), d.age * 1.1 + i);
      this.drops.setMatrixAt(i, m.compose(d.pos, q, s.setScalar(place.planet ? 0.5 : 1.1)));
      this.drops.setColorAt(i++, c.set(COMMODITIES[d.item].color));
    }
    this.show(this.drops, i);
    i = 0;
    for (const d of state.caches) {
      if (d.body !== place.body || i >= this.caches.instanceMatrix.count) continue;
      v.set(d.pos.x, d.pos.y, d.pos.z);
      if (place.planet) q.setFromUnitVectors(Y, s.copy(v).normalize());
      else q.identity();
      this.caches.setMatrixAt(i++, m.compose(v, q, s.setScalar(1)));
    }
    this.show(this.caches, i);
  }

  private show(mesh: THREE.InstancedMesh, n: number): void {
    mesh.count = n;
    mesh.visible = n > 0;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  private drive(dt: number): void {
    const { rover } = this.game.sys;
    this.rover.visible = rover.out;
    if (!rover.out) return;
    this.rover.position.copy(rover.pos);
    frame(rover.facing, rover.lean, this.rover.quaternion);
    const accel = dt > 1e-4 ? (rover.speed - this.lastRoverSpeed) / dt : 0;
    this.lastRoverSpeed = rover.speed;
    const pose = this.roverSpring.step({ dt, speed: rover.speed, steer: rover.steer, accel, grounded: true });
    this.roverBodyMesh.position.y = pose.heave;
    this.roverBodyMesh.rotation.set(pose.pitch, 0, pose.roll);
    this.roll -= (rover.speed * dt) / 0.5;
    this.wheels.forEach((w, i) => w.rotation.set(this.roll, i < 2 ? rover.steer * 0.42 : i > 3 ? -rover.steer * 0.3 : 0, 0, "YXZ"));
  }

  private hold(dt: number, inside: boolean, hand: THREE.Vector3 | null): void {
    const { crew, controls } = this.game;
    const showTool = !inside && (crew.mode === "foot" || crew.mode === "eva");
    if (!showTool) {
      this.tool.visible = false;
      this.fpRoot.visible = false;
      return;
    }
    if (crew.tool !== this.lastTool) {
      this.lastTool = crew.tool;
      this.equip = 1;
      this.toolSpring.impulse(0.015, -0.06, 0.03);
    }
    this.equip = Math.max(0, this.equip - dt * 4.5);
    const useFpLayer = hand === null && this.fpReady;
    const active = crew.tool === "pulse" ? this.pulseWeapon : this.cutterWeapon;
    this.tool.visible = !useFpLayer;
    this.fpRoot.visible = useFpLayer;
    this.cutterWeapon.group.visible = crew.tool === "cutter";
    this.pulseWeapon.group.visible = crew.tool === "pulse";
    this.fpCutterMount.visible = crew.tool === "cutter";
    this.fpPulseMount.visible = crew.tool === "pulse";
    if (crew.tool === "pulse") {
      this.fpGripL.position.set(-0.018, -0.062, -0.208);
      this.fpGripR.position.set(0.022, -0.108, 0.102);
    } else {
      this.fpGripL.position.set(-0.016, -0.058, -0.150);
      this.fpGripR.position.set(0.020, -0.108, 0.102);
    }
    // Show first-person pressurized gloved forearm ONLY in first-person; in 3rd-person the pilot rig's own hand holds the grip.
    this.sleeve.group.visible = hand === null && !this.fpArmsReady;

    // 6-DOF spring-damped recoil, inertia, and figure-8 breathing for lifelike first-person tool weight.
    const firing = controls.fire;
    if (firing && !this.wasFiring) {
      this.toolSpring.impulse(crew.tool === "pulse" ? 0.032 : 0.012, crew.tool === "pulse" ? 0.055 : 0.018, crew.tool === "pulse" ? 0.025 : 0.008);
    }
    this.wasFiring = firing;
    this.heatPhase += dt * (firing ? 24 : 2.2);
    const targetRecoil = firing ? (crew.tool === "pulse" ? 0.032 * (0.55 + 0.45 * Math.sin(this.heatPhase)) : 0.012 + 0.005 * Math.sin(this.heatPhase)) : 0;
    this.recoil += (targetRecoil - this.recoil) * Math.min(1, dt * 18);
    active.slide.position.z = this.recoil;
    if (this.fpCutterSlide) this.fpCutterSlide.position.z = crew.tool === "cutter" ? this.recoil : 0;
    if (this.fpPulseSlide) this.fpPulseSlide.position.z = crew.tool === "pulse" ? this.recoil : 0;

    const { camera, vmCamera } = this.stage;
    const look = controls.look();
    const walkDelta = Math.max(0, crew.stride - this.lastStride);
    this.lastStride = crew.stride;
    const walkSpeed = dt > 1e-4 ? walkDelta / dt : 0;
    const w = this.toolSpring.step({
      dt,
      lookX: look.x * 16,
      lookY: look.y * 16,
      aim: 0,
      speed: walkSpeed,
      grounded: crew.mode === "foot" && crew.grounded,
      vy: 0,
      sprinting: walkSpeed > 6.2,
    });
    const step = crew.mode === "foot" && crew.grounded ? Math.sin(crew.stride * 2.1) * 0.006 : 0;
    const equipDip = this.equip * this.equip * 0.08;
    const isPortrait = vmCamera.aspect < 0.85;
    const zPull = crew.tool === "pulse" ? (isPortrait ? -0.42 : -0.40) : (isPortrait ? -0.40 : -0.36);
    const baseX = isPortrait ? 0.16 : 0.22;
    const baseY = isPortrait ? -0.17 : -0.18;

    if (useFpLayer) {
      this.fpRoot.scale.setScalar(isPortrait ? 1.06 : crew.tool === "pulse" ? 1.10 : 1.14);
      this.fpRoot.position.set(
        baseX + w.posX,
        baseY + step - equipDip + w.posY,
        zPull + this.recoil * 0.65 + w.posZ,
      );
      this.fpRoot.quaternion.setFromAxisAngle(Y, 0.11 + w.rotY);
      this.fpRoot.quaternion.multiply(q.setFromAxisAngle(v.set(1, 0, 0), this.recoil * 1.05 - equipDip * 2.5 + w.rotX));
      this.fpRoot.quaternion.multiply(q.setFromAxisAngle(v.set(0, 0, 1), w.rotZ));
      this.fpRoot.updateMatrixWorld();
      if (this.fpArmsReady) {
        const armScale = isPortrait ? 0.86 : 0.84;
        this.fpRoot.getObjectByName("Armature_L")?.scale.setScalar(armScale);
        this.fpRoot.getObjectByName("Armature_R")?.scale.setScalar(armScale);
        poseHeldArms(this.fpRoot, WRAP_POSE, TRIGGER_POSE);
      }
      const muzzleZ = crew.tool === "pulse" ? 0.715 : 0.506;
      this.fpMuzzleLocal.set(0, 0.01, -muzzleZ).applyMatrix4(this.fpRoot.matrixWorld);
      // Map viewmodel-local muzzle into world space so beams & plasma bolts fire from the tool nozzle
      this.muzzle.copy(this.fpMuzzleLocal).applyQuaternion(camera.quaternion).add(camera.position);
      return;
    }

    v.set(
      0.23 + w.posX,
      -0.225 + step - equipDip + w.posY,
      zPull + this.recoil * 0.65 + w.posZ,
    ).applyQuaternion(camera.quaternion);
    this.tool.position.copy(hand ?? v.add(camera.position));
    this.tool.quaternion.copy(hand ? this.game.eye(v, turn).quat : camera.quaternion);
    if (!hand) {
      this.tool.quaternion.multiply(turn.setFromAxisAngle(Y, 0.055 + w.rotY));
      this.tool.quaternion.multiply(q.setFromAxisAngle(v.set(1, 0, 0), this.recoil * 1.05 - equipDip * 2.5 + w.rotX));
      this.tool.quaternion.multiply(q.setFromAxisAngle(v.set(0, 0, 1), w.rotZ));
    }
    this.tool.updateMatrixWorld();
    this.muzzle.set(0, 0.008, -active.muzzleZ).applyMatrix4(this.tool.matrixWorld);
  }

  dispose(): void {
    this.disposed = true;
    disposeSkinnedArms(this.fpRoot);
    this.stage.vmScene.remove(this.fpRoot);
    for (const g of this.fpOwnedGeo) g.dispose();
    for (const m of this.fpOwnedMat) m.dispose();
    for (const t of this.fpOwnedTex) t.dispose();
    this.fpOwnedGeo.clear();
    this.fpOwnedMat.clear();
    this.fpOwnedTex.clear();
    this.leave();
    this.cutterWeapon.dispose();
    this.pulseWeapon.dispose();
    this.sleeve.dispose();
    this.roverShadowGeo.dispose();
    this.roverShadowMat.dispose();
    for (const mesh of [...this.veins, this.drops, this.caches]) mesh.dispose();
    for (const g of this.shapes.values()) g.dispose();
  }
}
