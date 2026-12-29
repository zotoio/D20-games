import * as THREE from "three";
import type { EmotionalState } from "../content/index.ts";
import type { GraphicsQuality } from "../world/index.ts";
import {
  EMOTION_PARTICLE_PROFILES,
  type GuidanceFrameState,
  QUALITY_PARTICLE_BUDGETS,
} from "./guidance.ts";
import { type CharcoalSharedUniforms, createParticleMaterial } from "./shaders.ts";

interface BurstMote {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

export interface ParticleUpdateParams {
  readonly dt: number;
  readonly time: number;
  readonly startWorld: THREE.Vector3;
  readonly targetWorld: THREE.Vector3;
  readonly cameraDir: THREE.Vector3;
  readonly cameraPos: THREE.Vector3;
  readonly rainAmount: number;
  readonly reducedMotion: boolean;
  readonly emotion: EmotionalState;
  readonly quality: GraphicsQuality;
  readonly guidance: GuidanceFrameState;
  readonly isPlay: boolean;
  readonly helpHighlight: boolean;
}

export interface ParticleGuidanceSystem {
  readonly root: THREE.Group;
  spawnBurst(worldPos: THREE.Vector3, count?: number, warm?: boolean): void;
  update(params: ParticleUpdateParams): void;
  getActiveCounts(): { stream: number; orbiters: number; ambient: number; ribbonsVisible: boolean; highlightVisible: boolean };
  dispose(): void;
}

// Allocation ceiling matching the Ultra preset budget (lower presets slice via setDrawRange)
const MAX_STREAM_CAP = QUALITY_PARTICLE_BUDGETS.ultra.maxStreamMotes;
const MAX_ORBITER_CAP = QUALITY_PARTICLE_BUDGETS.ultra.maxOrbiters;
const TOTAL_STREAM_ALLOC = MAX_STREAM_CAP + MAX_ORBITER_CAP;
const MAX_AMBIENT_ALLOC = QUALITY_PARTICLE_BUDGETS.ultra.maxAmbientMotes;
const BURST_COUNT = 180;
const RIBBON_SEGS = 44;

function createRibbonMaterial(hexColor: string, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uOpacity: { value: opacity },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float across = sin(vUv.y * 3.14159265);
        float along = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float flow = 0.58 + 0.42 * sin(vUv.x * 22.0 - uTime * 3.6);
        float alpha = across * across * along * flow * uOpacity;
        if (alpha < 0.012) discard;
        vec3 col = mix(uColor, vec3(1.0, 0.96, 0.82), across * 0.35);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createRibbonMesh(material: THREE.ShaderMaterial): THREE.Mesh {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(RIBBON_SEGS * 2 * 3);
  const uvs = new Float32Array(RIBBON_SEGS * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i < RIBBON_SEGS; i++) {
    const u = i / (RIBBON_SEGS - 1);
    uvs[i * 4] = u;
    uvs[i * 4 + 1] = 0;
    uvs[i * 4 + 2] = u;
    uvs[i * 4 + 3] = 1;
    if (i < RIBBON_SEGS - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 9;
  mesh.userData.skipEdgePass = true;
  return mesh;
}

/** Creates a hand-sketched camera-facing dashed circle ring used to highlight the chapter's 3D target during help. */
function createHighlightRing(): { group: THREE.Group; outerMat: THREE.LineBasicMaterial; innerMat: THREE.LineBasicMaterial } {
  const group = new THREE.Group();
  const segs = 64;

  const makeCircle = (radius: number, wobble: number, seedOffset: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const r = radius + Math.sin(a * 7 + seedOffset) * wobble + Math.cos(a * 11 - seedOffset) * wobble * 0.5;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
    }
    return new THREE.BufferGeometry().setFromPoints(pts);
  };

  const outerGeo = makeCircle(0.86, 0.032, 0.4);
  const outerMat = new THREE.LineDashedMaterial({
    color: "#f2be52",
    dashSize: 0.16,
    gapSize: 0.1,
    transparent: true,
    opacity: 0.92,
    depthTest: false,
    depthWrite: false,
  });
  const outer = new THREE.Line(outerGeo, outerMat);
  outer.computeLineDistances();
  outer.renderOrder = 25;
  outer.userData.skipEdgePass = true;

  const innerGeo = makeCircle(0.72, 0.02, 1.9);
  const innerMat = new THREE.LineDashedMaterial({
    color: "#22262e",
    dashSize: 0.11,
    gapSize: 0.13,
    transparent: true,
    opacity: 0.72,
    depthTest: false,
    depthWrite: false,
  });
  const inner = new THREE.Line(innerGeo, innerMat);
  inner.computeLineDistances();
  inner.renderOrder = 24;
  inner.userData.skipEdgePass = true;

  group.add(inner, outer);
  group.visible = false;
  return { group, outerMat, innerMat };
}

/**
 * Event-driven lantern guidance system:
 *  - Off-play pages (title, ending) render zero stream motes and zero ribbons.
 *  - During active play, rests quietly with only a few tiny drifting embers near Mara's lantern.
 *  - Rises smoothly via GuidanceEnvelope on chapter intro, idle, look-away, interactions, emotion shifts,
 *    completion bloom, and while the help overlay is open.
 *  - Modulates colour, active mote count, speed, and turbulence subtly by live emotion.
 *  - Uses uGlobalAlpha + setDrawRange and skips updating hidden motes for locked 60 fps.
 */
export function createParticleGuidanceSystem(shared: CharcoalSharedUniforms): ParticleGuidanceSystem {
  const root = new THREE.Group();

  // 1. Guidance Stream Points (allocated once, sliced via setDrawRange)
  const streamGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(TOTAL_STREAM_ALLOC * 3);
  const sSize = new Float32Array(TOTAL_STREAM_ALLOC);
  const sAlpha = new Float32Array(TOTAL_STREAM_ALLOC);
  const sCol = new Float32Array(TOTAL_STREAM_ALLOC * 3);
  const sPhase = new Float32Array(TOTAL_STREAM_ALLOC);
  const sSpread = new Float32Array(TOTAL_STREAM_ALLOC * 3);
  for (let i = 0; i < TOTAL_STREAM_ALLOC; i++) {
    // Golden-ratio stride spreads motes evenly even when drawRange is sliced down
    sPhase[i] = (i * 0.6180339887) % 1;
    sSpread[i * 3] = Math.sin(i * 12.7) * 0.34;
    sSpread[i * 3 + 1] = Math.cos(i * 7.3) * 0.22;
    sSpread[i * 3 + 2] = Math.sin(i * 19.1) * 0.22;
  }
  streamGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  streamGeo.setAttribute("aSize", new THREE.BufferAttribute(sSize, 1));
  streamGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sAlpha, 1));
  streamGeo.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
  streamGeo.setDrawRange(0, 0);
  const streamMat = createParticleMaterial();
  streamMat.uniforms.uGlobalAlpha!.value = 0;
  const streamPoints = new THREE.Points(streamGeo, streamMat);
  streamPoints.frustumCulled = false;
  streamPoints.visible = false;
  streamPoints.renderOrder = 10;
  streamPoints.userData.skipEdgePass = true;
  root.add(streamPoints);

  // 2. Ambient Coastal Charcoal Dust & Storm Rain
  const ambGeo = new THREE.BufferGeometry();
  const aPos = new Float32Array(MAX_AMBIENT_ALLOC * 3);
  const aSize = new Float32Array(MAX_AMBIENT_ALLOC);
  const aAlpha = new Float32Array(MAX_AMBIENT_ALLOC);
  const aCol = new Float32Array(MAX_AMBIENT_ALLOC * 3);
  const aSeed = new Float32Array(MAX_AMBIENT_ALLOC * 3);
  for (let i = 0; i < MAX_AMBIENT_ALLOC; i++) {
    aSeed[i * 3] = (i * 0.6180339887) % 1;
    aSeed[i * 3 + 1] = (i * 0.3819660113) % 1;
    aSeed[i * 3 + 2] = (i * 0.7548776662) % 1;
    aPos[i * 3] = (aSeed[i * 3]! - 0.5) * 28;
    aPos[i * 3 + 1] = aSeed[i * 3 + 1]! * 10;
    aPos[i * 3 + 2] = -20 + aSeed[i * 3 + 2]! * 28;
  }
  ambGeo.setAttribute("position", new THREE.BufferAttribute(aPos, 3));
  ambGeo.setAttribute("aSize", new THREE.BufferAttribute(aSize, 1));
  ambGeo.setAttribute("aAlpha", new THREE.BufferAttribute(aAlpha, 1));
  ambGeo.setAttribute("aColor", new THREE.BufferAttribute(aCol, 3));
  const ambMat = createParticleMaterial();
  const ambPoints = new THREE.Points(ambGeo, ambMat);
  ambPoints.frustumCulled = false;
  ambPoints.userData.skipEdgePass = true;
  root.add(ambPoints);

  // 3. Transient Completion / Interaction Bloom Burst Pool
  const burstGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(BURST_COUNT * 3);
  const bSize = new Float32Array(BURST_COUNT);
  const bAlpha = new Float32Array(BURST_COUNT);
  const bCol = new Float32Array(BURST_COUNT * 3);
  const pool: BurstMote[] = [];
  for (let i = 0; i < BURST_COUNT; i++) {
    pool.push({ active: false, life: 0, maxLife: 1, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, size: 0.1, r: 0.95, g: 0.72, b: 0.3 });
  }
  burstGeo.setAttribute("position", new THREE.BufferAttribute(bPos, 3));
  burstGeo.setAttribute("aSize", new THREE.BufferAttribute(bSize, 1));
  burstGeo.setAttribute("aAlpha", new THREE.BufferAttribute(bAlpha, 1));
  burstGeo.setAttribute("aColor", new THREE.BufferAttribute(bCol, 3));
  const burstMat = createParticleMaterial();
  const burstPoints = new THREE.Points(burstGeo, burstMat);
  burstPoints.frustumCulled = false;
  burstPoints.renderOrder = 11;
  burstPoints.userData.skipEdgePass = true;
  root.add(burstPoints);

  // 4. Tapered luminous guidance ribbons (shown only when guidance envelope is elevated)
  const goldRibbonMat = createRibbonMaterial("#f2be52", 0.56);
  const inkRibbonMat = createRibbonMaterial("#2c323b", 0.24);
  const goldRibbon = createRibbonMesh(goldRibbonMat);
  const inkRibbon = createRibbonMesh(inkRibbonMat);
  root.add(goldRibbon, inkRibbon);

  // 5. Hand-drawn pulsing 3D target highlight ring (shown when help overlay is open)
  const highlight = createHighlightRing();
  root.add(highlight.group);

  let rngSeed = 19844182;
  const nextRand = () => {
    rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) >>> 0;
    return rngSeed / 4294967296;
  };
  let nextSlot = 0;
  let activeBurstCount = 0;
  let lastStreamCount = 0;
  let lastOrbiterCount = 0;
  let lastAmbientCount = 0;

  const worldUp = new THREE.Vector3(0, 1, 0);
  const tmpStart = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpC1 = new THREE.Vector3();
  const tmpC2 = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();
  const tmpColor = new THREE.Color();

  const evalCubic = (p0: THREE.Vector3, p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3, t: number, out: THREE.Vector3) => {
    const u = 1 - t;
    const uu = u * u;
    const tt = t * t;
    out.set(
      uu * u * p0.x + 3 * uu * t * p1.x + 3 * u * tt * p2.x + tt * t * p3.x,
      uu * u * p0.y + 3 * uu * t * p1.y + 3 * u * tt * p2.y + tt * t * p3.y,
      uu * u * p0.z + 3 * uu * t * p1.z + 3 * u * tt * p2.z + tt * t * p3.z,
    );
  };

  const updateRibbon = (mesh: THREE.Mesh, halfWBase: number, phaseOff: number, liftOff: number, time: number, motion: number, turbulence: number, targetWorld: THREE.Vector3) => {
    const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let s = 0; s < RIBBON_SEGS; s++) {
      const u = s / (RIBBON_SEGS - 1);
      evalCubic(tmpStart, tmpC1, tmpC2, targetWorld, u, tmpPt);
      const wave = Math.sin(u * 10.0 - time * 2.6 * motion + phaseOff) * 0.08 * turbulence * Math.sin(u * Math.PI);
      tmpPt.y += liftOff + wave;
      const hw = halfWBase * (0.34 + Math.sin(u * Math.PI) * 0.8) * (1.0 + u * 0.2);
      tmpSide.copy(worldUp).multiplyScalar(hw);
      attr.setXYZ(s * 2, tmpPt.x - tmpSide.x, tmpPt.y - tmpSide.y, tmpPt.z - tmpSide.z);
      attr.setXYZ(s * 2 + 1, tmpPt.x + tmpSide.x, tmpPt.y + tmpSide.y, tmpPt.z + tmpSide.z);
    }
    attr.needsUpdate = true;
  };

  return {
    root,
    spawnBurst(worldPos, count = 28, warm = true) {
      const cGold = new THREE.Color(warm ? "#f5be54" : "#4b5563");
      const cChar = shared.uInkColor.value;
      for (let i = 0; i < count; i++) {
        const m = pool[nextSlot]!;
        nextSlot = (nextSlot + 1) % BURST_COUNT;
        const theta = nextRand() * Math.PI * 2;
        const phi = (nextRand() - 0.3) * Math.PI;
        const spd = 1.2 + nextRand() * 3.2;
        if (!m.active) activeBurstCount++;
        m.active = true;
        m.life = 0;
        m.maxLife = 0.65 + nextRand() * 0.85;
        m.x = worldPos.x;
        m.y = worldPos.y;
        m.z = worldPos.z;
        m.vx = Math.cos(theta) * Math.cos(phi) * spd;
        m.vy = Math.sin(phi) * spd + 1.0;
        m.vz = Math.sin(theta) * Math.cos(phi) * spd;
        m.size = 0.075 + nextRand() * 0.12;
        const pick = i % 4 === 0 ? cChar : cGold;
        m.r = pick.r;
        m.g = pick.g;
        m.b = pick.b;
      }
      burstPoints.visible = true;
    },
    update(params) {
      const {
        dt,
        time,
        startWorld,
        targetWorld,
        cameraDir,
        cameraPos,
        rainAmount,
        reducedMotion,
        emotion,
        quality,
        guidance,
        isPlay,
        helpHighlight,
      } = params;

      const budget = QUALITY_PARTICLE_BUDGETS[quality];
      const emoProfile = EMOTION_PARTICLE_PROFILES[emotion];
      const motion = reducedMotion ? 0.35 : 1.0;
      const ink = shared.uInkColor.value;

      // --- 1. Guidance stream & ribbons (strictly event-driven, zero off-play!) ---
      const envRaw = isPlay ? guidance.rawIntensity : 0;
      const envVis = isPlay ? guidance.visualIntensity : 0;

      if (!isPlay || envRaw <= 0.001) {
        // Off-play pages (title, ending): hide completely and skip every CPU loop
        streamPoints.visible = false;
        goldRibbon.visible = false;
        inkRibbon.visible = false;
        streamMat.uniforms.uGlobalAlpha!.value = 0;
        lastStreamCount = 0;
        lastOrbiterCount = 0;
      } else if (!guidance.streamActive) {
        // Quiet resting state: a few sparse, gentle warm embers drifting near Mara's lantern ONLY
        const restCount = Math.min(budget.restLanternEmbers, TOTAL_STREAM_ALLOC);
        const flicker = 1 - emoProfile.flicker * 0.45 * (0.5 + 0.5 * Math.sin(time * 9.3));
        streamMat.uniforms.uGlobalAlpha!.value = THREE.MathUtils.clamp(0.46 * (reducedMotion ? 0.5 : 1.0) * flicker, 0.08, 0.55);
        for (let i = 0; i < restCount; i++) {
          const cycle = (sPhase[i]! + time * (0.14 + (i % 2) * 0.05) * emoProfile.speedScale * motion) % 1;
          const sway = Math.sin(time * 1.1 + i * 2.1) * 0.08 * emoProfile.turbulence;
          const driftZ = Math.cos(time * 0.9 + i * 1.7) * 0.06;
          sPos[i * 3] = startWorld.x + sway + (sSpread[i * 3]! * 0.3);
          sPos[i * 3 + 1] = startWorld.y + cycle * 0.42;
          sPos[i * 3 + 2] = startWorld.z + driftZ + (sSpread[i * 3 + 2]! * 0.25);
          sSize[i] = 0.045 + Math.sin(cycle * Math.PI) * 0.028;
          sAlpha[i] = Math.sin(cycle * Math.PI) * 0.7;
          sCol[i * 3] = emoProfile.emberRgb[0];
          sCol[i * 3 + 1] = emoProfile.emberRgb[1];
          sCol[i * 3 + 2] = emoProfile.emberRgb[2];
        }
        streamGeo.setDrawRange(0, restCount);
        streamGeo.attributes.position!.needsUpdate = true;
        streamGeo.attributes.aSize!.needsUpdate = true;
        streamGeo.attributes.aAlpha!.needsUpdate = true;
        streamGeo.attributes.aColor!.needsUpdate = true;
        streamPoints.visible = restCount > 0;
        goldRibbon.visible = false;
        inkRibbon.visible = false;
        lastStreamCount = restCount;
        lastOrbiterCount = 0;
      } else {
        // Active guidance envelope: sweeping lantern-to-target river scaled smoothly by envRaw & emotion
        const streamCount = Math.max(
          budget.restLanternEmbers,
          Math.min(budget.maxStreamMotes, Math.round(budget.maxStreamMotes * emoProfile.countScale * (0.28 + envRaw * 0.72))),
        );
        const orbiterCount = Math.min(
          budget.maxOrbiters,
          Math.round(budget.maxOrbiters * emoProfile.countScale * THREE.MathUtils.clamp((envRaw - 0.1) / 0.9, 0, 1)),
        );
        const totalDraw = Math.min(TOTAL_STREAM_ALLOC, streamCount + orbiterCount);

        tmpRight.crossVectors(cameraDir, worldUp).normalize();
        if (tmpRight.lengthSq() < 0.01) tmpRight.set(1, 0, 0);

        tmpStart.copy(startWorld).addScaledVector(cameraDir, 0.36).addScaledVector(tmpRight, 0.06);
        const dist = Math.max(2.0, tmpStart.distanceTo(targetWorld));
        const arcSide = THREE.MathUtils.clamp(dist * 0.2, 0.55, 1.65);
        const arcLift = THREE.MathUtils.clamp(dist * 0.15, 0.45, 1.35);

        tmpC1.lerpVectors(tmpStart, targetWorld, 0.32);
        tmpC1.addScaledVector(tmpRight, arcSide * 0.52);
        tmpC1.y += arcLift + Math.sin(time * 1.1) * 0.11 * emoProfile.turbulence * motion;

        tmpC2.lerpVectors(tmpStart, targetWorld, 0.72);
        tmpC2.addScaledVector(tmpRight, -arcSide * 0.32 + Math.cos(time * 0.9) * 0.12 * emoProfile.turbulence * motion);
        tmpC2.y += arcLift * 0.6;

        const speed = 0.34 * emoProfile.speedScale * motion;
        const flickerWave = 1 - emoProfile.flicker * (0.5 + 0.5 * Math.sin(time * 11.7) * Math.cos(time * 5.3));
        const globalAlpha = THREE.MathUtils.clamp(envVis * 0.94 * flickerWave, 0, 1);
        streamMat.uniforms.uGlobalAlpha!.value = globalAlpha;

        const inkModulo = Math.max(3, Math.round(1 / Math.max(0.08, emoProfile.inkRatio)));

        // Stream motes along cubic curve (skip all hidden slots beyond streamCount!)
        for (let i = 0; i < streamCount; i++) {
          const t = (sPhase[i]! + time * speed) % 1;
          evalCubic(tmpStart, tmpC1, tmpC2, targetWorld, t, tmpPt);
          const swirlAmp = Math.sin(t * Math.PI) * 0.24 * emoProfile.turbulence;
          const helix = t * 14.0 - time * 3.1 * emoProfile.speedScale * motion;
          sPos[i * 3] = tmpPt.x + tmpRight.x * Math.cos(helix + i * 0.25) * swirlAmp * 0.5 + sSpread[i * 3]! * swirlAmp * 0.42;
          sPos[i * 3 + 1] = tmpPt.y + Math.sin(helix * 0.9 + i * 0.19) * swirlAmp * 0.38 + sSpread[i * 3 + 1]! * swirlAmp * 0.4;
          sPos[i * 3 + 2] = tmpPt.z + tmpRight.z * Math.cos(helix + i * 0.25) * swirlAmp * 0.5 + sSpread[i * 3 + 2]! * swirlAmp * 0.4;
          const fadeIn = THREE.MathUtils.smoothstep(t, 0.0, 0.1);
          const fadeOut = 1.0 - THREE.MathUtils.smoothstep(t, 0.9, 1.0);
          sSize[i] = (0.06 + envRaw * 0.042) * (0.72 + Math.sin(t * Math.PI) * 0.45);
          sAlpha[i] = fadeIn * fadeOut * (0.72 + 0.24 * (1 - emoProfile.flicker * 0.5 * Math.sin(time * 9 + i)));
          if (i % inkModulo === 0) {
            sCol[i * 3] = ink.r;
            sCol[i * 3 + 1] = ink.g;
            sCol[i * 3 + 2] = ink.b;
          } else if (i % 3 === 0) {
            sCol[i * 3] = emoProfile.secondaryRgb[0];
            sCol[i * 3 + 1] = emoProfile.secondaryRgb[1];
            sCol[i * 3 + 2] = emoProfile.secondaryRgb[2];
          } else {
            sCol[i * 3] = emoProfile.emberRgb[0];
            sCol[i * 3 + 1] = emoProfile.emberRgb[1];
            sCol[i * 3 + 2] = emoProfile.emberRgb[2];
          }
        }

        // Orbiting motes gently encircling the objective (only while guidance is active!)
        for (let k = 0; k < orbiterCount; k++) {
          const i = streamCount + k;
          const layer = k % 2;
          const ang = k * 0.62 + time * (layer === 0 ? 1.35 : -0.95) * emoProfile.speedScale * motion;
          const rad = (layer === 0 ? 0.56 : 0.84) + Math.sin(time * 2.0 + k) * 0.08 * emoProfile.turbulence;
          sPos[i * 3] = targetWorld.x + Math.cos(ang) * rad;
          sPos[i * 3 + 1] = targetWorld.y + Math.sin(ang * 1.4 + layer) * 0.2;
          sPos[i * 3 + 2] = targetWorld.z + Math.sin(ang) * rad;
          sSize[i] = 0.068 + envRaw * 0.036;
          sAlpha[i] = 0.72;
          if (k % 5 === 0) {
            sCol[i * 3] = ink.r;
            sCol[i * 3 + 1] = ink.g;
            sCol[i * 3 + 2] = ink.b;
          } else {
            sCol[i * 3] = emoProfile.emberRgb[0];
            sCol[i * 3 + 1] = emoProfile.emberRgb[1];
            sCol[i * 3 + 2] = emoProfile.emberRgb[2];
          }
        }

        streamGeo.setDrawRange(0, totalDraw);
        streamGeo.attributes.position!.needsUpdate = true;
        streamGeo.attributes.aSize!.needsUpdate = true;
        streamGeo.attributes.aAlpha!.needsUpdate = true;
        streamGeo.attributes.aColor!.needsUpdate = true;
        streamPoints.visible = totalDraw > 0 && globalAlpha > 0.004;

        // Luminous ribbons fade smoothly with envelope
        const showRibbon = envVis > 0.08;
        goldRibbon.visible = showRibbon;
        inkRibbon.visible = showRibbon && budget.showInkRibbon;
        if (showRibbon) {
          tmpColor.setRGB(emoProfile.emberRgb[0], emoProfile.emberRgb[1], emoProfile.emberRgb[2]);
          goldRibbonMat.uniforms.uColor!.value.copy(tmpColor);
          goldRibbonMat.uniforms.uTime!.value = time * emoProfile.speedScale * motion;
          goldRibbonMat.uniforms.uOpacity!.value = envVis * 0.48 * flickerWave;
          updateRibbon(goldRibbon, 0.085, 0.0, 0.0, time, motion * emoProfile.speedScale, emoProfile.turbulence, targetWorld);

          if (inkRibbon.visible) {
            inkRibbonMat.uniforms.uTime!.value = time * emoProfile.speedScale * motion + 1.2;
            inkRibbonMat.uniforms.uOpacity!.value = envVis * 0.22;
            updateRibbon(inkRibbon, 0.052, 1.9, -0.07, time, motion * emoProfile.speedScale, emoProfile.turbulence, targetWorld);
          }
        }

        lastStreamCount = streamCount;
        lastOrbiterCount = orbiterCount;
      }

      // --- 2. Sketched 3D pulsing target highlight ring (only during help overlay on play page) ---
      const showHighlight = isPlay && helpHighlight;
      highlight.group.visible = showHighlight;
      if (showHighlight) {
        const pulse = reducedMotion ? 1.0 : 1.0 + Math.sin(time * 3.4) * 0.08;
        highlight.group.position.copy(targetWorld);
        highlight.group.lookAt(cameraPos);
        highlight.group.scale.setScalar(pulse);
        highlight.group.rotation.z = reducedMotion ? 0 : time * 0.22;
        highlight.outerMat.opacity = 0.72 + (reducedMotion ? 0.12 : 0.22 * Math.sin(time * 3.8));
      }

      // --- 3. Ambient coastal dust / storm rain (sliced by quality preset) ---
      const isRain = rainAmount > 0.35;
      const ambCount = budget.maxAmbientMotes;
      ambGeo.setDrawRange(0, ambCount);
      for (let i = 0; i < ambCount; i++) {
        const fallSpeed = isRain ? 6.8 : 0.22 * motion;
        aPos[i * 3 + 1] = aPos[i * 3 + 1]! - dt * fallSpeed;
        aPos[i * 3] = aPos[i * 3]! + Math.sin(time * 0.6 + i) * dt * (isRain ? 0.8 : 0.18) * motion;
        if (aPos[i * 3 + 1]! < -0.5) {
          aPos[i * 3 + 1] = 10.5;
          aPos[i * 3] = cameraPos.x + (aSeed[i * 3]! - 0.5) * 24;
          aPos[i * 3 + 2] = cameraPos.z - 20 + aSeed[i * 3 + 2]! * 26;
        }
        aSize[i] = isRain ? 0.075 : 0.055 + (i % 3) * 0.022;
        aAlpha[i] = isRain ? 0.32 : 0.2;
        aCol[i * 3] = ink.r;
        aCol[i * 3 + 1] = ink.g;
        aCol[i * 3 + 2] = ink.b;
      }
      ambGeo.attributes.position!.needsUpdate = true;
      ambGeo.attributes.aSize!.needsUpdate = true;
      ambGeo.attributes.aAlpha!.needsUpdate = true;
      ambGeo.attributes.aColor!.needsUpdate = true;
      lastAmbientCount = ambCount;

      // --- 4. Transient burst pool (skip completely when no burst is alive!) ---
      if (activeBurstCount === 0) {
        burstPoints.visible = false;
      } else {
        let alive = 0;
        for (let i = 0; i < BURST_COUNT; i++) {
          const m = pool[i]!;
          if (!m.active) {
            bAlpha[i] = 0;
            continue;
          }
          m.life += dt;
          if (m.life >= m.maxLife) {
            m.active = false;
            bAlpha[i] = 0;
            continue;
          }
          alive++;
          m.vy -= dt * 2.4;
          m.x += m.vx * dt;
          m.y += m.vy * dt;
          m.z += m.vz * dt;
          const frac = 1 - m.life / m.maxLife;
          bPos[i * 3] = m.x;
          bPos[i * 3 + 1] = m.y;
          bPos[i * 3 + 2] = m.z;
          bSize[i] = m.size * (0.45 + frac * 0.85);
          bAlpha[i] = frac * 0.92;
          bCol[i * 3] = m.r;
          bCol[i * 3 + 1] = m.g;
          bCol[i * 3 + 2] = m.b;
        }
        activeBurstCount = alive;
        burstPoints.visible = alive > 0;
        burstGeo.attributes.position!.needsUpdate = true;
        burstGeo.attributes.aSize!.needsUpdate = true;
        burstGeo.attributes.aAlpha!.needsUpdate = true;
        burstGeo.attributes.aColor!.needsUpdate = true;
      }
    },
    getActiveCounts() {
      return {
        stream: lastStreamCount,
        orbiters: lastOrbiterCount,
        ambient: lastAmbientCount,
        ribbonsVisible: goldRibbon.visible || inkRibbon.visible,
        highlightVisible: highlight.group.visible,
      };
    },
    dispose() {
      streamGeo.dispose();
      streamMat.dispose();
      ambGeo.dispose();
      ambMat.dispose();
      burstGeo.dispose();
      burstMat.dispose();
      goldRibbon.geometry.dispose();
      goldRibbonMat.dispose();
      inkRibbon.geometry.dispose();
      inkRibbonMat.dispose();
      highlight.group.traverse((child) => {
        const line = child as THREE.Line;
        if (line.geometry) line.geometry.dispose();
      });
      highlight.outerMat.dispose();
      highlight.innerMat.dispose();
    },
  };
}
