import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { GraphicsQuality } from "../world/narrative.ts";
import { type CharcoalSharedUniforms, createCharcoalMeshMaterial, createLightPoolUniforms } from "./shaders.ts";
import { disposeObjectTree, makeLantern3D, makeSketchPart } from "./sketch-kit.ts";

export interface FirstPersonRig {
  readonly root: THREE.Group;
  readonly vmScene: THREE.Scene;
  readonly vmCamera: THREE.PerspectiveCamera;
  readonly lanternWorldPos: THREE.Vector3;
  readonly usingGlb: () => boolean;
  triggerReach(): void;
  setPresence(target: number, snap?: boolean): void;
  setQuality(quality: GraphicsQuality): void;
  resize(width: number, height: number): void;
  update(
    dt: number,
    time: number,
    moveSpeed: number,
    yawVel: number,
    pitchVel: number,
    reducedMotion: boolean,
    aspect?: number,
    fovDeg?: number,
    worldCamera?: THREE.Camera,
  ): void;
  dispose(): void;
}

function resolveModelBaseUrl(): string {
  if (typeof window !== "undefined" && window.location?.pathname?.includes("/play")) {
    return "../assets/models/";
  }
  return "./assets/models/";
}

/** Maps a glTF material name from Blender into Quiet Hours' charcoal-on-cotton-paper shader palette. */
function makeCharcoalMatForName(vmShared: CharcoalSharedUniforms, rawName: string): THREE.Material {
  const n = (rawName || "").toLowerCase();
  if (n.includes("glass")) {
    return new THREE.MeshBasicMaterial({
      color: 0xffd888,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
  }
  if (n.includes("flameinner")) {
    return new THREE.MeshBasicMaterial({ color: 0xfff8dc });
  }
  if (n.includes("flame")) {
    return new THREE.MeshBasicMaterial({
      color: 0xffcb5c,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
  }
  if (n.includes("nail")) {
    return createCharcoalMeshMaterial(vmShared, { color: "#f6ebe0", wash: 0.92, hatchScale: 42, alwaysDrawn: true });
  }
  if (n.includes("skin")) {
    return createCharcoalMeshMaterial(vmShared, { color: "#ebd3bc", wash: 0.9, hatchScale: 30, alwaysDrawn: true });
  }
  if (n.includes("cuff") || n.includes("sleeve")) {
    return createCharcoalMeshMaterial(vmShared, {
      color: n.includes("cuff") ? "#2c343f" : "#3d4652",
      wash: 0.93,
      hatchScale: 24,
      alwaysDrawn: true,
    });
  }
  if (n.includes("brass") || n.includes("ferrule")) {
    return createCharcoalMeshMaterial(vmShared, {
      color: "#c69648",
      wash: 0.94,
      hatchScale: 34,
      emissive: "#5b3b12",
      emissiveStrength: 0.14,
      alwaysDrawn: true,
    });
  }
  if (n.includes("iron")) {
    return createCharcoalMeshMaterial(vmShared, { color: "#32373e", wash: 0.95, hatchScale: 28, alwaysDrawn: true });
  }
  if (n.includes("graphite") || n.includes("charcoal") || n.includes("tip")) {
    return createCharcoalMeshMaterial(vmShared, { color: "#1c1e24", wash: 0.97, hatchScale: 38, alwaysDrawn: true });
  }
  if (n.includes("cedar") || n.includes("wood")) {
    return createCharcoalMeshMaterial(vmShared, { color: "#8a5c3c", wash: 0.92, hatchScale: 32, alwaysDrawn: true });
  }
  return createCharcoalMeshMaterial(vmShared, { color: "#585f6a", wash: 0.9, hatchScale: 28, alwaysDrawn: true });
}

function applyCharcoalMaterials(
  obj: THREE.Object3D,
  vmShared: CharcoalSharedUniforms,
  isGlassOrFlame = false,
): void {
  obj.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.frustumCulled = false;
    const rawMats = Array.isArray(child.material) ? child.material : [child.material];
    child.userData.sourceMat = rawMats[0]?.name || child.name;
    const mapped = rawMats.map((m) => makeCharcoalMatForName(vmShared, m.name || child.name));
    child.material = Array.isArray(child.material) ? mapped : mapped[0]!;
    const lowerName = child.name.toLowerCase();
    if (isGlassOrFlame || lowerName.includes("glass") || lowerName.includes("flame")) {
      child.userData.skipEdgePass = true;
    }
  });
}

/** Palm, fingers, thumb and cuff sit at z <= 0.02; the sleeve/forearm shell starts at z = 0.036. */
const HAND_KEEP_Z = 0.02;
/** Left-hand grip on the lantern bail: yaw the sculpt so palm, wrap, thumb and wrist read from the play camera. */
const LANTERN_GRIP_POS: readonly [number, number, number] = [0.0, -0.004, 0.004];
const LANTERN_GRIP_ROT: readonly [number, number, number] = [0.08, 1.5, -0.1];
const LANTERN_GRIP_SCALE = 1.32;
/** Portrait uses the same wrap; a slightly smaller scale keeps the wrist fading off the lower-left edge. */
const LANTERN_GRIP_POS_PORTRAIT: readonly [number, number, number] = [0.0, -0.004, 0.004];
const LANTERN_GRIP_ROT_PORTRAIT: readonly [number, number, number] = [0.06, 1.48, -0.08];
const LANTERN_GRIP_SCALE_PORTRAIT = 1.22;
/** Slight three-quarter rest so the wrap reads and the wrist can fade off the lower-left edge. */
const LEFT_PIVOT_ROT: readonly [number, number, number] = [-0.1, -0.38, 0.14];
const LEFT_PIVOT_ROT_PORTRAIT: readonly [number, number, number] = [-0.08, -0.32, 0.12];

function isWristPrimitive(child: THREE.Mesh): boolean {
  const meshName = child.name.toLowerCase();
  const sourceMat = String(child.userData.sourceMat ?? "").toLowerCase();
  return (
    sourceMat.includes("cuff") ||
    meshName.includes("cuff") ||
    meshName.includes("wrist") ||
    meshName.endsWith("_palm_2") ||
    meshName.includes("palm001_2")
  );
}

function hideForearmSleeve(root: THREE.Object3D): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const meshName = child.name.toLowerCase();
    const sourceMat = String(child.userData.sourceMat ?? "").toLowerCase();
    if (sourceMat.includes("sleeve") || meshName.includes("sleeve")) {
      child.visible = false;
    }
  });
}

/** The sculpted hand sits at negative Z; the forearm shell runs toward +Z. Keep the hand and wrist. */
function trimForearm(root: THREE.Object3D, keepBelowZ: number): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    const geo = child.geometry;
    const pos = geo.getAttribute("position");
    const index = geo.getIndex();
    if (!pos || !index) return;
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i);
      const b = index.getX(i + 1);
      const c = index.getX(i + 2);
      if (pos.getZ(a) <= keepBelowZ && pos.getZ(b) <= keepBelowZ && pos.getZ(c) <= keepBelowZ) {
        kept.push(a, b, c);
      }
    }
    geo.setIndex(kept);
    geo.computeBoundingSphere();
  });
}

/** Recolor the leftover cuff as a short wrist so the grip does not read as a severed sleeve. */
function tintWristAsSkin(root: THREE.Object3D, vmShared: CharcoalSharedUniforms): void {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    if (!isWristPrimitive(child)) return;
    child.material = createCharcoalMeshMaterial(vmShared, {
      color: "#d7bba4",
      wash: 0.9,
      hatchScale: 30,
      alwaysDrawn: true,
    });
  });
}

/** Fallback wrist used only until the hero hand GLB loads. */
function makeWristHint(shared: CharcoalSharedUniforms): THREE.Group {
  const wrist = skinPart(shared, new THREE.CapsuleGeometry(0.014, 0.046, 4, 8));
  wrist.position.set(-0.03, -0.04, 0.028);
  wrist.rotation.set(1.08, 0.1, 0.52);
  wrist.scale.set(0.9, 1, 0.72);
  return wrist;
}

function skinPart(
  shared: CharcoalSharedUniforms,
  geo: THREE.BufferGeometry,
): THREE.Group {
  return makeSketchPart(shared, geo, {
    color: "#edd9c5",
    wash: 0.9,
    alwaysDrawn: true,
    edgeOpacity: 0.72,
  });
}

/** Procedural fallback grip used only until the hero Blender GLB finishes loading. */
function makeFallbackHand(shared: CharcoalSharedUniforms): THREE.Group {
  const hand = new THREE.Group();
  const palm = skinPart(shared, new THREE.SphereGeometry(0.034, 10, 8));
  palm.scale.set(1.18, 0.7, 0.92);
  palm.position.set(0, 0.004, 0.004);
  hand.add(palm);

  const wrist = skinPart(shared, new THREE.CapsuleGeometry(0.018, 0.05, 4, 8));
  wrist.position.set(-0.028, -0.042, 0.03);
  wrist.rotation.set(1.05, 0.12, 0.48);
  hand.add(wrist);

  for (let i = 0; i < 4; i++) {
    const finger = new THREE.Group();
    const proximal = skinPart(shared, new THREE.CapsuleGeometry(0.0075, 0.02, 3, 6));
    proximal.rotation.x = Math.PI * 0.5;
    const distal = skinPart(shared, new THREE.CapsuleGeometry(0.0065, 0.016, 3, 6));
    distal.position.set(0, -0.012, -0.02);
    distal.rotation.x = Math.PI * 0.72;
    finger.add(proximal, distal);
    finger.position.set(-0.022 + i * 0.015, 0.012, -0.018);
    finger.rotation.set(1.05, 0, (i - 1.5) * 0.06);
    hand.add(finger);
  }

  const thumb = new THREE.Group();
  const thumbBase = skinPart(shared, new THREE.CapsuleGeometry(0.009, 0.02, 3, 6));
  thumbBase.rotation.z = Math.PI * 0.42;
  const thumbTip = skinPart(shared, new THREE.CapsuleGeometry(0.0075, 0.014, 3, 6));
  thumbTip.position.set(0.016, 0.01, -0.012);
  thumbTip.rotation.set(0.4, 0.2, 0.8);
  thumb.add(thumbBase, thumbTip);
  thumb.position.set(0.03, 0.0, 0.0);
  thumb.rotation.set(0.2, -0.5, -0.4);
  hand.add(thumb);
  return hand;
}

/**
 * Mara's isolated first-person viewmodel rig:
 * - Separate `vmScene` & `vmCamera` (near 0.02, far 8) rendered into BOTH the color pass and
 *   the normal/depth Sobel edge pass with `clearDepth()`, preventing ALL wall/door clipping while
 *   giving Mara's sculpted fingers, cuffs, brass lantern cage, and charcoal pencil crisp charcoal
 *   contours and warm flickering candlelight in every chapter.
 */
export function createFirstPersonRig(shared: CharcoalSharedUniforms): FirstPersonRig {
  const vmScene = new THREE.Scene();
  const vmCamera = new THREE.PerspectiveCamera(42, 16 / 9, 0.02, 8);
  const root = new THREE.Group();
  vmScene.add(root);

  // Clone shared uniforms so the viewmodel keeps world atmosphere/boil while lighting from its own lantern coords
  const vmShared: CharcoalSharedUniforms = {
    uTime: shared.uTime,
    uPaperColor: shared.uPaperColor,
    uInkColor: shared.uInkColor,
    uWashColor: shared.uWashColor,
    uAccentColor: shared.uAccentColor,
    uFogColor: shared.uFogColor,
    uFogDensity: { value: 0.0 },
    uLanternPos: { value: new THREE.Vector3(-0.34, -0.18, -0.78) },
    uLanternColor: shared.uLanternColor,
    uLanternPower: shared.uLanternPower,
    uCameraPos: { value: new THREE.Vector3(0, 0, 0) },
    uWalkRevealFar: { value: 12.0 },
    uReducedMotion: shared.uReducedMotion,
    uHighContrast: shared.uHighContrast,
    ...createLightPoolUniforms(),
  };

  // --- Left hand + swinging vintage caged brass lantern ---
  const leftPivot = new THREE.Group();
  const leftHandMount = new THREE.Group();
  const leftFallback = makeFallbackHand(vmShared);
  leftHandMount.add(leftFallback);
  leftHandMount.add(makeWristHint(vmShared));

  const lanternSwing = new THREE.Group();
  lanternSwing.position.set(0.0, -0.012, -0.036);
  const lanternMount = new THREE.Group();
  const fallbackLantern = makeLantern3D(vmShared, "#ffd37d", 0.84, true);
  fallbackLantern.position.y = -0.21;
  lanternMount.add(fallbackLantern);
  lanternSwing.add(lanternMount);

  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 96;
  haloCanvas.height = 96;
  const hctx = haloCanvas.getContext("2d");
  if (hctx) {
    const grad = hctx.createRadialGradient(48, 48, 2, 48, 48, 48);
    grad.addColorStop(0, "rgba(255, 236, 170, 0.92)");
    grad.addColorStop(0.36, "rgba(244, 188, 96, 0.42)");
    grad.addColorStop(1, "rgba(242, 186, 98, 0)");
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 96, 96);
  }
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.65,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(0.56, 0.56, 1);
  halo.position.set(0, -0.25, 0);
  halo.userData.skipEdgePass = true;
  lanternSwing.add(halo);

  leftHandMount.position.set(0.0, 0.0, 0.0);
  lanternSwing.add(leftHandMount);
  leftPivot.add(lanternSwing);
  root.add(leftPivot);

  // --- Right hand + cedar charcoal pencil holder ---
  const rightPivot = new THREE.Group();
  const rightHandMount = new THREE.Group();
  const rightFallback = makeFallbackHand(vmShared);
  rightHandMount.add(rightFallback);

  const pencilMount = new THREE.Group();
  const fallbackPencil = makeSketchPart(vmShared, new THREE.CylinderGeometry(0.011, 0.008, 0.22, 8), {
    color: "#80583c",
    wash: 0.92,
    alwaysDrawn: true,
  });
  fallbackPencil.rotation.set(Math.PI * 0.34, 0.16, -0.34);
  fallbackPencil.position.set(-0.022, 0.026, -0.078);
  pencilMount.add(fallbackPencil);

  rightPivot.add(rightHandMount, pencilMount);
  root.add(rightPivot);

  const lanternWorldPos = new THREE.Vector3();
  const lanternLocalTmp = new THREE.Vector3();
  let flameObj: THREE.Object3D | null = fallbackLantern.getObjectByName("flameCore") ?? null;
  let leftHandGlb: THREE.Object3D | null = null;
  let glbLoaded = false;
  let currentQuality: GraphicsQuality = "ultra";
  let loadSeq = 0;
  let disposed = false;

  const clearMount = (mount: THREE.Group) => {
    while (mount.children.length > 0) {
      const c = mount.children[0]!;
      mount.remove(c);
      disposeObjectTree(c);
    }
  };

  const loadGlbs = async (useLod: boolean) => {
    const seq = ++loadSeq;
    const base = resolveModelBaseUrl();
    const loader = new GLTFLoader();
    const suf = useLod ? "-lod.glb" : ".glb";
    const loadOne = async (name: string) => {
      try {
        return (await loader.loadAsync(`${base}${name}${suf}`)).scene;
      } catch {
        return null;
      }
    };
    const [handsScene, lanternScene, pencilScene] = await Promise.all([
      loadOne("fp-mara-hands"),
      loadOne("fp-brass-lantern"),
      loadOne("fp-charcoal-pencil"),
    ]);
    if (disposed || seq !== loadSeq) {
      if (handsScene) disposeObjectTree(handsScene);
      if (lanternScene) disposeObjectTree(lanternScene);
      if (pencilScene) disposeObjectTree(pencilScene);
      return;
    }

    let ok = false;
    if (handsScene) {
      applyCharcoalMaterials(handsScene, vmShared);
      const l = handsScene.getObjectByName("Hand_Left");
      const r = handsScene.getObjectByName("Hand_Right");
      if (l) {
        clearMount(leftHandMount);
        trimForearm(l, HAND_KEEP_Z);
        hideForearmSleeve(l);
        tintWristAsSkin(l, vmShared);
        l.position.set(LANTERN_GRIP_POS[0], LANTERN_GRIP_POS[1], LANTERN_GRIP_POS[2]);
        l.rotation.set(LANTERN_GRIP_ROT[0], LANTERN_GRIP_ROT[1], LANTERN_GRIP_ROT[2]);
        l.scale.setScalar(LANTERN_GRIP_SCALE);
        leftHandGlb = l;
        leftHandMount.add(l);
        ok = true;
      }
      if (r) {
        clearMount(rightHandMount);
        trimForearm(r, HAND_KEEP_Z);
        hideForearmSleeve(r);
        r.position.set(0, 0, 0);
        r.rotation.set(-0.14, -0.22, 0.26);
        rightHandMount.add(r);
        ok = true;
      }
    }
    if (lanternScene) {
      applyCharcoalMaterials(lanternScene, vmShared);
      clearMount(lanternMount);
      lanternScene.position.set(0, 0, 0);
      lanternScene.scale.setScalar(0.92);
      lanternMount.add(lanternScene);
      flameObj = lanternScene.getObjectByName("flameCore") ?? null;
      ok = true;
    }
    if (pencilScene) {
      applyCharcoalMaterials(pencilScene, vmShared);
      clearMount(pencilMount);
      pencilScene.position.set(-0.02, 0.02, -0.058);
      pencilScene.rotation.set(0.08, 0.14, -0.18);
      pencilScene.scale.setScalar(1.0);
      pencilMount.add(pencilScene);
      ok = true;
    }
    glbLoaded = ok;
  };

  void loadGlbs(false);

  let reachTimer = 0;
  let bobPhase = 0;
  let swingZ = 0;
  let swingX = 0;
  let presence = 1;
  let targetPresence = 1;

  return {
    root,
    vmScene,
    vmCamera,
    lanternWorldPos,
    usingGlb: () => glbLoaded,
    triggerReach() {
      reachTimer = 1.0;
    },
    setPresence(target, snap = false) {
      targetPresence = THREE.MathUtils.clamp(target, 0, 1);
      if (snap) presence = targetPresence;
    },
    setQuality(quality) {
      if (quality === currentQuality) return;
      const prevLod = currentQuality === "standard";
      currentQuality = quality;
      const nextLod = quality === "standard";
      if (nextLod !== prevLod) {
        void loadGlbs(nextLod);
      }
    },
    resize(width, height) {
      const aspect = Math.max(1, width) / Math.max(1, height);
      vmCamera.aspect = aspect;
      vmCamera.fov = aspect < 0.85 ? 70 : aspect < 1.2 ? 64 : 58;
      vmCamera.updateProjectionMatrix();
    },
    update(dt, time, moveSpeed, yawVel, pitchVel, reducedMotion, aspect = 16 / 9, fovDeg = 60, worldCamera) {
      const motion = reducedMotion ? 0.2 : 1.0;
      presence += (targetPresence - presence) * Math.min(1, dt * (reducedMotion ? 16 : 6));
      const tuckY = (1 - presence) * -0.78;
      vmScene.visible = presence > 0.03;
      root.visible = vmScene.visible;

      bobPhase += dt * (2.0 + moveSpeed * 4.4);
      const bobY = Math.sin(bobPhase) * (0.008 + moveSpeed * 0.02) * motion;
      const bobX = Math.cos(bobPhase * 0.5) * (0.006 + moveSpeed * 0.013) * motion;

      // Aspect-aware bottom-corner anchoring so hands stay crisp and clear of touch controls
      const rigZ = 0.84;
      const effFov = vmCamera.fov || fovDeg;
      const halfH = rigZ * Math.tan(THREE.MathUtils.degToRad(effFov * 0.5));
      const halfW = halfH * aspect;
      const isPortrait = aspect < 0.85;
      if (leftHandGlb) {
        const gripPos = isPortrait ? LANTERN_GRIP_POS_PORTRAIT : LANTERN_GRIP_POS;
        const gripRot = isPortrait ? LANTERN_GRIP_ROT_PORTRAIT : LANTERN_GRIP_ROT;
        const gripScale = isPortrait ? LANTERN_GRIP_SCALE_PORTRAIT : LANTERN_GRIP_SCALE;
        leftHandGlb.position.set(gripPos[0], gripPos[1], gripPos[2]);
        leftHandGlb.rotation.set(gripRot[0], gripRot[1], gripRot[2]);
        leftHandGlb.scale.setScalar(gripScale);
      }
      const scaleL = isPortrait ? 0.92 : aspect > 1.85 ? 1.08 : 1.02;
      const scaleR = isPortrait ? 0.3 : aspect > 1.85 ? 0.34 : 0.32;

      const leftX = -Math.min(halfW * (isPortrait ? 0.74 : 0.82), isPortrait ? 0.48 : 0.66);
      const leftY = -halfH * (isPortrait ? 0.46 : 0.5);
      const restRotL = isPortrait ? LEFT_PIVOT_ROT_PORTRAIT : LEFT_PIVOT_ROT;
      leftPivot.rotation.set(restRotL[0], restRotL[1], restRotL[2]);
      const rightX = Math.min(halfW * (isPortrait ? 0.62 : 0.7), 0.48);
      const rightY = -halfH * (isPortrait ? 0.46 : 0.54);

      // Physical pendulum lantern sway reacting to turns, pitch, and walking stride
      const targetSwingZ = THREE.MathUtils.clamp(yawVel * 0.3 + Math.sin(time * 1.45) * 0.052, -0.32, 0.32) * motion;
      const targetSwingX = THREE.MathUtils.clamp(-pitchVel * 0.2 + moveSpeed * 0.14, -0.24, 0.24) * motion;
      swingZ += (targetSwingZ - swingZ) * Math.min(1, dt * 6.5);
      swingX += (targetSwingX - swingX) * Math.min(1, dt * 6.5);
      lanternSwing.rotation.set(swingX, 0, swingZ);

      leftPivot.scale.setScalar(scaleL);
      leftPivot.position.set(leftX + bobX, leftY + bobY + tuckY, -rigZ);

      const flicker = 0.9 + Math.sin(time * 8.4) * 0.08 + Math.cos(time * 13.9) * 0.05;
      if (flameObj) {
        flameObj.scale.set(0.95 + Math.sin(time * 11) * 0.12, flicker, 0.95 + Math.cos(time * 9) * 0.12);
      }
      halo.scale.setScalar(0.56 * flicker);
      haloMat.opacity = 0.62 * flicker * presence;
      shared.uLanternPower.value = 0.78 + presence * 0.28 + Math.sin(time * 7.2) * 0.06;

      if (reachTimer > 0) {
        reachTimer = Math.max(0, reachTimer - dt * 2.7);
      }
      const reach = Math.sin(reachTimer * Math.PI);
      const sketchZig = reachTimer > 0 ? Math.sin(reachTimer * 28) * 0.025 : 0;
      rightPivot.visible = reachTimer > 0.02;
      rightPivot.scale.setScalar(scaleR);
      rightPivot.position.set(
        rightX - reach * 0.13 - bobX + sketchZig,
        rightY + reach * 0.11 + bobY * 0.8 + tuckY,
        -rigZ + 0.05 - reach * 0.14,
      );
      rightPivot.rotation.set(-reach * 0.22, reach * 0.2, reach * 0.12 + Math.sin(time * 1.3) * 0.015 * motion);

      // Keep viewmodel charcoal shader lit directly by the swinging flame in view space
      lanternSwing.updateMatrixWorld(true);
      lanternLocalTmp.set(0.01, -0.18, 0.01);
      lanternSwing.localToWorld(lanternLocalTmp);
      vmShared.uLanternPos.value.copy(lanternLocalTmp);
      vmShared.uLanternPower.value = 0.92 + presence * 0.22 + Math.sin(time * 7.2) * 0.05;

      // Map lantern position into world space so the room walls catch warm flickering lantern light
      if (vmScene.visible && worldCamera) {
        lanternWorldPos.copy(lanternLocalTmp).applyQuaternion(worldCamera.quaternion).add(worldCamera.position);
      } else if (vmScene.visible) {
        lanternWorldPos.copy(lanternLocalTmp);
      } else {
        lanternWorldPos.set(-1.1, 1.35, 1.0);
      }
      shared.uLanternPos.value.copy(lanternWorldPos);
    },
    dispose() {
      disposed = true;
      loadSeq++;
      disposeObjectTree(root);
      haloTex.dispose();
      haloMat.dispose();
      vmScene.clear();
    },
  };
}
