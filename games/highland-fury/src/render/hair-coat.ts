import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { createHairCardNormalTexture, createHairCardTexture } from "./textures.ts";

export interface HighlandHairCoatHandle {
  readonly group: THREE.Group;
  readonly bangsLeft: THREE.Group;
  readonly bangsRight: THREE.Group;
  readonly uniforms: {
    readonly uTime: { value: number };
    readonly uLagX: { value: number };
    readonly uLagZ: { value: number };
    readonly uWindAmp: { value: number };
    readonly uFluff: { value: number };
  };
  dispose(): void;
}

interface CardSpec {
  x: number;
  y: number;
  z: number;
  width: number;
  length: number;
  rotX: number;
  rotY: number;
  rotZ: number;
  curl: number;
  phase: number;
}

/**
 * Appends a softly cupped, multi-segment hanging Highland hair card into raw merged arrays.
 * Vertex UV.y runs 1.0 (root) -> 0.0 (feathered tip), while attribute `aTipWeight` runs 0.0 -> 1.0
 * so the GPU vertex shader sways tips organically in the coastal wind while keeping roots pinned!
 */
function appendHairCard(
  spec: CardSpec,
  pos: number[],
  norm: number[],
  uv: number[],
  tipW: number[],
  phaseAttr: number[],
  indices: number[],
): void {
  const segsY = 4;
  const segsX = 2;
  const baseIdx = pos.length / 3;

  const euler = new THREE.Euler(spec.rotX, spec.rotY, spec.rotZ, "YXZ");
  const q = new THREE.Quaternion().setFromEuler(euler);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let iy = 0; iy <= segsY; iy++) {
    const t = iy / segsY; // 0 = root, 1 = tip
    // Gently flare out & curl backward like heavy shaggy Highland hair!
    const yLocal = -t * spec.length;
    const zCurve = Math.sin(t * Math.PI * 0.85) * spec.curl + t * t * spec.length * 0.14;
    const wScale = 1.0 + Math.sin(t * Math.PI) * 0.12 - t * 0.18;

    for (let ix = 0; ix <= segsX; ix++) {
      const u = ix / segsX; // 0..1 across width
      const xOff = (u - 0.5) * spec.width * wScale;
      // Soft cylindrical cup across width so hair catches directional & rim light from all angles
      const cupZ = (1 - Math.abs(u - 0.5) * 2) * spec.width * 0.22;

      v.set(xOff, yLocal, zCurve + cupZ).applyQuaternion(q);
      pos.push(spec.x + v.x, spec.y + v.y, spec.z + v.z);

      n.set((u - 0.5) * 0.72, 0.25 - t * 0.18, 0.82).normalize().applyQuaternion(q);
      norm.push(n.x, n.y, n.z);

      // Texture draws roots at canvas top (v=1 in Three.js flipped texture) -> tips at canvas bottom (v=0)
      uv.push(u, 1 - t);
      tipW.push(t);
      phaseAttr.push(spec.phase);
    }
  }

  const stride = segsX + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ix = 0; ix < segsX; ix++) {
      const a = baseIdx + iy * stride + ix;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
}

function buildMergedCardsGeometry(specs: readonly CardSpec[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const norm: number[] = [];
  const uv: number[] = [];
  const tipW: number[] = [];
  const phaseAttr: number[] = [];
  const indices: number[] = [];

  for (const s of specs) appendHairCard(s, pos, norm, uv, tipW, phaseAttr, indices);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute("aTipWeight", new THREE.Float32BufferAttribute(tipW, 1));
  geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(phaseAttr, 1));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds a lifelike layered shaggy Highland cow hair-card coat (outer plush shell + curved alpha-cutout locks!)
 * with GPU vertex-shader coastal wind sway, movement velocity lag, anisotropic-feel sheen,
 * backlit warm rim light, and brushable parting eye-bangs (dossan).
 *
 * Works seamlessly atop `highland-cow.glb` (+Z forward) for herd cows, calves, AND Rival Bull Barnacle!
 */
export function buildHighlandHairCoat(
  coatHex: number,
  accentHex: number,
  seed: number,
  owned: { dispose(): void }[],
  scale = 1.0,
): HighlandHairCoatHandle {
  const rng = new SeededRng(seed + 5303);
  const localOwned: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(item: T): T => {
    owned.push(item);
    localOwned.push(item);
    return item;
  };

  const hairTex = keep(createHairCardTexture(coatHex, accentHex, seed + 19));
  const bangsTex = keep(createHairCardTexture(accentHex, coatHex, seed + 53));
  const hairNorm = keep(createHairCardNormalTexture(seed + 71));

  const uniforms = {
    uTime: { value: 0 },
    uLagX: { value: 0 },
    uLagZ: { value: 0 },
    uWindAmp: { value: 1.0 },
    uFluff: { value: 0.0 },
  };

  const sheenColor = new THREE.Color(accentHex).lerp(new THREE.Color(0xffe9c2), 0.5);
  const makeHairMat = (map: THREE.CanvasTexture, keySuffix: string): THREE.MeshPhysicalMaterial => {
    const mat = keep(
      new THREE.MeshPhysicalMaterial({
        map,
        normalMap: hairNorm,
        normalScale: new THREE.Vector2(1.05, 1.05),
        alphaTest: 0.36,
        side: THREE.DoubleSide,
        roughness: 0.62,
        metalness: 0.0,
        sheen: 1.0,
        sheenRoughness: 0.44,
        sheenColor,
      }),
    );
    mat.customProgramCacheKey = () => `hf-hair-card-${keySuffix}-${sheenColor.getHexString()}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uLagX = uniforms.uLagX;
      shader.uniforms.uLagZ = uniforms.uLagZ;
      shader.uniforms.uWindAmp = uniforms.uWindAmp;
      shader.uniforms.uFluff = uniforms.uFluff;
      shader.uniforms.uRimColor = { value: sheenColor };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute float aTipWeight;
          attribute float aPhase;
          uniform float uTime;
          uniform float uLagX;
          uniform float uLagZ;
          uniform float uWindAmp;
          uniform float uFluff;
          varying float vHairTip;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vHairTip = aTipWeight;
          float tw = aTipWeight * aTipWeight;
          // Puff hair softly outward as the cow is brushed/groomed (natural shaggy volume, never winged!)
          transformed.x += sign(transformed.x + 0.001) * uFluff * 0.045 * aTipWeight;
          transformed.z += sign(transformed.z + 0.001) * uFluff * 0.025 * aTipWeight;
          // Silky 60 fps Scottish coastal wind sway + cow movement velocity lag!
          float gust = sin(uTime * 2.45 + aPhase) * 0.052 * uWindAmp;
          float flutter = cos(uTime * 5.2 + aPhase * 2.1) * 0.018 * uWindAmp;
          transformed.x += (gust + flutter + uLagX * 0.65) * tw;
          transformed.z += (gust * 0.45 + uLagZ * 0.65) * tw;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform vec3 uRimColor;
          varying float vHairTip;`,
        )
        .replace(
          "#include <opaque_fragment>",
          `
          vec3 hN = normalize(normal);
          vec3 hV = normalize(vViewPosition);
          float hRim = pow(1.0 - clamp(abs(dot(hN, hV)), 0.0, 1.0), 2.0);
          // Warm backlit subsurface glow through feathery Highland hair tips!
          float tipGlow = 0.35 + 0.65 * vHairTip;
          // Subtle longitudinal anisotropic-feel highlight band
          float strandSpec = pow(clamp(1.0 - abs(hN.y - 0.28), 0.0, 1.0), 7.0) * 0.22;
          outgoingLight += uRimColor * (hRim * 0.72 * tipGlow + strandSpec);
          #include <opaque_fragment>
          `,
        );
    };
    return mat;
  };

  const bodyHairMat = makeHairMat(hairTex, "body");
  const bangsHairMat = makeHairMat(bangsTex, "bangs");

  // --- SOFT ROUNDED PLUSH WOOL TUFTS (hugging the barrel closely — ZERO stiff flat planks or spikes!) ---
  const bodySpecs: CardSpec[] = [];

  // 1. Cozy rounded scalloped wool tufts tucked snugly along the lower flanks & belly
  for (const side of [-1, 1]) {
    const zStops = [-0.34, -0.14, 0.06, 0.24];
    for (let i = 0; i < zStops.length; i++) {
      const z = zStops[i]! + rng.range(-0.02, 0.02);
      bodySpecs.push({
        x: side * rng.range(0.30, 0.35),
        y: rng.range(0.68, 0.78),
        z,
        width: rng.range(0.20, 0.25),
        length: rng.range(0.22, 0.27),
        rotX: rng.range(-0.05, 0.05),
        rotY: side * (Math.PI * 0.5 + rng.range(-0.1, 0.1)),
        rotZ: rng.range(-0.04, 0.04),
        curl: rng.range(0.02, 0.036),
        phase: rng.range(0, Math.PI * 2),
      });
    }
  }

  // 2. Soft fluffy chest ruff curls framing the lower neck
  for (let i = 0; i < 4; i++) {
    const t = i / 3 - 0.5;
    bodySpecs.push({
      x: t * 0.26,
      y: rng.range(0.66, 0.74),
      z: 0.42 + (1 - Math.abs(t * 2)) * 0.06,
      width: rng.range(0.18, 0.22),
      length: rng.range(0.19, 0.23),
      rotX: rng.range(0.04, 0.1),
      rotY: t * 0.52,
      rotZ: 0,
      curl: rng.range(0.02, 0.032),
      phase: rng.range(0, Math.PI * 2),
    });
  }

  // 3. Soft gentle spine wool wisps
  for (let i = 0; i < 5; i++) {
    const z = -0.28 + (i / 4) * 0.54;
    const xOff = (i % 2 === 0 ? -1 : 1) * rng.range(0.03, 0.09);
    bodySpecs.push({
      x: xOff,
      y: rng.range(0.95, 1.02),
      z,
      width: rng.range(0.18, 0.22),
      length: rng.range(0.16, 0.20),
      rotX: rng.range(0.24, 0.36),
      rotY: Math.PI + rng.range(-0.22, 0.22),
      rotZ: xOff * 0.3,
      curl: rng.range(0.015, 0.028),
      phase: rng.range(0, Math.PI * 2),
    });
  }

  const bodyGeo = keep(buildMergedCardsGeometry(bodySpecs));
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyHairMat);
  bodyMesh.castShadow = false;
  bodyMesh.receiveShadow = true;

  // --- DOSSAN (Soft rounded parting fluff puffs used only for procedural fallback; hidden on sculpted GLB!) ---
  const leftSpecs: CardSpec[] = [];
  const rightSpecs: CardSpec[] = [];
  for (let i = 0; i < 3; i++) {
    const off = i * 0.048;
    const specL: CardSpec = {
      x: -0.05 - off,
      y: 1.24 - off * 0.14,
      z: 0.70 - off * 0.22,
      width: rng.range(0.14, 0.17),
      length: rng.range(0.16, 0.20),
      rotX: -0.14,
      rotY: -0.12 - off * 0.8,
      rotZ: -0.08 - off * 0.18,
      curl: 0.03,
      phase: rng.range(0, Math.PI * 2),
    };
    const specR: CardSpec = {
      ...specL,
      x: 0.05 + off,
      rotY: 0.12 + off * 0.8,
      rotZ: 0.08 + off * 0.18,
      phase: rng.range(0, Math.PI * 2),
    };
    leftSpecs.push(specL);
    rightSpecs.push(specR);
  }

  const leftGeo = keep(buildMergedCardsGeometry(leftSpecs));
  const rightGeo = keep(buildMergedCardsGeometry(rightSpecs));
  const bangsLeft = new THREE.Group();
  const bangsRight = new THREE.Group();
  const leftMesh = new THREE.Mesh(leftGeo, bangsHairMat);
  const rightMesh = new THREE.Mesh(rightGeo, bangsHairMat);
  leftMesh.castShadow = true;
  rightMesh.castShadow = true;
  bangsLeft.add(leftMesh);
  bangsRight.add(rightMesh);

  const group = new THREE.Group();
  group.scale.setScalar(scale);
  group.add(bodyMesh, bangsLeft, bangsRight);

  return {
    group,
    bangsLeft,
    bangsRight,
    uniforms,
    dispose() {
      for (const item of localOwned) {
        try {
          item.dispose();
        } catch {
          // Ignore already-disposed GPU item.
        }
      }
      localOwned.length = 0;
    },
  };
}
