import * as THREE from "three";
import type { CharcoalSharedUniforms } from "./shaders.ts";
import { disposeObjectTree, makeLantern3D, makeSketchPart } from "./sketch-kit.ts";

export interface FirstPersonRig {
  readonly root: THREE.Group;
  readonly lanternWorldPos: THREE.Vector3;
  triggerReach(): void;
  setPresence(target: number, snap?: boolean): void;
  update(dt: number, time: number, moveSpeed: number, yawVel: number, pitchVel: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Mara's first-person presence: left forearm holding a swinging brass lantern + right hand with charcoal stick. */
export function createFirstPersonRig(shared: CharcoalSharedUniforms): FirstPersonRig {
  const root = new THREE.Group();

  // Left arm + coat sleeve holding lantern (gracefully tucked in FP lower-left)
  const leftPivot = new THREE.Group();
  leftPivot.position.set(-0.44, -0.22, -0.74);
  leftPivot.scale.setScalar(0.8);
  const leftSleeve = makeSketchPart(shared, new THREE.CylinderGeometry(0.052, 0.072, 0.44, 8), {
    color: "#3f4650",
    wash: 0.9,
  });
  leftSleeve.rotation.set(Math.PI * 0.42, 0, -0.18);
  leftSleeve.position.set(-0.04, -0.04, 0.2);
  const leftHand = makeSketchPart(shared, new THREE.SphereGeometry(0.046, 8, 6), {
    color: "#eedfce",
    wash: 0.88,
  });
  leftHand.position.set(0.0, 0.0, 0.01);
  const scarfTail = makeSketchPart(shared, new THREE.BoxGeometry(0.06, 0.18, 0.02), {
    color: "#b86b4e",
    wash: 0.9,
  });
  scarfTail.position.set(-0.14, -0.1, 0.16);
  scarfTail.rotation.z = 0.25;

  const lanternSwing = new THREE.Group();
  lanternSwing.position.set(0.0, -0.02, 0.0);
  const handle = makeSketchPart(shared, new THREE.TorusGeometry(0.052, 0.01, 5, 10, Math.PI), {
    color: "#32353b",
    wash: 0.95,
  });
  handle.position.y = -0.03;
  const lantern = makeLantern3D(shared, "#ffd37d", 0.72);
  lantern.position.y = -0.21;
  lanternSwing.add(handle, lantern);

  // Subtle glowing warm halo sprite around lantern flame
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 64;
  haloCanvas.height = 64;
  const hctx = haloCanvas.getContext("2d");
  if (hctx) {
    const grad = hctx.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, "rgba(255, 232, 165, 0.85)");
    grad.addColorStop(0.45, "rgba(242, 186, 98, 0.35)");
    grad.addColorStop(1, "rgba(242, 186, 98, 0)");
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 64, 64);
  }
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.58,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.scale.set(0.62, 0.62, 1);
  halo.position.set(0, -0.17, 0);
  lanternSwing.add(halo);

  leftPivot.add(leftSleeve, leftHand, scarfTail, lanternSwing);
  root.add(leftPivot);

  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.42, -0.26, -0.68);
  rightPivot.scale.setScalar(0.84);
  const rightSleeve = makeSketchPart(shared, new THREE.CylinderGeometry(0.05, 0.068, 0.44, 8), {
    color: "#3f4650",
    wash: 0.9,
  });
  rightSleeve.rotation.set(Math.PI * 0.42, 0, 0.2);
  rightSleeve.position.set(0.04, -0.04, 0.2);
  const rightHand = makeSketchPart(shared, new THREE.SphereGeometry(0.046, 8, 6), {
    color: "#eedfce",
    wash: 0.88,
  });
  const pencil = makeSketchPart(shared, new THREE.CylinderGeometry(0.011, 0.011, 0.26, 6), {
    color: "#22252b",
    wash: 0.95,
  });
  pencil.rotation.set(Math.PI * 0.36, 0, -0.28);
  pencil.position.set(-0.02, 0.03, -0.07);
  rightPivot.add(rightSleeve, rightHand, pencil);
  root.add(rightPivot);

  const lanternWorldPos = new THREE.Vector3();
  let reachTimer = 0;
  let bobPhase = 0;
  let swingZ = 0;
  let swingX = 0;
  let presence = 1;
  let targetPresence = 1;

  return {
    root,
    lanternWorldPos,
    triggerReach() {
      reachTimer = 1.0;
    },
    setPresence(target, snap = false) {
      targetPresence = THREE.MathUtils.clamp(target, 0, 1);
      if (snap) presence = targetPresence;
    },
    update(dt, time, moveSpeed, yawVel, pitchVel, reducedMotion) {
      const motion = reducedMotion ? 0.2 : 1.0;
      presence += (targetPresence - presence) * Math.min(1, dt * (reducedMotion ? 16 : 6));
      // Smoothly lower hands beneath the frame during elevated/wide/title/ending vistas
      const tuckY = (1 - presence) * -0.82;
      root.visible = presence > 0.03;

      bobPhase += dt * (2.2 + moveSpeed * 4.5);
      const bobY = Math.sin(bobPhase) * (0.01 + moveSpeed * 0.025) * motion;
      const bobX = Math.cos(bobPhase * 0.5) * (0.008 + moveSpeed * 0.016) * motion;

      // Pendulum lantern sway reacting to movement & turning
      const targetSwingZ = THREE.MathUtils.clamp(yawVel * 0.28 + Math.sin(time * 1.4) * 0.05, -0.35, 0.35) * motion;
      const targetSwingX = THREE.MathUtils.clamp(-pitchVel * 0.2 + moveSpeed * 0.14, -0.25, 0.25) * motion;
      swingZ += (targetSwingZ - swingZ) * Math.min(1, dt * 6);
      swingX += (targetSwingX - swingX) * Math.min(1, dt * 6);
      lanternSwing.rotation.set(swingX, 0, swingZ);

      leftPivot.position.set(-0.44 + bobX, -0.22 + bobY + tuckY, -0.74);

      // Flame flicker
      const flicker = 0.9 + Math.sin(time * 8.3) * 0.07 + Math.cos(time * 13.7) * 0.04;
      halo.scale.setScalar(0.6 * flicker);
      haloMat.opacity = 0.54 * flicker * presence;
      shared.uLanternPower.value = 0.68 + presence * 0.24 + Math.sin(time * 7.2) * 0.06;

      // Charcoal-hand reach & sketch stroke animation
      if (reachTimer > 0) {
        reachTimer = Math.max(0, reachTimer - dt * 3.1);
      }
      const reach = Math.sin(reachTimer * Math.PI);
      const sketchZig = reachTimer > 0 ? Math.sin(reachTimer * 24) * 0.02 : 0;
      rightPivot.position.set(
        0.42 - reach * 0.12 - bobX + sketchZig,
        -0.26 + reach * 0.09 + bobY * 0.8 + tuckY,
        -0.68 - reach * 0.1,
      );
      rightPivot.rotation.set(-reach * 0.18, reach * 0.16, reach * 0.08);

      // Update world-space lantern position for all NPR shaders
      if (root.visible) {
        lantern.getWorldPosition(lanternWorldPos);
      } else {
        lanternWorldPos.set(-1.4, 1.4, 0.8);
      }
      shared.uLanternPos.value.copy(lanternWorldPos);
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}
