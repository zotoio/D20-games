import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { RULES } from "../content/rules.ts";
import { terrainHeight, terrainZoneWeights } from "../world/terrain.ts";
import {
  createCoastalSkyTexture,
  createTerrainBumpTexture,
  createTerrainDetailTexture,
  createWoolBumpTexture,
} from "./textures.ts";

export interface OceanHandle {
  readonly mesh: THREE.Mesh;
  readonly uniforms: {
    readonly uTime: { value: number };
    readonly uTideZ: { value: number };
    readonly uMotion: { value: number };
  };
}

export interface FoliageHandle {
  readonly windUniforms: {
    readonly uWindTime: { value: number };
    readonly uWindAmp: { value: number };
  };
}

/**
 * Builds the atmospheric Scottish coastal sky dome and pre-filtered PMREM environment map
 * so wool sheen, glossy eye catchlights, weathered tin, and ocean surf reflect real coastal sky & sun.
 */
export function setupCoastalSkyAndEnv(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  seed: number,
  owned: { dispose(): void }[],
): void {
  const skyTex = createCoastalSkyTexture(seed + 409);
  owned.push(skyTex);

  // Equirectangular sky dome sphere framing the coastal horizon (`org1.jpg` sky & golden horizon glow)
  const skyGeo = new THREE.SphereGeometry(165, 32, 20);
  const skyMat = new THREE.MeshBasicMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  owned.push(skyGeo, skyMat);
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.position.set(0, -6, 0);
  skyDome.renderOrder = -10;
  scene.add(skyDome);

  // Generate PMREM environment map from the painted coastal sky texture for realistic PBR reflections & eye glints
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRt = pmrem.fromEquirectangular(skyTex);
    owned.push(envRt);
    scene.environment = envRt.texture;
    scene.environmentIntensity = 0.72;
    pmrem.dispose();
  } catch {
    // Graceful fallback if PMREM shader compilation is unavailable in an exotic software context.
  }
}

/**
 * Builds a single continuous sculpted miniature coastal diorama terrain mesh using `terrainHeight(x, z)`
 * and organic multi-zone vertex colour blending (mossy green turf -> dry coastal heather/straw ->
 * pebbled warm sand -> wet surf edge -> croft earth), with zero harsh seams.
 */
export function buildDioramaTerrain(
  seed: number,
  owned: { dispose(): void }[],
): THREE.Mesh {
  const width = 128;
  const depth = 128;
  const segX = 120;
  const segZ = 120;
  const centerZ = -9;

  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  geo.rotateX(-Math.PI * 0.5);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  // Tactile Munsell-harmonised diorama terrain palette (`org1.jpg`!)
  const colTurf = new THREE.Color(0x566f3a); // rich mossy coastal pasture green
  const colTurfDeep = new THREE.Color(0x3f562c); // shadowed moss nook
  const colHeather = new THREE.Color(0x9b864c); // warm dry coastal straw & autumn heather
  const colSand = new THREE.Color(0xd2b88c); // warm sunlit golden-oat coastal sand
  const colWetSand = new THREE.Color(0x887458); // damp tide-line sand
  const colSoil = new THREE.Color(0x6e563e); // earthy croft yard & worn coastal lane
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) + centerZ;
    const y = terrainHeight(x, z);
    pos.setXYZ(i, x, y, z);

    const w = terrainZoneWeights(x, z);
    const mottle =
      0.5 +
      0.3 * Math.sin(x * 0.43 + z * 0.37) +
      0.2 * Math.cos(x * 0.91 - z * 0.77);

    // Slight rich moss variation across the pasture
    const turfR = colTurf.r * (0.76 + mottle * 0.24) + colTurfDeep.r * (0.24 - mottle * 0.24);
    const turfG = colTurf.g * (0.76 + mottle * 0.24) + colTurfDeep.g * (0.24 - mottle * 0.24);
    const turfB = colTurf.b * (0.76 + mottle * 0.24) + colTurfDeep.b * (0.24 - mottle * 0.24);

    c.setRGB(
      turfR * w.turf + colHeather.r * w.heather + colSand.r * w.sand + colWetSand.r * w.wetSand + colSoil.r * w.soil,
      turfG * w.turf + colHeather.g * w.heather + colSand.g * w.sand + colWetSand.g * w.wetSand + colSoil.g * w.soil,
      turfB * w.turf + colHeather.b * w.heather + colSand.b * w.sand + colWetSand.b * w.wetSand + colSoil.b * w.soil,
    );

    // Subtle organic darkness in shallow dips for miniature diorama contact depth
    const ao = 0.93 + Math.min(0.1, Math.max(-0.06, y * 0.06));
    colors[i * 3] = Math.min(1, c.r * ao);
    colors[i * 3 + 1] = Math.min(1, c.g * ao);
    colors[i * 3 + 2] = Math.min(1, c.b * ao);
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture(seed + 101, 22);
  const bumpTex = createTerrainBumpTexture(seed + 107, 22);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    map: detailTex,
    bumpMap: bumpTex,
    bumpScale: 0.065,
    roughness: 0.94,
    metalness: 0.0,
  });

  owned.push(geo, detailTex, bumpTex, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Animated rolling whitecap coastal ocean surf (`ShaderMaterial`):
 * - Rolling multi-wave coastal swell vertex displacement
 * - Translucent shallow turquoise-to-slate coastal water shading
 * - Animated curling whitecap foam crests along the tide line (`uTideZ`) & offshore whitecaps
 */
export function buildRollingOcean(owned: { dispose(): void }[]): OceanHandle {
  const geo = new THREE.PlaneGeometry(170, 90, 96, 64);
  geo.rotateX(-Math.PI * 0.5);

  const uniforms = {
    uTime: { value: 0 },
    uTideZ: { value: RULES.tideLowZ },
    uMotion: { value: 1 },
    uFogColor: { value: new THREE.Color(0xcfdad6) },
    uFogDensity: { value: 0.0068 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.72, -0.35).normalize() },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uTideZ;
      uniform float uMotion;
      varying vec3 vWorldPos;
      varying float vWaveCrest;
      varying float vShoreDist;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        float shoreDist = worldPos.z - uTideZ;
        vShoreDist = shoreDist;

        float t = uTime * (0.35 + 0.65 * uMotion);
        // Rolling shore-bound swells + gentle cross-chop
        float swell1 = sin(worldPos.z * 0.52 - t * 2.1 + sin(worldPos.x * 0.14) * 1.4);
        float swell2 = sin(worldPos.z * 1.08 - t * 3.0 + worldPos.x * 0.24) * 0.45;
        float chop = cos(worldPos.x * 0.68 + worldPos.z * 0.44 - t * 1.7) * 0.22;

        float waveAmp = smoothstep(-1.5, 9.0, shoreDist) * 0.19 + 0.035;
        float disp = (swell1 + swell2 + chop) * waveAmp;
        worldPos.y += disp;

        vWaveCrest = clamp((swell1 * 0.65 + swell2 * 0.45 + 0.35), 0.0, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uTideZ;
      uniform float uMotion;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform vec3 uSunDir;

      varying vec3 vWorldPos;
      varying float vWaveCrest;
      varying float vShoreDist;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      void main() {
        float t = uTime * (0.35 + 0.65 * uMotion);

        // Organic undulating shoreline edge
        float edgeNoise = (noise(vec2(vWorldPos.x * 0.16, t * 0.28)) - 0.5) * 1.6
                        + (noise(vec2(vWorldPos.x * 0.55, vWorldPos.z * 0.35 - t * 0.6)) - 0.5) * 0.7;
        float sd = vShoreDist + edgeNoise;
        if (sd < -0.65) discard;

        // Translucent turquoise shallows -> Hebridean coastal teal -> deep slate-blue offshore (org1.jpg)
        vec3 shallowCol = vec3(0.32, 0.64, 0.66);
        vec3 midCol = vec3(0.17, 0.43, 0.52);
        vec3 deepCol = vec3(0.13, 0.28, 0.39);
        vec3 foamCol = vec3(0.97, 0.96, 0.92);
        vec3 skyCol = vec3(0.76, 0.85, 0.89);

        float depthT = clamp(sd / 16.0, 0.0, 1.0);
        vec3 waterCol = mix(shallowCol, midCol, smoothstep(0.0, 0.32, depthT));
        waterCol = mix(waterCol, deepCol, smoothstep(0.28, 1.0, depthT));

        // Subtle surface ripple normal approximation for coastal sky Fresnel & soft sun shimmer
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float n1 = noise(vec2(vWorldPos.x * 0.9 + t * 0.4, vWorldPos.z * 1.2 - t * 1.1));
        float n2 = noise(vec2(vWorldPos.x * 2.1 - t * 0.5, vWorldPos.z * 2.4 - t * 1.6));
        vec3 normal = normalize(vec3((n1 - 0.5) * 0.28, 1.0, (n2 - 0.5) * 0.32));

        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
        waterCol = mix(waterCol, skyCol, fresnel * 0.35);

        vec3 halfDir = normalize(uSunDir + viewDir);
        float sunGlint = pow(max(dot(normal, halfDir), 0.0), 26.0) * 0.42;
        waterCol += vec3(1.0, 0.96, 0.84) * sunGlint;

        // Animated lacy shoreline surf foam & secondary breaking roller crests!
        float lace = noise(vec2(vWorldPos.x * 1.7, vWorldPos.z * 1.5 - t * 1.8));
        float shoreLine = exp(-pow((sd - 0.45) / 0.95, 2.0)) * (0.78 + 0.42 * lace);
        float rollerWave = sin(sd * 1.25 - t * 2.6 + lace * 1.8);
        float breakingBand = smoothstep(0.45, 0.88, rollerWave) * exp(-max(0.0, sd - 2.6) * 0.11) * smoothstep(0.0, 1.1, sd);
        float offshoreCaps = smoothstep(0.68, 0.92, vWaveCrest * (0.72 + 0.45 * lace)) * smoothstep(2.8, 10.0, sd) * 0.65;

        float foamMask = clamp(shoreLine * 1.25 + breakingBand * 0.92 + offshoreCaps, 0.0, 0.98);
        vec3 col = mix(waterCol, foamCol, foamMask);

        // Exponential distance fog matching scene.fog
        float dist = length(cameraPosition - vWorldPos);
        float fogFactor = 1.0 - exp(-pow(dist * uFogDensity, 2.0));
        col = mix(col, uFogColor, clamp(fogFactor, 0.0, 0.88));

        // Translucent feathered water edge so shallow wet sand shows softly underneath
        float alpha = smoothstep(-0.55, 1.35, sd) * 0.93;
        alpha = max(alpha, foamMask * smoothstep(-0.55, 0.25, sd));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  owned.push(geo, mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -0.14, RULES.tideLowZ + 41);
  mesh.renderOrder = 1;
  return { mesh, uniforms };
}

/**
 * Builds sculpted, organic misty sea-cliff headlands flanking the cove and distant horizon
 * (`org1.jpg` panels 3 & 4) — rocky basalt crags crowned with velvety coastal grass tops.
 */
export function buildCoastalHeadlands(
  seed: number,
  owned: { dispose(): void }[],
): THREE.Group {
  const rng = new SeededRng(seed + 701);
  const group = new THREE.Group();

  const cliffMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0.0,
  });
  owned.push(cliffMat);

  const specs: readonly { x: number; z: number; rx: number; h: number; rz: number; rotY: number }[] = [
    { x: -34, z: -12, rx: 16, h: 11.5, rz: 14, rotY: 0.3 },
    { x: 35, z: -10, rx: 15, h: 10.5, rz: 13, rotY: -0.4 },
    { x: -42, z: 16, rx: 22, h: 13.5, rz: 16, rotY: 0.6 },
    { x: 45, z: 18, rx: 24, h: 14.5, rz: 18, rotY: -0.55 },
    { x: -64, z: 42, rx: 32, h: 18.0, rz: 20, rotY: 0.2 },
    { x: 66, z: 44, rx: 30, h: 17.0, rz: 22, rotY: -0.25 },
  ];

  const colRock = new THREE.Color(0x4c5452);
  const colRockDark = new THREE.Color(0x383f3e);
  const colCap = new THREE.Color(0x5c6f46);
  const c = new THREE.Color();

  for (let sIdx = 0; sIdx < specs.length; sIdx++) {
    const sp = specs[sIdx]!;
    const geo = new THREE.SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(pos.count * 3);
    const phase = rng.range(0, 10);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const crag =
        1.0 +
        0.22 * Math.sin(vx * 3.4 + phase) * Math.cos(vz * 3.1 - phase) +
        0.12 * Math.sin(vy * 6.0 + vx * 5.0);
      // Flatten top slightly like real Scottish sea-cliff headlands
      const plateauY = Math.pow(Math.max(0, vy), 0.72);
      pos.setXYZ(i, vx * sp.rx * crag, plateauY * sp.h, vz * sp.rz * crag);

      const grassBlend = THREE.MathUtils.smoothstep(plateauY, 0.58, 0.85);
      const shade = 0.82 + 0.18 * Math.sin(vx * 4.5 + vz * 4.5);
      c.copy(colRockDark).lerp(colRock, shade).lerp(colCap, grassBlend);
      cols[i * 3] = c.r;
      cols[i * 3 + 1] = c.g;
      cols[i * 3 + 2] = c.b;
    }

    geo.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    geo.computeVertexNormals();
    owned.push(geo);

    const mesh = new THREE.Mesh(geo, cliffMat);
    mesh.position.set(sp.x, -1.6, sp.z);
    mesh.rotation.y = sp.rotY;
    group.add(mesh);
  }

  return group;
}

/** Creates a 3-blade curved coastal marram-grass tuft geometry (base at y = 0 for grounded wind sway). */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vOffset = 0;

  // 5 crossed tapering curved grass blades per tuft so every instanced clump looks rich from any angle!
  const bladeSpecs: readonly [number, number, number, number][] = [
    [0.0, 0.48, 0.14, 0.046],
    [1.15, 0.4, 0.16, 0.04],
    [2.3, 0.52, 0.18, 0.046],
    [3.55, 0.38, 0.13, 0.038],
    [4.9, 0.44, 0.15, 0.042],
  ];

  for (const [angle, height, lean, halfW] of bladeSpecs) {
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    // Sideways perpendicular vector
    const px = -sa;
    const pz = ca;
    const segs = 3;

    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const w = halfW * (1 - t * 0.92);
      const bend = t * t * lean;
      const cx = ca * bend;
      const cz = sa * bend;
      const cy = t * height;

      positions.push(cx - px * w, cy, cz - pz * w);
      positions.push(cx + px * w, cy, cz + pz * w);
      normals.push(ca * 0.3, 0.92, sa * 0.3);
      normals.push(ca * 0.3, 0.92, sa * 0.3);
    }

    for (let s = 0; s < segs; s++) {
      const a = vOffset + s * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    vOffset += (segs + 1) * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * High-density instanced 3D miniature coastal diorama ground dressing (`org1.jpg`):
 * - 760 curved multi-blade swaying coastal grass & marram reed tufts
 * - 160 fuzzy felted moss cushions around pasture edges & croft
 * - 240 delicate miniature buttercups & coastal daisies tucked into the turf
 * - 300 scattered rounded beach pebbles & stones along the beach, tide line, and croft path
 */
export function buildInstancedCoastalFoliage(
  scene: THREE.Scene,
  seed: number,
  owned: { dispose(): void }[],
): FoliageHandle {
  const rng = new SeededRng(seed + 887);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // 1. Swaying 3D Curved Coastal Grass & Dry Marram Reed Tufts (760 instances, 1 draw call!)
  const windUniforms = {
    uWindTime: { value: 0 },
    uWindAmp: { value: 1 },
  };
  const tuftGeo = createGrassTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.93,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  tuftMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindAmp = windUniforms.uWindAmp;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uWindTime;
        uniform float uWindAmp;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #else
          vec3 instPos = vec3(0.0);
        #endif
        float tipWeight = clamp(position.y * 2.2, 0.0, 1.0);
        float gust = sin(uWindTime * 2.1 + instPos.x * 0.42 + instPos.z * 0.35) * 0.085 * uWindAmp;
        float flutter = cos(uWindTime * 3.7 + instPos.x * 0.9 - instPos.z * 0.7) * 0.025 * uWindAmp;
        transformed.x += (gust + flutter) * tipWeight * tipWeight;
        transformed.z += (gust * 0.45) * tipWeight * tipWeight;`,
      );
  };
  owned.push(tuftGeo, tuftMat);

  const grassCount = 1350;
  const grassMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, grassCount);
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;

  const grassGreens = [0x5e7236, 0x6c7c3d, 0x4f642f, 0x817d42];
  const dryStraws = [0xb4995c, 0xa28b50, 0xc1a86c, 0x8c7d46];
  let gIdx = 0;

  for (let i = 0; i < grassCount * 2 && gIdx < grassCount; i++) {
    const zoneRoll = rng.next();
    let x: number;
    let z: number;
    if (zoneRoll < 0.24) {
      // Croft perimeter & foreground grass clumps (`org1.jpg` panel 2!)
      x = rng.range(-16.5, 16.5);
      z = rng.range(-38.5, -26.5);
      if (Math.abs(x) < 3.4 && z > -35.0 && z < -31.0 && rng.next() < 0.55) continue;
    } else if (zoneRoll < 0.36) {
      // Coastal lane mossy banks
      const side = rng.next() < 0.5 ? -1 : 1;
      x = side * rng.range(3.6, 15.5);
      z = rng.range(-27.0, -14.0);
    } else if (zoneRoll < 0.78) {
      // Rolling coastal pasture meadow
      x = rng.range(-22.5, 22.5);
      z = rng.range(-14.2, 4.2);
      if (Math.hypot(x - RULES.centralX, z - RULES.centralZ) < RULES.centralRadius + 0.45) continue;
    } else {
      // Sandy dune marram-grass fringe (`org1.jpg` panels 1 & 4!)
      x = rng.range(-21.0, 21.0);
      z = rng.range(3.0, 7.6);
    }

    const y = terrainHeight(x, z);
    const isDry = z > 1.8 || Math.abs(x) > 13.5 || rng.next() < 0.42;
    const scale = isDry ? rng.range(0.9, 1.75) : rng.range(0.7, 1.45);

    dummy.position.set(x, y - 0.02, z);
    dummy.rotation.set(rng.range(-0.08, 0.08), rng.range(0, Math.PI * 2), rng.range(-0.08, 0.08));
    dummy.scale.set(scale * rng.range(0.85, 1.25), scale, scale * rng.range(0.85, 1.25));
    dummy.updateMatrix();
    grassMesh.setMatrixAt(gIdx, dummy.matrix);

    const palette = isDry ? dryStraws : grassGreens;
    col.setHex(palette[Math.floor(rng.next() * palette.length)]!);
    col.offsetHSL(rng.range(-0.02, 0.02), rng.range(-0.05, 0.05), rng.range(-0.06, 0.06));
    grassMesh.setColorAt(gIdx, col);
    gIdx++;
  }
  grassMesh.count = gIdx;
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  scene.add(grassMesh);

  // 2. Sculpted Lumpy Fuzzy Wool-Felt Moss Cushions (`org1.jpg` panel 1 foreground!)
  const mossGeo = new THREE.IcosahedronGeometry(0.28, 2);
  const mossPos = mossGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mossPos.count; i++) {
    const vx = mossPos.getX(i);
    const vy = mossPos.getY(i);
    const vz = mossPos.getZ(i);
    const lump = 1 + 0.22 * Math.sin(vx * 18 + vy * 14) * Math.cos(vz * 17 - vx * 11);
    mossPos.setXYZ(i, vx * lump, vy * lump, vz * lump);
  }
  mossGeo.computeVertexNormals();
  const mossBumpTex = createWoolBumpTexture(seed + 899);
  const mossMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    bumpMap: mossBumpTex,
    bumpScale: 0.065,
    roughness: 0.96,
    metalness: 0.0,
    sheen: 0.78,
    sheenRoughness: 0.92,
    sheenColor: new THREE.Color(0x7c8e46),
  });
  owned.push(mossGeo, mossBumpTex, mossMat);

  const mossCount = 190;
  const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, mossCount);
  mossMesh.receiveShadow = true;
  mossMesh.castShadow = true;
  const mossCols = [0x3d5125, 0x4b5f2c, 0x354720, 0x566430];
  let mIdx = 0;

  for (let i = 0; i < mossCount * 2 && mIdx < mossCount; i++) {
    const inCroft = rng.next() < 0.28;
    const x = inCroft ? rng.range(-15.5, 15.5) : rng.range(-21.0, 21.0);
    const z = inCroft ? rng.range(-38.0, -27.5) : rng.range(-24.0, 3.8);
    if (Math.hypot(x - RULES.centralX, z - RULES.centralZ) < RULES.centralRadius + 0.6) continue;

    const y = terrainHeight(x, z);
    const sx = rng.range(0.65, 1.65);
    const sy = rng.range(0.24, 0.52);
    const sz = rng.range(0.65, 1.55);
    dummy.position.set(x, y + sy * 0.05, z);
    dummy.rotation.set(rng.range(-0.1, 0.1), rng.range(0, Math.PI * 2), rng.range(-0.1, 0.1));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mossMesh.setMatrixAt(mIdx, dummy.matrix);
    col.setHex(mossCols[Math.floor(rng.next() * mossCols.length)]!);
    col.offsetHSL(0, rng.range(-0.04, 0.04), rng.range(-0.04, 0.05));
    mossMesh.setColorAt(mIdx, col);
    mIdx++;
  }
  mossMesh.count = mIdx;
  mossMesh.instanceMatrix.needsUpdate = true;
  if (mossMesh.instanceColor) mossMesh.instanceColor.needsUpdate = true;
  scene.add(mossMesh);

  // 3. Delicate Miniature Coastal Wildflowers (tiny yellow buttercups & white daisies like `org1.jpg` panel 1!)
  const flowerGeo = new THREE.SphereGeometry(0.058, 6, 5);
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
  });
  owned.push(flowerGeo, flowerMat);

  const flowerCount = 240;
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  let fIdx = 0;
  for (let i = 0; i < flowerCount * 2 && fIdx < flowerCount; i++) {
    const inCroft = rng.next() < 0.25;
    const x = inCroft ? rng.range(-13.5, 13.5) : rng.range(-18.5, 18.5);
    const z = inCroft ? rng.range(-37.5, -28.0) : rng.range(-14.0, 3.8);
    const y = terrainHeight(x, z);
    const s = rng.range(0.65, 1.35);
    dummy.position.set(x, y + rng.range(0.08, 0.22), z);
    dummy.rotation.set(0, rng.range(0, Math.PI * 2), 0);
    dummy.scale.set(s * 1.15, s * 0.45, s * 1.15);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(fIdx, dummy.matrix);

    // 55% soft cream coastal daisies, 40% warm buttercups, 5% muted heather pink
    const r = rng.next();
    col.setHex(r < 0.55 ? 0xf6f2e2 : r < 0.95 ? 0xebcb54 : 0xd6969e);
    flowerMesh.setColorAt(fIdx, col);
    fIdx++;
  }
  flowerMesh.count = fIdx;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  scene.add(flowerMesh);

  // 4. Scattered Smooth Beach Pebbles & Coastal Stones (`org1.jpg` panel 4!)
  const pebbleGeo = new THREE.DodecahedronGeometry(0.14, 1);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.02,
  });
  owned.push(pebbleGeo, pebbleMat);

  const pebbleCount = 300;
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleMesh.receiveShadow = true;
  const pebbleCols = [0x787670, 0x8f887d, 0x626564, 0xa89b86, 0x555650];
  let pIdx = 0;

  for (let i = 0; i < pebbleCount; i++) {
    const onBeach = rng.next() < 0.72;
    const x = onBeach ? rng.range(-20.5, 20.5) : rng.range(-6.5, 6.5);
    const z = onBeach ? rng.range(3.6, 12.6) : rng.range(-36.0, -14.5);
    const y = terrainHeight(x, z);
    const sx = rng.range(0.45, 2.1);
    const sy = rng.range(0.28, 0.78);
    const sz = rng.range(0.45, 1.85);
    dummy.position.set(x, y + sy * 0.04, z);
    dummy.rotation.set(rng.range(-0.3, 0.3), rng.range(0, Math.PI * 2), rng.range(-0.3, 0.3));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(pIdx, dummy.matrix);
    col.setHex(pebbleCols[Math.floor(rng.next() * pebbleCols.length)]!);
    col.offsetHSL(0, 0, rng.range(-0.06, 0.06));
    pebbleMesh.setColorAt(pIdx, col);
    pIdx++;
  }
  pebbleMesh.count = pIdx;
  pebbleMesh.instanceMatrix.needsUpdate = true;
  if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
  scene.add(pebbleMesh);

  return { windUniforms };
}

/**
 * Builds a handcrafted miniature weathered coastal wooden croft hut (`org1.jpg` panel 4):
 * planked timber walls, overhanging gabled slate-shingle roof, timber ridge beam,
 * cross-braced slatted plank door, stone chimney, and warm recessed cottage window.
 */
export function buildCoastalCroftHut(
  width: number,
  height: number,
  depth: number,
  shackMat: THREE.Material,
  shingleMat: THREE.Material,
  driftMat: THREE.Material,
  stoneMat: THREE.Material,
  owned: { dispose(): void }[],
): THREE.Group {
  const keep = <T extends { dispose(): void }>(item: T): T => {
    owned.push(item);
    return item;
  };

  const hut = new THREE.Group();
  const wallH = height * 0.62;
  const roofH = height * 0.48;

  // Stone foundation plinth so the hut settles naturally into contoured diorama slopes
  const plinth = new THREE.Mesh(keep(new THREE.BoxGeometry(width + 0.25, 0.42, depth + 0.25)), stoneMat);
  plinth.position.y = 0.06;
  plinth.receiveShadow = true;
  hut.add(plinth);

  // Weathered timber plank walls
  const walls = new THREE.Mesh(keep(new THREE.BoxGeometry(width, wallH, depth)), shackMat);
  walls.position.y = 0.24 + wallH * 0.5;
  walls.castShadow = true;
  walls.receiveShadow = true;
  hut.add(walls);

  // Corner timber beams for handcrafted stop-motion framing
  const postGeo = keep(new THREE.BoxGeometry(0.18, wallH + 0.08, 0.18));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, driftMat);
      post.position.set(sx * (width * 0.5 + 0.01), 0.24 + wallH * 0.5, sz * (depth * 0.5 + 0.01));
      post.castShadow = true;
      hut.add(post);
    }
  }

  // Triangular gable ends (extruded triangle matching wall width)
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-width * 0.5, 0);
  gableShape.lineTo(width * 0.5, 0);
  gableShape.lineTo(0, roofH);
  gableShape.closePath();
  const gableGeo = keep(new THREE.ExtrudeGeometry(gableShape, { depth, bevelEnabled: false }));
  gableGeo.translate(0, 0, -depth * 0.5);
  const gable = new THREE.Mesh(gableGeo, shackMat);
  gable.position.y = 0.24 + wallH;
  gable.castShadow = true;
  gable.receiveShadow = true;
  hut.add(gable);

  // Two overhanging pitched shingle roof slopes + ridge beam (`org1.jpg` panel 4!)
  const slopeLen = Math.hypot(width * 0.5 + 0.45, roofH + 0.14);
  const slopeAngle = Math.atan2(roofH, width * 0.5);
  const roofSlabGeo = keep(new THREE.BoxGeometry(slopeLen, 0.14, depth + 0.72));
  for (const side of [-1, 1]) {
    const slab = new THREE.Mesh(roofSlabGeo, shingleMat);
    slab.position.set(side * (width * 0.25 + 0.14), 0.24 + wallH + roofH * 0.5 + 0.04, 0);
    slab.rotation.z = -side * slopeAngle;
    slab.castShadow = true;
    slab.receiveShadow = true;
    hut.add(slab);
  }
  const ridge = new THREE.Mesh(keep(new THREE.BoxGeometry(0.24, 0.22, depth + 0.78)), driftMat);
  ridge.position.set(0, 0.24 + wallH + roofH + 0.1, 0);
  ridge.castShadow = true;
  hut.add(ridge);

  // Weathered stone chimney stack on the roof
  const chimney = new THREE.Mesh(keep(new THREE.BoxGeometry(0.58, roofH * 0.85, 0.58)), stoneMat);
  chimney.position.set(-width * 0.28, 0.24 + wallH + roofH * 0.65, -depth * 0.22);
  chimney.castShadow = true;
  hut.add(chimney);

  // Recessed slatted plank door with cross-brace & iron lintel
  const darkDoorMat = keep(new THREE.MeshStandardMaterial({ color: 0x241d17, roughness: 0.96, metalness: 0 }));
  const doorFrame = new THREE.Mesh(keep(new THREE.BoxGeometry(1.26, 1.88, 0.14)), driftMat);
  doorFrame.position.set(0, 0.24 + 0.94, depth * 0.5 + 0.03);
  const doorRecess = new THREE.Mesh(keep(new THREE.BoxGeometry(1.06, 1.72, 0.16)), darkDoorMat);
  doorRecess.position.set(0, 0.24 + 0.88, depth * 0.5 + 0.04);
  const doorBrace = new THREE.Mesh(keep(new THREE.BoxGeometry(1.04, 0.14, 0.19)), driftMat);
  doorBrace.position.set(0, 0.24 + 0.85, depth * 0.5 + 0.06);
  hut.add(doorFrame, doorRecess, doorBrace);

  // Tiny warm lantern-lit cottage window beside the door
  const winGlowMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xe6c88a,
      emissive: 0x8a5e22,
      emissiveIntensity: 0.45,
      roughness: 0.5,
      metalness: 0,
    }),
  );
  const winFrame = new THREE.Mesh(keep(new THREE.BoxGeometry(0.76, 0.72, 0.12)), driftMat);
  winFrame.position.set(width * 0.28, 0.24 + wallH * 0.54, depth * 0.5 + 0.03);
  const winGlass = new THREE.Mesh(keep(new THREE.BoxGeometry(0.58, 0.54, 0.14)), winGlowMat);
  winGlass.position.set(width * 0.28, 0.24 + wallH * 0.54, depth * 0.5 + 0.04);
  hut.add(winFrame, winGlass);

  return hut;
}

/**
 * Lightweight, motion-safe miniature diorama tilt-shift depth-of-field & warm lens vignette pass.
 * Keeps the central gameplay focal band razor-sharp while softening only the extreme top/bottom
 * diorama margins like a physical stop-motion macro lens (`org1.jpg`).
 * Automatically bypassed when `reducedMotion` is enabled or if render-target allocation fails.
 */
export class MiniatureTiltShiftPass {
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly quadScene = new THREE.Scene();
  private readonly quadCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quadGeo: THREE.PlaneGeometry;
  private readonly quadMat: THREE.ShaderMaterial;
  private readonly texelSize = new THREE.Vector2(1 / 1280, 1 / 720);

  constructor(width: number, height: number) {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    this.texelSize.set(1 / w, 1 / h);
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadMat = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.rt.texture },
        uTexel: { value: this.texelSize },
        uFocusY: { value: 0.46 },
        uBlurStrength: { value: 1.55 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tDiffuse;
        uniform vec2 uTexel;
        uniform float uFocusY;
        uniform float uBlurStrength;
        varying vec2 vUv;

        void main() {
          // Gentle macro-lens tilt-shift band: center 46% is crisp; far top/bottom get subtle miniature bokeh
          float distFromFocus = abs(vUv.y - uFocusY);
          float coc = smoothstep(0.24, 0.54, distFromFocus) * uBlurStrength;

          vec4 col;
          if (coc < 0.02) {
            col = texture2D(tDiffuse, vUv);
          } else {
            vec2 off = uTexel * coc;
            col = texture2D(tDiffuse, vUv) * 0.28;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.4,  off.y * 0.9)) * 0.12;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.4,  off.y * 0.9)) * 0.12;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.4, -off.y * 0.9)) * 0.12;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.4, -off.y * 0.9)) * 0.12;
            col += texture2D(tDiffuse, vUv + vec2( 0.0,  off.y * 2.1)) * 0.12;
            col += texture2D(tDiffuse, vUv + vec2( 0.0, -off.y * 2.1)) * 0.12;
          }

          // Very soft warm stop-motion camera lens edge vignette (never darkens HUD or center)
          vec2 centred = vUv - vec2(0.5);
          float vig = 1.0 - dot(centred, centred) * 0.18;
          col.rgb *= clamp(vig, 0.86, 1.0);
          gl_FragColor = col;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const quad = new THREE.Mesh(this.quadGeo, this.quadMat);
    this.quadScene.add(quad);
  }

  resize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width));
    const h = Math.max(2, Math.floor(height));
    this.rt.setSize(w, h);
    this.texelSize.set(1 / w, 1 / h);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, enabled: boolean): number {
    if (!enabled) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return renderer.info.render.calls;
    }
    renderer.setRenderTarget(this.rt);
    renderer.render(scene, camera);
    const sceneCalls = renderer.info.render.calls;
    renderer.setRenderTarget(null);
    renderer.render(this.quadScene, this.quadCamera);
    return sceneCalls;
  }

  dispose(): void {
    this.rt.dispose();
    this.quadGeo.dispose();
    this.quadMat.dispose();
  }
}
