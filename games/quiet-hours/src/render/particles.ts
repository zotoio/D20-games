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

const STREAM_COUNT = 220;
const AMBIENT_COUNT = 160;
const BURST_COUNT = 180;

/**
 * Unmistakable sweeping guidance stream of golden amber ember motes + charcoal dust swirls:
 *  - Starts visibly at Mara's swinging brass lantern in the foreground
 *  - Arches along bold quadratic Bezier curves + 3 glowing tapered ribbon trails
 *  - Settles into a swirling halo vortex around the active 3D objective so every screenshot reads instantly!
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
    sSpread[i * 3] = Math.sin(i * 12.7) * 0.42;
    sSpread[i * 3 + 1] = Math.cos(i * 7.3) * 0.28;
    sSpread[i * 3 + 2] = Math.sin(i * 19.1) * 0.28;
  }
  streamGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3));
  streamGeo.setAttribute("aSize", new THREE.BufferAttribute(sSize, 1));
  streamGeo.setAttribute("aAlpha", new THREE.BufferAttribute(sAlpha, 1));
  streamGeo.setAttribute("aColor", new THREE.BufferAttribute(sCol, 3));
  const streamMat = createParticleMaterial();
  const streamPoints = new THREE.Points(streamGeo, streamMat);
  streamPoints.frustumCulled = false;
  streamPoints.renderOrder = 10;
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
  root.add(burstPoints);

  // 4. Three sweeping curved ribbon trails arching from Mara's lantern straight to the objective
  const ribbonMats: THREE.LineBasicMaterial[] = [];
  const ribbonLines: THREE.Line[] = [];
  const ribbonSegs = 34;
  for (let r = 0; r < 3; r++) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ribbonSegs * 3), 3));
    const mat = new THREE.LineBasicMaterial({
      color: r === 0 ? "#f2be54" : r === 1 ? "#ffd884" : "#2e343d",
      transparent: true,
      opacity: r === 0 ? 0.78 : r === 1 ? 0.52 : 0.42,
      depthWrite: false,
    });
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    line.renderOrder = 9;
    ribbonMats.push(mat);
    ribbonLines.push(line);
    root.add(line);
  }

  let rngSeed = 19844182;
  const nextRand = () => {
    rngSeed = (Math.imul(rngSeed, 1664525) + 1013904223) >>> 0;
    return rngSeed / 4294967296;
  };
  let nextSlot = 0;
  const tmpToTarget = new THREE.Vector3();
  const tmpCtrl = new THREE.Vector3();
  const tmpPt = new THREE.Vector3();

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

      // High sweeping arch visible right across Mara's field of view
      tmpCtrl.lerpVectors(startWorld, targetWorld, 0.48);
      tmpCtrl.y += 0.95 + Math.sin(time * 1.15) * 0.2 * motion;
      tmpCtrl.x += Math.sin(time * 0.75) * (0.28 + lookingAway * 0.65) * motion;

      const speed = (0.36 + lookingAway * 0.42) * motion;
      const amberR = 0.98;
      const amberG = 0.76;
      const amberB = 0.3;
      const ink = shared.uInkColor.value;

      for (let i = 0; i < STREAM_COUNT; i++) {
        const t = (sPhase[i]! + time * speed) % 1;
        const isOrbiter = i >= STREAM_COUNT - 56;
        if (isOrbiter) {
          // Bright double-helix vortex swirling right around the active objective!
          const layer = i % 2;
          const ang = i * 0.48 + time * (layer === 0 ? 1.5 : -1.1) * motion;
          const rad = (layer === 0 ? 0.72 : 1.02) + Math.sin(time * 2.4 + i) * 0.14;
          sPos[i * 3] = targetWorld.x + Math.cos(ang) * rad;
          sPos[i * 3 + 1] = targetWorld.y + Math.sin(ang * 1.6 + layer) * 0.32;
          sPos[i * 3 + 2] = targetWorld.z + Math.sin(ang) * rad;
          sSize[i] = 0.18 + lookingAway * 0.08;
          sAlpha[i] = 0.76 + lookingAway * 0.2;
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
          // Bold Bezier river of glowing amber embers & charcoal motes flowing from lantern to target
          const omt = 1 - t;
          const swirlAmp = Math.sin(t * Math.PI) * (0.22 + lookingAway * 0.32);
          const helix = t * 14.0 - time * 3.8 * motion;
          sPos[i * 3] =
            omt * omt * startWorld.x +
            2 * omt * t * tmpCtrl.x +
            t * t * targetWorld.x +
            sSpread[i * 3]! * swirlAmp +
            Math.cos(helix + i) * 0.09;
          sPos[i * 3 + 1] =
            omt * omt * startWorld.y +
            2 * omt * t * tmpCtrl.y +
            t * t * targetWorld.y +
            sSpread[i * 3 + 1]! * swirlAmp +
            Math.sin(helix * 0.9) * 0.11;
          sPos[i * 3 + 2] =
            omt * omt * startWorld.z +
            2 * omt * t * tmpCtrl.z +
            t * t * targetWorld.z +
            sSpread[i * 3 + 2]! * swirlAmp;
          const fadeEdge = Math.pow(Math.sin(t * Math.PI), 0.75);
          sSize[i] = (0.14 + lookingAway * 0.09) * (0.65 + fadeEdge * 0.65);
          sAlpha[i] = fadeEdge * (0.72 + lookingAway * 0.25);
          if (i % 4 === 0) {
            sCol[i * 3] = ink.r;
            sCol[i * 3 + 1] = ink.g;
            sCol[i * 3 + 2] = ink.b;
          } else {
            sCol[i * 3] = amberR;
            sCol[i * 3 + 1] = THREE.MathUtils.lerp(amberG, 0.94, i % 3 === 0 ? 0.5 : 0);
            sCol[i * 3 + 2] = amberB;
          }
        }
      }
      streamGeo.attributes.position!.needsUpdate = true;
      streamGeo.attributes.aSize!.needsUpdate = true;
      streamGeo.attributes.aAlpha!.needsUpdate = true;
      streamGeo.attributes.aColor!.needsUpdate = true;

      // Update 3 sweeping curved guidance ribbons
      for (let r = 0; r < ribbonLines.length; r++) {
        const attr = ribbonLines[r]!.geometry.attributes.position as THREE.BufferAttribute;
        const offX = (r - 1) * 0.34;
        const offY = r * 0.16 - 0.08;
        ribbonMats[r]!.opacity = (r === 0 ? 0.8 : r === 1 ? 0.54 : 0.42) + lookingAway * 0.18;
        for (let s = 0; s < ribbonSegs; s++) {
          const u = s / (ribbonSegs - 1);
          const omt = 1 - u;
          tmpPt.set(
            omt * omt * startWorld.x + 2 * omt * u * (tmpCtrl.x + offX) + u * u * targetWorld.x,
            omt * omt * startWorld.y +
              2 * omt * u * (tmpCtrl.y + offY) +
              u * u * targetWorld.y +
              Math.sin(u * 9 - time * 2.4 + r * 1.4) * 0.12,
            omt * omt * startWorld.z + 2 * omt * u * tmpCtrl.z + u * u * targetWorld.z,
          );
          attr.setXYZ(s, tmpPt.x, tmpPt.y, tmpPt.z);
        }
        attr.needsUpdate = true;
      }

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
      for (const l of ribbonLines) l.geometry.dispose();
      for (const m of ribbonMats) m.dispose();
    },
  };
}
