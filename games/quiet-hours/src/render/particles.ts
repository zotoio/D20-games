import * as THREE from "three";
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

export interface ParticleGuidanceSystem {
  readonly root: THREE.Group;
  spawnBurst(worldPos: THREE.Vector3, count?: number, warm?: boolean): void;
  update(
    dt: number,
    time: number,
    startWorld: THREE.Vector3,
    targetWorld: THREE.Vector3,
    cameraDir: THREE.Vector3,
    cameraPos: THREE.Vector3,
    rainAmount: number,
    reducedMotion: boolean,
  ): void;
  dispose(): void;
}

const STREAM_COUNT = 260;
const AMBIENT_COUNT = 160;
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
        // Taper smoothly across ribbon width & ends, with flowing luminous dashes
        float across = sin(vUv.y * 3.14159265);
        float along = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float flow = 0.58 + 0.42 * sin(vUv.x * 22.0 - uTime * 3.6);
        float alpha = across * across * along * flow * uOpacity;
        if (alpha < 0.015) discard;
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
  mesh.renderOrder = 9;
  mesh.userData.skipEdgePass = true;
  return mesh;
}

/**
 * Unmistakable sweeping guidance stream of golden amber ember motes + charcoal dust swirls:
 *  - Launches clearly ahead of Mara's foreground brass lantern
 *  - Flows along wide cubic-style ribbons with perpendicular lateral S-curve so it ALWAYS reads
 *    as a flowing golden-and-charcoal river from the player's view straight to the goal
 *  - Wraps into a bright double-helix vortex around the active 3D objective!
 */
export function createParticleGuidanceSystem(shared: CharcoalSharedUniforms): ParticleGuidanceSystem {
  const root = new THREE.Group();

  // 1. Guidance Stream Points (dense golden embers + dark charcoal flecks)
  const streamGeo = new THREE.BufferGeometry();
  const sPos = new Float32Array(STREAM_COUNT * 3);
  const sSize = new Float32Array(STREAM_COUNT);
  const sAlpha = new Float32Array(STREAM_COUNT);
  const sCol = new Float32Array(STREAM_COUNT * 3);
  const sPhase = new Float32Array(STREAM_COUNT);
  const sSpread = new Float32Array(STREAM_COUNT * 3);
  for (let i = 0; i < STREAM_COUNT; i++) {
    sPhase[i] = i / STREAM_COUNT;
    sSpread[i * 3] = Math.sin(i * 12.7) * 0.35;
    sSpread[i * 3 + 1] = Math.cos(i * 7.3) * 0.22;
    sSpread[i * 3 + 2] = Math.sin(i * 19.1) * 0.22;
  }
  streamGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  streamGeo.setAttribute("aSize", new THREE.BufferAttribute(sSize, 1));
  streamGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sAlpha, 1));
  streamGeo.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
  const streamMat = createParticleMaterial();
  const streamPoints = new THREE.Points(streamGeo, streamMat);
  streamPoints.frustumCulled = false;
  streamPoints.renderOrder = 10;
  streamPoints.userData.skipEdgePass = true;
  root.add(streamPoints);

  // 2. Ambient Coastal Charcoal Dust & Storm Rain
  const ambGeo = new THREE.BufferGeometry();
  const aPos = new Float32Array(AMBIENT_COUNT * 3);
  const aSize = new Float32Array(AMBIENT_COUNT);
  const aAlpha = new Float32Array(AMBIENT_COUNT);
  const aCol = new Float32Array(AMBIENT_COUNT * 3);
  const aSeed = new Float32Array(AMBIENT_COUNT * 3);
  for (let i = 0; i < AMBIENT_COUNT; i++) {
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

  // 3. Transient Completion Bloom Burst Pool
  const burstGeo = new THREE.BufferGeometry();
  const bPos = new Float32Array(BURST_COUNT * 3);
  const bSize = new Float32Array(BURST_COUNT);
  const bAlpha = new Float32Array(BURST_COUNT);
  const bCol = new Float32Array(BURST_COUNT * 3);
  const pool: BurstMote[] = [];
  for (let i = 0; i < BURST_COUNT; i++) {
    pool.push({ active: false, life: 0, maxLife: 1, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, size: 0.12, r: 0.95, g: 0.72, b: 0.3 });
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

  // 4. Two true 3D tapered luminous ribbon meshes (warm gold core + charcoal ink wisp)
  const goldRibbonMat = createRibbonMaterial("#f6c453", 0.68);
  const inkRibbonMat = createRibbonMaterial("#2c323b", 0.34);
  const goldRibbon = createRibbonMesh(goldRibbonMat);
  const inkRibbon = createRibbonMesh(inkRibbonMat);
  root.add(goldRibbon, inkRibbon);

  let rngSeed = 19844182;
  const nextRand = () => {
    rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) >>> 0;
    return rngSeed / 4294967296;
  };
  let nextSlot = 0;
  const worldUp = new THREE.Vector3(0, 1, 0);
  const tmpStart = new THREE.Vector3();
  const tmpToTarget = new THREE.Vector3();
  const tmpRight = new THREE.Vector3();
  const tmpC1 = new THREE.Vector3();
  const tmpC2 = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();
  const tmpSide = new THREE.Vector3();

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

  return {
    root,
    spawnBurst(worldPos, count = 32, warm = true) {
      const cGold = new THREE.Color(warm ? "#f5be54" : "#4b5563");
      const cChar = shared.uInkColor.value;
      for (let i = 0; i < count; i++) {
        const m = pool[nextSlot]!;
        nextSlot = (nextSlot + 1) % BURST_COUNT;
        const theta = nextRand() * Math.PI * 2;
        const phi = (nextRand() - 0.3) * Math.PI;
        const spd = 1.4 + nextRand() * 3.8;
        m.active = true;
        m.life = 0;
        m.maxLife = 0.7 + nextRand() * 0.9;
        m.x = worldPos.x;
        m.y = worldPos.y;
        m.z = worldPos.z;
        m.vx = Math.cos(theta) * Math.cos(phi) * spd;
        m.vy = Math.sin(phi) * spd + 1.2;
        m.vz = Math.sin(theta) * Math.cos(phi) * spd;
        m.size = 0.1 + nextRand() * 0.18;
        const pick = i % 4 === 0 ? cChar : cGold;
        m.r = pick.r;
        m.g = pick.g;
        m.b = pick.b;
      }
    },
    update(dt, time, startWorld, targetWorld, cameraDir, cameraPos, rainAmount, reducedMotion) {
      tmpToTarget.subVectors(targetWorld, cameraPos).normalize();
      const align = THREE.MathUtils.clamp(cameraDir.dot(tmpToTarget), -1, 1);
      const lookingAway = THREE.MathUtils.clamp((0.9 - align) / 0.65, 0, 1);
      const motion = reducedMotion ? 0.35 : 1.0;

      // Build camera-right basis so the arc sweeps gracefully across screen width even on dead-ahead goals
      tmpRight.crossVectors(cameraDir, worldUp).normalize();
      if (tmpRight.lengthSq() < 0.01) tmpRight.set(1, 0, 0);

      // Push start slightly forward along camera view so the ribbon flows clearly OUT of the lantern
      tmpStart.copy(startWorld).addScaledVector(cameraDir, 0.38).addScaledVector(tmpRight, 0.08);
      const dist = Math.max(2.0, tmpStart.distanceTo(targetWorld));
      const arcSide = THREE.MathUtils.clamp(dist * 0.22, 0.65, 1.85);
      const arcLift = THREE.MathUtils.clamp(dist * 0.16, 0.55, 1.45);

      tmpC1.lerpVectors(tmpStart, targetWorld, 0.32);
      tmpC1.addScaledVector(tmpRight, arcSide * 0.55);
      tmpC1.y += arcLift + Math.sin(time * 1.1) * 0.14 * motion;

      tmpC2.lerpVectors(tmpStart, targetWorld, 0.72);
      tmpC2.addScaledVector(tmpRight, -arcSide * 0.35 + Math.cos(time * 0.9) * 0.16 * motion);
      tmpC2.y += arcLift * 0.62;

      const speed = (0.34 + lookingAway * 0.4) * motion;
      const amberR = 0.99;
      const amberG = 0.78;
      const amberB = 0.32;
      const ink = shared.uInkColor.value;

      // Update flowing particle river + swirling vortex at the objective
      for (let i = 0; i < STREAM_COUNT; i++) {
        const t = (sPhase[i]! + time * speed) % 1;
        const isOrbiter = i >= STREAM_COUNT - 52;
        if (isOrbiter) {
          const layer = i % 2;
          const ang = i * 0.52 + time * (layer === 0 ? 1.55 : -1.15) * motion;
          const rad = (layer === 0 ? 0.62 : 0.95) + Math.sin(time * 2.2 + i) * 0.12;
          sPos[i * 3] = targetWorld.x + Math.cos(ang) * rad;
          sPos[i * 3 + 1] = targetWorld.y + Math.sin(ang * 1.5 + layer) * 0.26;
          sPos[i * 3 + 2] = targetWorld.z + Math.sin(ang) * rad;
          sSize[i] = 0.15 + lookingAway * 0.08;
          sAlpha[i] = 0.78 + lookingAway * 0.18;
          if (i % 5 === 0) {
            sCol[i * 3] = ink.r;
            sCol[i * 3 + 1] = ink.g;
            sCol[i * 3 + 2] = ink.b;
          } else {
            sCol[i * 3] = amberR;
            sCol[i * 3 + 1] = amberG;
            sCol[i * 3 + 2] = amberB;
          }
        } else {
          evalCubic(tmpStart, tmpC1, tmpC2, targetWorld, t, tmpPt);
          const swirlAmp = Math.sin(t * Math.PI) * 0.32;
          const helix = t * 15.0 - time * 3.6 * motion;
          sPos[i * 3] = tmpPt.x + tmpRight.x * Math.cos(helix + i * 0.2) * swirlAmp * 0.55 + sSpread[i * 3]! * swirlAmp * 0.5;
          sPos[i * 3 + 1] = tmpPt.y + Math.sin(helix * 0.9 + i * 0.15) * swirlAmp * 0.42 + sSpread[i * 3 + 1]! * swirlAmp * 0.45;
          sPos[i * 3 + 2] = tmpPt.z + tmpRight.z * Math.cos(helix + i * 0.2) * swirlAmp * 0.55 + sSpread[i * 3 + 2]! * swirlAmp * 0.45;
          const fadeIn = THREE.MathUtils.smoothstep(t, 0.0, 0.08);
          const fadeOut = 1.0 - THREE.MathUtils.smoothstep(t, 0.92, 1.0);
          sSize[i] = (0.14 + lookingAway * 0.08) * (0.72 + Math.sin(t * Math.PI) * 0.48);
          sAlpha[i] = fadeIn * fadeOut * (0.82 + lookingAway * 0.16);
          if (i % 4 === 0) {
            sCol[i * 3] = ink.r;
            sCol[i * 3 + 1] = ink.g;
            sCol[i * 3 + 2] = ink.b;
          } else {
            sCol[i * 3] = amberR;
            sCol[i * 3 + 1] = THREE.MathUtils.lerp(amberG, 0.95, i % 3 === 0 ? 0.5 : 0);
            sCol[i * 3 + 2] = amberB;
          }
        }
      }
      streamGeo.attributes.position!.needsUpdate = true;
      streamGeo.attributes.aSize!.needsUpdate = true;
      streamGeo.attributes.aAlpha!.needsUpdate = true;
      streamGeo.attributes.aColor!.needsUpdate = true;

      // Update the two true 3D tapered luminous ribbons
      goldRibbonMat.uniforms.uTime!.value = time * motion;
      inkRibbonMat.uniforms.uTime!.value = time * motion + 1.2;
      goldRibbonMat.uniforms.uOpacity!.value = 0.66 + lookingAway * 0.22;
      inkRibbonMat.uniforms.uOpacity!.value = 0.32 + lookingAway * 0.14;

      const updateRibbon = (mesh: THREE.Mesh, halfWBase: number, phaseOff: number, liftOff: number) => {
        const attr = mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let s = 0; s < RIBBON_SEGS; s++) {
          const u = s / (RIBBON_SEGS - 1);
          evalCubic(tmpStart, tmpC1, tmpC2, targetWorld, u, tmpPt);
          const wave = Math.sin(u * 10.0 - time * 2.8 * motion + phaseOff) * 0.1 * Math.sin(u * Math.PI);
          tmpPt.y += liftOff + wave;
          const hw = halfWBase * (0.38 + Math.sin(u * Math.PI) * 0.85) * (1.0 + u * 0.25);
          tmpSide.copy(worldUp).multiplyScalar(hw);
          attr.setXYZ(s * 2, tmpPt.x - tmpSide.x, tmpPt.y - tmpSide.y, tmpPt.z - tmpSide.z);
          attr.setXYZ(s * 2 + 1, tmpPt.x + tmpSide.x, tmpPt.y + tmpSide.y, tmpPt.z + tmpSide.z);
        }
        attr.needsUpdate = true;
      };
      updateRibbon(goldRibbon, 0.125, 0.0, 0.0);
      updateRibbon(inkRibbon, 0.075, 1.9, -0.09);

      // Ambient charcoal dust / storm rain streaks
      const isRain = rainAmount > 0.35;
      for (let i = 0; i < AMBIENT_COUNT; i++) {
        const fallSpeed = isRain ? 6.8 : 0.25 * motion;
        aPos[i * 3 + 1] = aPos[i * 3 + 1]! - dt * fallSpeed;
        aPos[i * 3] = aPos[i * 3]! + Math.sin(time * 0.6 + i) * dt * (isRain ? 0.8 : 0.2) * motion;
        if (aPos[i * 3 + 1]! < -0.5) {
          aPos[i * 3 + 1] = 10.5;
          aPos[i * 3] = cameraPos.x + (aSeed[i * 3]! - 0.5) * 24;
          aPos[i * 3 + 2] = cameraPos.z - 20 + aSeed[i * 3 + 2]! * 26;
        }
        aSize[i] = isRain ? 0.08 : 0.07 + (i % 3) * 0.03;
        aAlpha[i] = isRain ? 0.36 : 0.26;
        aCol[i * 3] = ink.r;
        aCol[i * 3 + 1] = ink.g;
        aCol[i * 3 + 2] = ink.b;
      }
      ambGeo.attributes.position!.needsUpdate = true;
      ambGeo.attributes.aSize!.needsUpdate = true;
      ambGeo.attributes.aAlpha!.needsUpdate = true;
      ambGeo.attributes.aColor!.needsUpdate = true;

      // Update transient burst particles
      for (let i = 0; i < BURST_COUNT; i++) {
        const m = pool[i]!;
        if (!m.active) {
          bAlpha[i] = 0;
          bPos[i * 3 + 1] = -20;
          continue;
        }
        m.life += dt;
        if (m.life >= m.maxLife) {
          m.active = false;
          bAlpha[i] = 0;
          continue;
        }
        m.vy -= dt * 2.6;
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.z += m.vz * dt;
        const frac = 1 - m.life / m.maxLife;
        bPos[i * 3] = m.x;
        bPos[i * 3 + 1] = m.y;
        bPos[i * 3 + 2] = m.z;
        bSize[i] = m.size * (0.45 + frac * 0.85);
        bAlpha[i] = frac * 0.95;
        bCol[i * 3] = m.r;
        bCol[i * 3 + 1] = m.g;
        bCol[i * 3 + 2] = m.b;
      }
      burstGeo.attributes.position!.needsUpdate = true;
      burstGeo.attributes.aSize!.needsUpdate = true;
      burstGeo.attributes.aAlpha!.needsUpdate = true;
      burstGeo.attributes.aColor!.needsUpdate = true;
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
    },
  };
}
