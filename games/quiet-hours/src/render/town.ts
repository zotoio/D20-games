import * as THREE from "three";
import { type CharcoalSharedUniforms, createInkEdgeMaterial, createPaperSkyMaterial, createWaterMaterial } from "./shaders.ts";
import {
  disposeObjectTree,
  makeCoastalHouse3D,
  makeLantern3D,
  makeSketchPart,
  makeWashingLine3D,
  setDrawProgressRecursive,
} from "./sketch-kit.ts";

export interface SaltmereTown {
  readonly root: THREE.Group;
  readonly skyMat: THREE.ShaderMaterial;
  readonly waterMat: THREE.ShaderMaterial;
  update(time: number, chapterIndex: number, chapterComplete: boolean, warmth: number, vignette: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Builds the persistent Escheresque 3D coastal town of Saltmere surrounding every first-person chapter. */
export function createSaltmereTown(shared: CharcoalSharedUniforms): SaltmereTown {
  const root = new THREE.Group();

  // Procedural cotton-paper sky dome
  const skyMat = createPaperSkyMaterial(shared);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(95, 24, 16), skyMat);
  root.add(sky);

  // Foreground sketched stone harbour plaza / quay floor
  const plaza = makeSketchPart(shared, new THREE.CylinderGeometry(13.5, 14.5, 0.8, 32), {
    color: "#e6ddd0",
    wash: 0.62,
    hatchScale: 36,
    edgeOpacity: 0.65,
  });
  plaza.position.set(0, -0.4, -3.5);
  root.add(plaza);

  // Subtle concentric compass ink lines on the stone quay
  const ringPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ringPts.push(new THREE.Vector3(Math.cos(a) * 9.5, 0.02, -3.5 + Math.sin(a) * 9.5));
  }
  const ringGeo = new THREE.BufferGeometry().setFromPoints(ringPts);
  const ringOrd = new Float32Array(ringPts.length);
  for (let i = 0; i < ringPts.length; i++) ringOrd[i] = i / Math.max(1, ringPts.length - 1);
  ringGeo.setAttribute("aOrder", new THREE.BufferAttribute(ringOrd, 1));
  root.add(new THREE.Line(ringGeo, createInkEdgeMaterial(shared, { opacity: 0.28 })));

  // Animated charcoal coastal sea surrounding the quay
  const waterMat = createWaterMaterial(shared);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(160, 160, 40, 40), waterMat);
  water.rotation.x = -Math.PI * 0.5;
  water.position.y = -0.65;
  root.add(water);

  // Escheresque arched viaducts framing left & right horizons
  const buildViaduct = (x: number, z: number, rotY: number) => {
    const vg = new THREE.Group();
    vg.position.set(x, -0.5, z);
    vg.rotation.y = rotY;
    for (let i = -3; i <= 3; i++) {
      const pillar = makeSketchPart(shared, new THREE.BoxGeometry(0.9, 9.5, 1.3), {
        color: "#cfc6b8",
        wash: 0.52,
        edgeOpacity: 0.55,
      });
      pillar.position.set(i * 4.4, 4.4, 0);
      vg.add(pillar);
      if (i < 3) {
        const arch = makeSketchPart(shared, new THREE.TorusGeometry(2.15, 0.48, 6, 12, Math.PI), {
          color: "#d4cbbd",
          wash: 0.46,
          edgeOpacity: 0.5,
        });
        arch.position.set(i * 4.4 + 2.2, 6.2, 0);
        vg.add(arch);
      }
    }
    const deck = makeSketchPart(shared, new THREE.BoxGeometry(28.5, 0.85, 1.8), {
      color: "#dad2c4",
      wash: 0.55,
      edgeOpacity: 0.58,
    });
    deck.position.set(0, 8.7, 0);
    vg.add(deck);
    return vg;
  };
  root.add(buildViaduct(-18, -14, 0.48));
  root.add(buildViaduct(18, -14, -0.48));

  // Impossible sideways Escher staircases rising into the fog
  const buildFloatingStairs = (x: number, y: number, z: number, rz: number, ry: number) => {
    const sg = new THREE.Group();
    sg.position.set(x, y, z);
    sg.rotation.set(0, ry, rz);
    for (let i = 0; i < 8; i++) {
      const step = makeSketchPart(shared, new THREE.BoxGeometry(1.1, 0.24, 0.6), {
        color: "#ddd5c7",
        wash: 0.42,
        edgeOpacity: 0.46,
      });
      step.position.set(i * 0.45, i * 0.36, 0);
      sg.add(step);
    }
    return sg;
  };
  root.add(buildFloatingStairs(-13, 6.5, -18, 0.62, 0.4));
  root.add(buildFloatingStairs(12, 8.2, -19, -0.58, -0.35));
  root.add(buildFloatingStairs(-9, 10.5, -24, Math.PI * 0.5, 0.2));

  // Distant Saltmere coastal houses perched around the harbour rim
  const rimHouses: Array<[number, number, number, number, number, string]> = [
    [-12.5, -0.58, -9.5, 0.62, 1.15, "#5a636d"],
    [-14.2, -0.35, -5.0, 1.1, 0.95, "#6b544c"],
    [12.5, -0.58, -9.5, -0.62, 1.1, "#4e625c"],
    [14.2, -0.35, -5.2, -1.05, 1.0, "#5c5966"],
    [-10.5, -0.58, -16.5, 0.35, 1.35, "#4c5660"],
    [10.8, -0.58, -16.2, -0.32, 1.3, "#6e5c4c"],
  ];
  for (const [hx, hy, hz, ry, s, rc] of rimHouses) {
    const h = makeCoastalHouse3D(shared, 2.2 * s, 3.0 * s, 1.9 * s, rc, "#e7dfd1");
    h.position.set(hx, hy, hz);
    h.rotation.y = ry;
    root.add(h);
  }

  // Overhead swaying washing line spanning the left/right edges
  const washingLine = makeWashingLine3D(shared, -11.5, 11.5, 6.4, -10.5, 7);
  root.add(washingLine);

  // Distant stone headland lighthouse beyond the plaza
  const farTower = new THREE.Group();
  farTower.position.set(16, -0.5, -34);
  const cone = makeSketchPart(shared, new THREE.CylinderGeometry(0.65, 1.3, 8.2, 10), {
    color: "#3f4650",
    wash: 0.58,
    edgeOpacity: 0.48,
  });
  cone.position.y = 4.1;
  const farLamp = makeLantern3D(shared, "#ffd884", 1.8);
  farLamp.position.y = 8.4;
  farTower.add(cone, farLamp);
  root.add(farTower);

  // Self-drawing stepping-stone pathway extending forward ahead of the chapter goal as progress grows
  const pathGroup = new THREE.Group();
  const pathStones: THREE.Group[] = [];
  for (let i = 0; i < 10; i++) {
    const stone = makeSketchPart(shared, new THREE.CylinderGeometry(0.55 + (i % 2) * 0.08, 0.62, 0.14, 7), {
      color: i % 2 === 0 ? "#ebe2d2" : "#dfd4c2",
      wash: 0.72,
    });
    stone.position.set(Math.sin(i * 0.7) * 0.55, 0.04, -10.2 - i * 1.15);
    pathStones.push(stone);
    pathGroup.add(stone);
  }
  const archGroup = new THREE.Group();
  archGroup.position.set(0, 0, -14.2);
  const archRing = makeSketchPart(shared, new THREE.TorusGeometry(2.1, 0.24, 6, 18, Math.PI), {
    color: "#e2d6c0",
    wash: 0.68,
  });
  archRing.position.y = 1.9;
  const archL = makeSketchPart(shared, new THREE.BoxGeometry(0.45, 2.0, 0.5), { color: "#dcd0bc", wash: 0.7 });
  archL.position.set(-2.1, 1.0, 0);
  const archR = makeSketchPart(shared, new THREE.BoxGeometry(0.45, 2.0, 0.5), { color: "#dcd0bc", wash: 0.7 });
  archR.position.set(2.1, 1.0, 0);
  const archLamp = makeLantern3D(shared, "#ffcf70", 1.1);
  archLamp.position.set(0, 4.15, 0);
  archGroup.add(archRing, archL, archR, archLamp);
  pathGroup.add(archGroup);
  root.add(pathGroup);

  let extProgress = 0;

  return {
    root,
    skyMat,
    waterMat,
    update(time, _chapterIndex, chapterComplete, warmth, vignette, reducedMotion) {
      skyMat.uniforms.uWarmth!.value = warmth;
      skyMat.uniforms.uVignette!.value = vignette;

      // Animate overhead washing line cloths swaying in the coastal breeze
      const swayAmp = reducedMotion ? 0.04 : 0.24;
      for (let i = 0; i < 7; i++) {
        const cloth = washingLine.getObjectByName(`cloth_${i}`);
        if (cloth) {
          cloth.rotation.x = Math.sin(time * 1.9 + i * 0.85) * swayAmp;
          cloth.rotation.z = Math.cos(time * 1.4 + i * 0.6) * swayAmp * 0.35;
        }
      }

      // Gently animate completion draw-on path extension ahead of the player
      const targetExt = chapterComplete ? 1 : 0.22;
      extProgress += (targetExt - extProgress) * 0.06;
      for (let i = 0; i < pathStones.length; i++) {
        const st = Math.max(0, Math.min(1, (extProgress * pathStones.length - i) * 0.9));
        setDrawProgressRecursive(pathStones[i]!, st);
      }
      setDrawProgressRecursive(archGroup, Math.max(0.18, extProgress));
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}
