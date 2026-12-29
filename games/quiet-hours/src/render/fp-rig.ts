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

/** Builds a sculpted stylized hand with rounded palm, thumb, and 4 gently curled fingers. */
function makeSculptedHand(shared: CharcoalSharedUniforms, side: -1 | 1, skinHex = "#edd9c5"): THREE.Group {
  const hand = new THREE.Group();
  // Slightly flattened sculpted palm
  const palm = makeSketchPart(shared, new THREE.CapsuleGeometry(0.036, 0.044, 6, 10), {
    color: skinHex,
    wash: 0.9,
    alwaysDrawn: true,
    edgeOpacity: 0.72,
  });
  palm.scale.set(1.06, 0.72, 1.0);
  palm.rotation.x = Math.PI * 0.5;
  hand.add(palm);

  // 4 curled fingers wrapping cleanly forward around the lantern bail or charcoal holder
  const fingerLen = [0.048, 0.056, 0.052, 0.04];
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.position.set(side * (0.026 - i * 0.0175), 0.008, -0.034);
    f.rotation.set(0.75 + i * 0.05, 0, 0);
    const seg1 = makeSketchPart(shared, new THREE.CapsuleGeometry(0.0095, fingerLen[i]! * 0.55, 4, 8), {
      color: skinHex,
      wash: 0.9,
      alwaysDrawn: true,
      noEdge: true,
    });
    seg1.rotation.x = Math.PI * 0.5;
    seg1.position.z = -fingerLen[i]! * 0.3;
    const seg2 = makeSketchPart(shared, new THREE.CapsuleGeometry(0.0082, fingerLen[i]! * 0.45, 4, 8), {
      color: skinHex,
      wash: 0.9,
      alwaysDrawn: true,
      noEdge: true,
    });
    seg2.rotation.x = Math.PI * 0.85;
    seg2.position.set(0, -0.016, -fingerLen[i]! * 0.58);
    f.add(seg1, seg2);
    hand.add(f);
  }

  // Opposing thumb
  const thumb = makeSketchPart(shared, new THREE.CapsuleGeometry(0.011, 0.042, 4, 8), {
    color: skinHex,
    wash: 0.9,
    alwaysDrawn: true,
    noEdge: true,
  });
  thumb.position.set(-side * 0.038, 0.014, -0.012);
  thumb.rotation.set(0.95, 0, side * 0.55);
  hand.add(thumb);
  return hand;
}

/**
 * Mara's first-person rig:
 *  - Left forearm in wool coat sleeve, turned cuff, rust knit scarf edge, sculpted curled hand
 *    holding a detailed 6-strut vintage caged brass lantern with animated teardrop flame!
 *  - Right forearm holding a turned cedar charcoal holder with brass ferrule ring & willow tip!
 */
export function createFirstPersonRig(shared: CharcoalSharedUniforms): FirstPersonRig {
  const root = new THREE.Group();

  // --- Left arm: coat sleeve + turned cuff + knit scarf edge + sculpted hand + brass lantern ---
  const leftPivot = new THREE.Group();
  leftPivot.position.set(-0.49, -0.04, -0.82);
  leftPivot.scale.setScalar(0.88);

  // Tapered wool coat sleeve
  const leftSleeve = makeSketchPart(shared, new THREE.CylinderGeometry(0.056, 0.078, 0.46, 12), {
    color: "#3b434e",
    wash: 0.92,
    alwaysDrawn: true,
  });
  leftSleeve.rotation.set(Math.PI * 0.45, 0, -0.18);
  leftSleeve.position.set(-0.045, -0.04, 0.24);

  // Turned wool cuff + brass button
  const leftCuff = makeSketchPart(shared, new THREE.CylinderGeometry(0.06, 0.062, 0.06, 12), {
    color: "#2c333c",
    wash: 0.94,
    alwaysDrawn: true,
  });
  leftCuff.rotation.set(Math.PI * 0.45, 0, -0.18);
  leftCuff.position.set(-0.01, -0.012, 0.06);
  const leftBtn = makeSketchPart(shared, new THREE.CylinderGeometry(0.01, 0.01, 0.012, 8), {
    color: "#b88a48",
    wash: 0.95,
    alwaysDrawn: true,
    noEdge: true,
  });
  leftBtn.position.set(-0.058, 0.01, 0.06);
  leftBtn.rotation.z = Math.PI * 0.5;

  // Knit rust scarf fold peeking along forearm
  const scarfFold = makeSketchPart(shared, new THREE.CapsuleGeometry(0.032, 0.14, 5, 10), {
    color: "#b8684b",
    wash: 0.92,
    alwaysDrawn: true,
  });
  scarfFold.rotation.set(0.35, 0.2, 0.42);
  scarfFold.position.set(-0.14, -0.09, 0.18);

  const leftHand = makeSculptedHand(shared, -1);
  leftHand.position.set(0.004, 0.006, -0.01);

  // Swinging caged brass lantern hooked onto Mara's fingers via arched wire bail
  const lanternSwing = new THREE.Group();
  lanternSwing.position.set(0.0, -0.01, -0.03);
  const bail = makeSketchPart(shared, new THREE.TorusGeometry(0.056, 0.008, 5, 16, Math.PI), {
    color: "#6e5636",
    wash: 0.95,
    alwaysDrawn: true,
  });
  bail.position.y = -0.056;
  const lantern = makeLantern3D(shared, "#ffd37d", 0.9, true);
  lantern.position.y = -0.23;
  lanternSwing.add(bail, lantern);

  // Warm additive halo glow sprite centered on the flame
  const haloCanvas = document.createElement("canvas");
  haloCanvas.width = 96;
  haloCanvas.height = 96;
  const hctx = haloCanvas.getContext("2d");
  if (hctx) {
    const grad = hctx.createRadialGradient(48, 48, 2, 48, 48, 48);
    grad.addColorStop(0, "rgba(255, 236, 170, 0.9)");
    grad.addColorStop(0.38, "rgba(244, 188, 96, 0.42)");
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
  halo.scale.set(0.76, 0.76, 1);
  halo.position.set(0, -0.2, 0);
  halo.userData.skipEdgePass = true;
  lanternSwing.add(halo);

  leftPivot.add(leftSleeve, leftCuff, leftBtn, scarfFold, leftHand, lanternSwing);
  root.add(leftPivot);

  // --- Right arm: wool coat sleeve + sculpted hand + cedar charcoal holder with brass ferrule ---
  const rightPivot = new THREE.Group();
  rightPivot.position.set(0.45, -0.27, -0.74);
  rightPivot.scale.setScalar(0.95);

  const rightSleeve = makeSketchPart(shared, new THREE.CylinderGeometry(0.054, 0.075, 0.46, 12), {
    color: "#3b434e",
    wash: 0.92,
    alwaysDrawn: true,
  });
  rightSleeve.rotation.set(Math.PI * 0.45, 0, 0.2);
  rightSleeve.position.set(0.045, -0.04, 0.24);

  const rightCuff = makeSketchPart(shared, new THREE.CylinderGeometry(0.058, 0.06, 0.058, 12), {
    color: "#2c333c",
    wash: 0.94,
    alwaysDrawn: true,
  });
  rightCuff.rotation.set(Math.PI * 0.45, 0, 0.2);
  rightCuff.position.set(0.01, -0.012, 0.06);

  const rightHand = makeSculptedHand(shared, 1);
  rightHand.position.set(0, 0.008, -0.012);
  rightHand.rotation.set(-0.22, -0.24, 0.42);

  // Turned cedar charcoal holder + brass ferrule + velvet willow charcoal stick!
  const holder = new THREE.Group();
  holder.rotation.set(Math.PI * 0.34, 0.16, -0.34);
  holder.position.set(-0.025, 0.03, -0.085);

  const shaft = makeSketchPart(shared, new THREE.CylinderGeometry(0.014, 0.011, 0.24, 10), {
    color: "#80583c",
    wash: 0.92,
    alwaysDrawn: true,
  });
  const ferrule = makeSketchPart(shared, new THREE.CylinderGeometry(0.0155, 0.0145, 0.042, 10), {
    color: "#c69850",
    wash: 0.94,
    alwaysDrawn: true,
  });
  ferrule.position.y = 0.135;
  const willowTip = makeSketchPart(shared, new THREE.CylinderGeometry(0.004, 0.011, 0.075, 7), {
    color: "#1b1d22",
    wash: 0.96,
    alwaysDrawn: true,
  });
  willowTip.position.y = 0.19;
  holder.add(shaft, ferrule, willowTip);

  rightPivot.add(rightSleeve, rightCuff, rightHand, holder);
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
    update(dt, time, moveSpeed, yawVel, pitchVel, reducedMotion) {
      const motion = reducedMotion ? 0.2 : 1.0;
      presence += (targetPresence - presence) * Math.min(1, dt * (reducedMotion ? 16 : 6));
      const tuckY = (1 - presence) * -0.82;
      root.visible = presence > 0.03;

      bobPhase += dt * (2.1 + moveSpeed * 4.4);
      const bobY = Math.sin(bobPhase) * (0.01 + moveSpeed * 0.025) * motion;
      const bobX = Math.cos(bobPhase * 0.5) * (0.008 + moveSpeed * 0.016) * motion;

      // Pendulum lantern sway reacting to turns & stride
      const targetSwingZ = THREE.MathUtils.clamp(yawVel * 0.3 + Math.sin(time * 1.4) * 0.055, -0.35, 0.35) * motion;
      const targetSwingX = THREE.MathUtils.clamp(-pitchVel * 0.2 + moveSpeed * 0.14, -0.25, 0.25) * motion;
      swingZ += (targetSwingZ - swingZ) * Math.min(1, dt * 6);
      swingX += (targetSwingX - swingX) * Math.min(1, dt * 6);
      lanternSwing.rotation.set(swingX, 0, swingZ);

      leftPivot.position.set(-0.49 + bobX, -0.04 + bobY + tuckY, -0.82);

      // Flame core dancing & halo flicker
      const flicker = 0.9 + Math.sin(time * 8.4) * 0.08 + Math.cos(time * 13.9) * 0.05;
      if (flameObj) {
        flameObj.scale.set(0.95 + Math.sin(time * 11) * 0.12, flicker, 0.95 + Math.cos(time * 9) * 0.12);
      }
      halo.scale.setScalar(0.76 * flicker);
      haloMat.opacity = 0.62 * flicker * presence;
      shared.uLanternPower.value = 0.78 + presence * 0.28 + Math.sin(time * 7.2) * 0.06;

      // Right hand sketching flourish when interacting
      if (reachTimer > 0) {
        reachTimer = Math.max(0, reachTimer - dt * 2.9);
      }
      const reach = Math.sin(reachTimer * Math.PI);
      const sketchZig = reachTimer > 0 ? Math.sin(reachTimer * 26) * 0.025 : 0;
      rightPivot.position.set(
        0.45 - reach * 0.13 - bobX + sketchZig,
        -0.27 + reach * 0.1 + bobY * 0.8 + tuckY,
        -0.74 - reach * 0.12,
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
