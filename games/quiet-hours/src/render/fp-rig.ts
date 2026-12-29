import * as THREE from "three";
import type { CharcoalSharedUniforms } from "./shaders.ts";
import { disposeObjectTree, makeLantern3D, makeSketchPart } from "./sketch-kit.ts";

export interface FirstPersonRig {
  readonly root: THREE.Group;
  readonly lanternWorldPos: THREE.Vector3;
  triggerReach(): void;
  setPresence(target: number, snap?: boolean): void;
  update(
    dt: number,
    time: number,
    moveSpeed: number,
    yawVel: number,
    pitchVel: number,
    reducedMotion: boolean,
    aspect?: number,
    fovDeg?: number,
  ): void;
  dispose(): void;
}

/** Builds a sculpted stylized hand with rounded palm, thumb, and 4 gently curled fingers. */
function makeSculptedHand(shared: CharcoalSharedUniforms, side: -1 | 1, skinHex = "#edd9c5"): THREE.Group {
  const hand = new THREE.Group();
  const palm = makeSketchPart(shared, new THREE.CapsuleGeometry(0.032, 0.04, 6, 10), {
    color: skinHex,
    wash: 0.9,
    alwaysDrawn: true,
    edgeOpacity: 0.72,
  });
  palm.scale.set(1.06, 0.72, 1.0);
  palm.rotation.x = Math.PI * 0.5;
  hand.add(palm);

  const fingerLen = [0.044, 0.052, 0.048, 0.038];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.position.set(side * (0.024 - i * 0.016), 0.007, -0.03);
    f.rotation.set(0.75 + i * 0.05, 0, 0);
    const seg1 = makeSketchPart(shared, new THREE.CapsuleGeometry(0.0085, fingerLen[i]! * 0.55, 4, 8), {
      color: skinHex,
      wash: 0.9,
      alwaysDrawn: true,
      noEdge: true,
    });
    seg1.rotation.x = Math.PI * 0.5;
    seg1.position.z = -fingerLen[i]! * 0.3;
    const seg2 = makeSketchPart(shared, new THREE.CapsuleGeometry(0.0074, fingerLen[i]! * 0.45, 4, 8), {
      color: skinHex,
      wash: 0.9,
      alwaysDrawn: true,
      noEdge: true,
    });
    seg2.rotation.x = Math.PI * 0.85;
    seg2.position.set(0, -0.015, -fingerLen[i]! * 0.58);
    f.add(seg1, seg2);
    hand.add(f);
  }

  const thumb = makeSketchPart(shared, new THREE.CapsuleGeometry(0.01, 0.038, 4, 8), {
    color: skinHex,
    wash: 0.9,
    alwaysDrawn: true,
    noEdge: true,
  });
  thumb.position.set(-side * 0.034, 0.012, -0.011);
  thumb.rotation.set(0.95, 0, side * 0.55);
  hand.add(thumb);
  return hand;
}

/**
 * Builds a slim forearm & turned cuff pointing steeply down-and-back out of the bottom corner
 * of the camera frustum so NO sleeve end cap is ever visible on 16:9, 2:1, or 9:16 portrait.
 */
function makeCornerSleeve(shared: CharcoalSharedUniforms, side: -1 | 1): THREE.Group {
  const arm = new THREE.Group();
  // Turned wool cuff hugging the wrist
  const cuff = makeSketchPart(shared, new THREE.CylinderGeometry(0.038, 0.045, 0.068, 12), {
    color: "#2c333c",
    wash: 0.94,
    alwaysDrawn: true,
  });
  cuff.position.y = -0.04;
  arm.add(cuff);

  // Subtle antique brass cuff button
  const btn = makeSketchPart(shared, new THREE.CylinderGeometry(0.0075, 0.0075, 0.01, 8), {
    color: "#b88a48",
    wash: 0.95,
    alwaysDrawn: true,
    noEdge: true,
  });
  btn.position.set(side * 0.041, -0.045, 0.01);
  btn.rotation.z = Math.PI * 0.5;
  arm.add(btn);

  // Long slim tapered coat sleeve extending well below the bottom edge of the screen
  const sleeve = makeSketchPart(shared, new THREE.CylinderGeometry(0.044, 0.066, 1.05, 12), {
    color: "#3b434e",
    wash: 0.92,
    alwaysDrawn: true,
  });
  sleeve.position.y = -0.58;
  arm.add(sleeve);

  // Steep downward-and-outward corner angle (leaves the horizon & center completely unobstructed!)
  arm.rotation.set(0.62, 0, side * 0.38);
  arm.position.set(side * 0.008, -0.008, 0.03);
  return arm;
}

/**
 * Mara's first-person rig:
 *  - Left cuff/hand entering steeply from the bottom-left corner holding a 6-strut vintage
 *    caged brass lantern with animated teardrop flame
 *  - Right cuff/hand entering steeply from the bottom-right corner holding a turned cedar
 *    charcoal holder with brass ferrule ring & willow tip
 */
export function createFirstPersonRig(shared: CharcoalSharedUniforms): FirstPersonRig {
  const root = new THREE.Group();

  // --- Left hand + swinging caged brass lantern ---
  const leftPivot = new THREE.Group();
  const leftArm = makeCornerSleeve(shared, -1);
  const leftHand = makeSculptedHand(shared, -1);
  leftHand.position.set(0.0, 0.005, -0.008);
  leftHand.rotation.set(0.18, 0.22, -0.15);

  const lanternSwing = new THREE.Group();
  lanternSwing.position.set(0.0, -0.008, -0.032);
  const bail = makeSketchPart(shared, new THREE.TorusGeometry(0.052, 0.007, 5, 16, Math.PI), {
    color: "#6e5636",
    wash: 0.95,
    alwaysDrawn: true,
  });
  bail.position.y = -0.052;
  const lantern = makeLantern3D(shared, "#ffd37d", 0.84, true);
  lantern.position.y = -0.21;
  lanternSwing.add(bail, lantern);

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
  halo.scale.set(0.7, 0.7, 1);
  halo.position.set(0, -0.18, 0);
  halo.userData.skipEdgePass = true;
  lanternSwing.add(halo);

  leftPivot.add(leftArm, leftHand, lanternSwing);
  root.add(leftPivot);

  // --- Right hand + cedar charcoal holder ---
  const rightPivot = new THREE.Group();
  const rightArm = makeCornerSleeve(shared, 1);
  const rightHand = makeSculptedHand(shared, 1);
  rightHand.position.set(0, 0.008, -0.01);
  rightHand.rotation.set(-0.18, -0.24, 0.36);

  const holder = new THREE.Group();
  holder.rotation.set(Math.PI * 0.34, 0.16, -0.34);
  holder.position.set(-0.022, 0.026, -0.078);

  const shaft = makeSketchPart(shared, new THREE.CylinderGeometry(0.013, 0.01, 0.22, 10), {
    color: "#80583c",
    wash: 0.92,
    alwaysDrawn: true,
  });
  const ferrule = makeSketchPart(shared, new THREE.CylinderGeometry(0.0145, 0.0135, 0.038, 10), {
    color: "#c69850",
    wash: 0.94,
    alwaysDrawn: true,
  });
  ferrule.position.y = 0.125;
  const willowTip = makeSketchPart(shared, new THREE.CylinderGeometry(0.0038, 0.01, 0.07, 7), {
    color: "#1b1d22",
    wash: 0.96,
    alwaysDrawn: true,
  });
  willowTip.position.y = 0.176;
  holder.add(shaft, ferrule, willowTip);

  rightPivot.add(rightArm, rightHand, holder);
  root.add(rightPivot);

  const lanternWorldPos = new THREE.Vector3();
  const flameObj = lantern.getObjectByName("flameCore");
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
    update(dt, time, moveSpeed, yawVel, pitchVel, reducedMotion, aspect = 16 / 9, fovDeg = 62) {
      const motion = reducedMotion ? 0.2 : 1.0;
      presence += (targetPresence - presence) * Math.min(1, dt * (reducedMotion ? 16 : 6));
      const tuckY = (1 - presence) * -0.78;
      root.visible = presence > 0.03;

      bobPhase += dt * (2.1 + moveSpeed * 4.4);
      const bobY = Math.sin(bobPhase) * (0.009 + moveSpeed * 0.022) * motion;
      const bobX = Math.cos(bobPhase * 0.5) * (0.007 + moveSpeed * 0.014) * motion;

      // Aspect-aware bottom-corner anchoring so hands sit cleanly at 16:9, 2:1, AND 9:16 portrait
      const rigZ = 0.82;
      const halfH = rigZ * Math.tan(THREE.MathUtils.degToRad(fovDeg * 0.5));
      const halfW = halfH * aspect;
      const isPortrait = aspect < 0.85;
      const scaleL = isPortrait ? 0.7 : aspect > 1.85 ? 0.82 : 0.86;
      const scaleR = isPortrait ? 0.76 : aspect > 1.85 ? 0.88 : 0.92;

      const leftX = -Math.min(halfW * 0.74, 0.58);
      const leftY = -halfH * (isPortrait ? 0.42 : 0.24);
      const rightX = Math.min(halfW * 0.74, 0.56);
      const rightY = -halfH * (isPortrait ? 0.64 : 0.66);

      // Pendulum lantern sway reacting to turns & stride
      const targetSwingZ = THREE.MathUtils.clamp(yawVel * 0.26 + Math.sin(time * 1.4) * 0.048, -0.3, 0.3) * motion;
      const targetSwingX = THREE.MathUtils.clamp(-pitchVel * 0.18 + moveSpeed * 0.12, -0.22, 0.22) * motion;
      swingZ += (targetSwingZ - swingZ) * Math.min(1, dt * 6);
      swingX += (targetSwingX - swingX) * Math.min(1, dt * 6);
      lanternSwing.rotation.set(swingX, 0, swingZ);

      leftPivot.scale.setScalar(scaleL);
      leftPivot.position.set(leftX + bobX, leftY + bobY + tuckY, -rigZ);

      const flicker = 0.9 + Math.sin(time * 8.4) * 0.08 + Math.cos(time * 13.9) * 0.05;
      if (flameObj) {
        flameObj.scale.set(0.95 + Math.sin(time * 11) * 0.12, flicker, 0.95 + Math.cos(time * 9) * 0.12);
      }
      halo.scale.setScalar(0.68 * flicker);
      haloMat.opacity = 0.62 * flicker * presence;
      shared.uLanternPower.value = 0.78 + presence * 0.28 + Math.sin(time * 7.2) * 0.06;

      if (reachTimer > 0) {
        reachTimer = Math.max(0, reachTimer - dt * 2.9);
      }
      const reach = Math.sin(reachTimer * Math.PI);
      const sketchZig = reachTimer > 0 ? Math.sin(reachTimer * 26) * 0.022 : 0;
      rightPivot.scale.setScalar(scaleR);
      rightPivot.position.set(
        rightX - reach * 0.12 - bobX + sketchZig,
        rightY + reach * 0.09 + bobY * 0.8 + tuckY,
        -rigZ + 0.06 - reach * 0.12,
      );
      rightPivot.rotation.set(-reach * 0.2, reach * 0.18, reach * 0.1);

      if (root.visible) {
        lantern.getWorldPosition(lanternWorldPos);
      } else {
        lanternWorldPos.set(-1.1, 1.35, 1.0);
      }
      shared.uLanternPos.value.copy(lanternWorldPos);
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}
