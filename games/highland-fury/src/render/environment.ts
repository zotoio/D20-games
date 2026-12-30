import { SeededRng } from "@demos/core";
import * as THREE from "three";
import { RULES } from "../content/rules.ts";
import { terrainHeight, terrainZoneWeights } from "../world/terrain.ts";
import { applyWoolFresnelRim } from "./optional-assets.ts";
import {
  createCoastalSkyTexture,
  createContactAoTexture,
  createTeacupPatternTexture,
  createTerrainBumpTexture,
  createTerrainDetailTexture,
  createTerrainNormalTexture,
  createWoolBumpTexture,
  createWoolNormalTexture,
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
    scene.environmentIntensity = 0.84;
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

  // Tactile photographic Munsell-harmonised needle-felted diorama terrain palette!
  const colTurf = new THREE.Color(0x527536); // rich lush felted Scottish pasture green
  const colTurfDeep = new THREE.Color(0x314e22); // deeply shadowed moss nook
  const colHeather = new THREE.Color(0x9b7958); // warm Scottish heather & straw
  const colSand = new THREE.Color(0xdcc498); // warm sunlit golden-oat coastal sand
  const colWetSand = new THREE.Color(0x6d5b44); // rich damp dark tide-line sand
  const colSoil = new THREE.Color(0x5d4935); // rich damp croft earth & worn coastal lane
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) + centerZ;
    const y = terrainHeight(x, z);
    pos.setXYZ(i, x, y, z);

    const w = terrainZoneWeights(x, z);
    const mottle =
      0.5 +
      0.26 * Math.sin(x * 0.43 + z * 0.37) +
      0.16 * Math.cos(x * 0.91 - z * 0.77) +
      0.08 * Math.sin(x * 1.9 + z * 2.1);

    // Rich moss & peat micro-variation across croft & pasture
    const turfR = colTurf.r * (0.7 + mottle * 0.3) + colTurfDeep.r * (0.3 - mottle * 0.3);
    const turfG = colTurf.g * (0.7 + mottle * 0.3) + colTurfDeep.g * (0.3 - mottle * 0.3);
    const turfB = colTurf.b * (0.7 + mottle * 0.3) + colTurfDeep.b * (0.3 - mottle * 0.3);
    const soilMottle = 0.86 + mottle * 0.28;

    c.setRGB(
      turfR * w.turf + colHeather.r * w.heather + colSand.r * w.sand + colWetSand.r * w.wetSand + colSoil.r * soilMottle * w.soil,
      turfG * w.turf + colHeather.g * w.heather + colSand.g * w.sand + colWetSand.g * w.wetSand + colSoil.g * soilMottle * w.soil,
      turfB * w.turf + colHeather.b * w.heather + colSand.b * w.sand + colWetSand.b * w.wetSand + colSoil.b * soilMottle * w.soil,
    );

    // Organic grounded ambient occlusion in hollows & dips for true miniature diorama depth
    const ao = 0.9 + Math.min(0.12, Math.max(-0.08, y * 0.065));
    colors[i * 3] = Math.min(1, c.r * ao);
    colors[i * 3 + 1] = Math.min(1, c.g * ao);
    colors[i * 3 + 2] = Math.min(1, c.b * ao);
  }

  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture(seed + 101, 24);
  const bumpTex = createTerrainBumpTexture(seed + 107, 24);
  const normalTex = createTerrainNormalTexture(seed + 113, 24);
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    map: detailTex,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    bumpMap: bumpTex,
    bumpScale: 0.055,
    roughness: 0.96,
    metalness: 0.0,
    sheen: 0.78,
    sheenRoughness: 0.86,
    sheenColor: new THREE.Color(0xb8c98e),
  });

  owned.push(geo, detailTex, bumpTex, normalTex, mat);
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

        // Subtle multi-octave capillary ripple normal approximation for coastal sky Fresnel & warm golden sun shimmer
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float n1 = noise(vec2(vWorldPos.x * 0.95 + t * 0.42, vWorldPos.z * 1.25 - t * 1.15));
        float n2 = noise(vec2(vWorldPos.x * 2.4 - t * 0.55, vWorldPos.z * 2.8 - t * 1.7));
        float n3 = noise(vec2(vWorldPos.x * 5.2 + t * 0.85, vWorldPos.z * 5.6 - t * 2.4));
        vec3 normal = normalize(vec3((n1 - 0.5) * 0.24 + (n3 - 0.5) * 0.14, 1.0, (n2 - 0.5) * 0.28 + (n3 - 0.5) * 0.12));

        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
        waterCol = mix(waterCol, skyCol, fresnel * 0.42);

        vec3 halfDir = normalize(uSunDir + viewDir);
        float sunGlint = pow(max(dot(normal, halfDir), 0.0), 38.0) * 0.62 + pow(max(dot(normal, halfDir), 0.0), 9.0) * 0.12;
        waterCol += vec3(1.0, 0.92, 0.74) * sunGlint;

        // Animated lacy cellular shoreline surf foam & secondary breaking roller crests!
        float lace = noise(vec2(vWorldPos.x * 1.85, vWorldPos.z * 1.65 - t * 1.85)) * 0.65
                   + noise(vec2(vWorldPos.x * 4.2 - t * 0.6, vWorldPos.z * 3.8 - t * 2.2)) * 0.35;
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
    // Low, distant misty Scottish skerries & sea-stacks far beyond the beach horizon
    // so wide coastal sweeps stay 100% open and unobstructed on left & right frame edges.
    { x: -78, z: 58, rx: 22, h: 5.2, rz: 14, rotY: 0.35 },
    { x: 82, z: 60, rx: 24, h: 5.6, rz: 15, rotY: -0.4 },
    { x: -108, z: 76, rx: 28, h: 7.4, rz: 18, rotY: 0.2 },
    { x: 112, z: 78, rx: 26, h: 7.0, rz: 18, rotY: -0.25 },
  ];

  const colRock = new THREE.Color(0x6e7d82);
  const colRockDark = new THREE.Color(0x57656b);
  const colCap = new THREE.Color(0x6d7f63);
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

/** Creates a delicate 5-petal radial coastal wildflower blossom geometry (zero flat boxes/spheres). */
function createWildflowerGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const petals = 5;
  for (let p = 0; p < petals; p++) {
    const a0 = (p / petals) * Math.PI * 2;
    const aMid = a0 + Math.PI / petals;
    const a1 = ((p + 1) / petals) * Math.PI * 2;
    const rOuter = 0.068;
    const rMid = 0.044;
    const lift = 0.014;
    positions.push(
      0, 0.004, 0,
      Math.cos(a0) * rMid, lift * 0.7, Math.sin(a0) * rMid,
      Math.cos(aMid) * rOuter, lift, Math.sin(aMid) * rOuter,
      0, 0.004, 0,
      Math.cos(aMid) * rOuter, lift, Math.sin(aMid) * rOuter,
      Math.cos(a1) * rMid, lift * 0.7, Math.sin(a1) * rMid,
    );
    for (let k = 0; k < 6; k++) normals.push(0, 1, 0);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

/**
 * High-density instanced 3D miniature coastal diorama ground dressing (`org1.jpg`):
 * - 2,100 curved multi-blade swaying coastal grass & marram reed tufts with grounded root-to-tip AO
 * - 240 velvety normal-mapped felted moss cushions around pasture edges, huts & croft
 * - 320 delicate 5-petal miniature buttercups & coastal daisies tucked into the turf
 * - 440 smooth water-worn rounded beach pebbles & stones along the beach, tide line, and croft path
 */
export function buildInstancedCoastalFoliage(
  scene: THREE.Scene,
  seed: number,
  owned: { dispose(): void }[],
  density = 1,
  grassFadeEnd = 120,
): FoliageHandle {
  const rng = new SeededRng(seed + 887);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // 1. Swaying 3D Curved Coastal Grass & Dry Marram Reed Tufts (1 draw call, grounded root AO + distance fade!)
  const windUniforms = {
    uWindTime: { value: 0 },
    uWindAmp: { value: 1 },
  };
  const tuftGeo = createGrassTuftGeometry();
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  tuftMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniforms.uWindTime;
    shader.uniforms.uWindAmp = windUniforms.uWindAmp;
    shader.uniforms.uFadeEnd = { value: grassFadeEnd };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uWindTime;
        uniform float uWindAmp;
        uniform float uFadeEnd;
        varying float vRootAo;`,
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
        vRootAo = mix(0.48, 1.12, smoothstep(0.0, 0.85, tipWeight));
        float distFade = 1.0 - smoothstep(uFadeEnd * 0.62, uFadeEnd, length(instPos.xz - cameraPosition.xz));
        transformed *= distFade;
        float gust = sin(uWindTime * 2.1 + instPos.x * 0.42 + instPos.z * 0.35) * 0.088 * uWindAmp;
        float flutter = cos(uWindTime * 3.8 + instPos.x * 0.9 - instPos.z * 0.7) * 0.026 * uWindAmp;
        transformed.x += (gust + flutter) * tipWeight * tipWeight;
        transformed.z += (gust * 0.45) * tipWeight * tipWeight;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying float vRootAo;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        diffuseColor.rgb *= vRootAo;`,
      );
  };
  owned.push(tuftGeo, tuftMat);

  const safeDensity = Math.max(0.15, Math.min(1, density));
  const grassCount = Math.round(2800 * safeDensity);
  const grassMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, grassCount);
  grassMesh.castShadow = false;
  grassMesh.receiveShadow = true;

  const grassGreens = [0x4c702d, 0x628538, 0x3f5e26, 0x768a3e];
  const dryStraws = [0xb69c5d, 0xa28b4d, 0xc8af70, 0x8e7c44];
  let gIdx = 0;

  for (let i = 0; i < grassCount * 2 && gIdx < grassCount; i++) {
    const zoneRoll = rng.next();
    let x: number;
    let z: number;
    if (zoneRoll < 0.34) {
      // Croft perimeter & rich lush hillside behind croft
      x = rng.range(-22.0, 22.0);
      z = rng.range(-44.0, -25.8);
      if (Math.abs(x) < 2.6 && z > -34.2 && z < -31.5 && rng.next() < 0.45) continue;
    } else if (zoneRoll < 0.46) {
      // Coastal lane mossy banks
      const side = rng.next() < 0.5 ? -1 : 1;
      x = side * rng.range(3.2, 18.0);
      z = rng.range(-27.0, -14.0);
    } else if (zoneRoll < 0.8) {
      // Rolling coastal pasture meadow
      x = rng.range(-23.5, 23.5);
      z = rng.range(-14.2, 4.2);
      if (Math.hypot(x - RULES.centralX, z - RULES.centralZ) < RULES.centralRadius + 0.42) continue;
    } else {
      // Sandy dune marram-grass fringe
      x = rng.range(-21.5, 21.5);
      z = rng.range(2.8, 7.8);
    }

    const y = terrainHeight(x, z);
    const isDry = z > 2.2 || (Math.abs(x) > 17.5 && rng.next() < 0.5) || rng.next() < 0.28;
    const scale = isDry ? rng.range(0.88, 1.82) : rng.range(0.68, 1.52);

    dummy.position.set(x, y - 0.03, z);
    dummy.rotation.set(rng.range(-0.09, 0.09), rng.range(0, Math.PI * 2), rng.range(-0.09, 0.09));
    dummy.scale.set(scale * rng.range(0.85, 1.28), scale, scale * rng.range(0.85, 1.28));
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

  // 2. Sculpted Velvety Organic Wool-Felt Moss Cushions (`org1.jpg` panel 1 foreground!)
  const mossGeo = new THREE.SphereGeometry(0.3, 12, 9);
  const mossPos = mossGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < mossPos.count; i++) {
    const vx = mossPos.getX(i);
    const vy = mossPos.getY(i);
    const vz = mossPos.getZ(i);
    const lump =
      1 +
      0.18 * Math.sin(vx * 14 + vy * 12) * Math.cos(vz * 13 - vx * 9) +
      0.08 * Math.cos(vx * 24 + vz * 22);
    // Flatten underside softly so cushions hug the earth naturally
    const fy = vy < 0 ? vy * 0.35 : vy;
    mossPos.setXYZ(i, vx * lump, fy * lump, vz * lump);
  }
  mossGeo.computeVertexNormals();
  const mossBumpTex = createWoolBumpTexture(seed + 899);
  const mossNormalTex = createWoolNormalTexture(seed + 907, 2);
  const mossMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    normalMap: mossNormalTex,
    normalScale: new THREE.Vector2(0.95, 0.95),
    bumpMap: mossBumpTex,
    bumpScale: 0.055,
    roughness: 0.97,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.76,
    sheenColor: new THREE.Color(0xb2cc70),
  });
  applyWoolFresnelRim(mossMat, 0xa8c868, 0.42, 2.5);
  owned.push(mossGeo, mossBumpTex, mossNormalTex, mossMat);

  const mossCount = Math.round(240 * safeDensity);
  const mossMesh = new THREE.InstancedMesh(mossGeo, mossMat, mossCount);
  mossMesh.receiveShadow = true;
  mossMesh.castShadow = safeDensity >= 0.7;
  const mossCols = [0x374c1f, 0x455a27, 0x2e411a, 0x52612b];
  let mIdx = 0;

  for (let i = 0; i < mossCount * 2 && mIdx < mossCount; i++) {
    const inCroft = rng.next() < 0.3;
    const x = inCroft ? rng.range(-16.0, 16.0) : rng.range(-21.0, 21.0);
    const z = inCroft ? rng.range(-38.5, -27.2) : rng.range(-24.0, 3.8);
    if (Math.hypot(x - RULES.centralX, z - RULES.centralZ) < RULES.centralRadius + 0.55) continue;

    const y = terrainHeight(x, z);
    const sx = rng.range(0.65, 1.75);
    const sy = rng.range(0.28, 0.58);
    const sz = rng.range(0.65, 1.65);
    dummy.position.set(x, y + sy * 0.02, z);
    dummy.rotation.set(rng.range(-0.08, 0.08), rng.range(0, Math.PI * 2), rng.range(-0.08, 0.08));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mossMesh.setMatrixAt(mIdx, dummy.matrix);
    col.setHex(mossCols[Math.floor(rng.next() * mossCols.length)]!);
    col.offsetHSL(0, rng.range(-0.04, 0.04), rng.range(-0.05, 0.05));
    mossMesh.setColorAt(mIdx, col);
    mIdx++;
  }
  mossMesh.count = mIdx;
  mossMesh.instanceMatrix.needsUpdate = true;
  if (mossMesh.instanceColor) mossMesh.instanceColor.needsUpdate = true;
  scene.add(mossMesh);

  // 3. Delicate 5-Petal Miniature Coastal Wildflowers (buttercups, white daisies & sea thrift like `org1.jpg`!)
  const flowerGeo = createWildflowerGeometry();
  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  owned.push(flowerGeo, flowerMat);

  const flowerCount = Math.round(320 * safeDensity);
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCount);
  let fIdx = 0;
  for (let i = 0; i < flowerCount * 2 && fIdx < flowerCount; i++) {
    const inCroft = rng.next() < 0.28;
    const x = inCroft ? rng.range(-14.0, 14.0) : rng.range(-18.5, 18.5);
    const z = inCroft ? rng.range(-37.8, -27.5) : rng.range(-14.0, 3.8);
    const y = terrainHeight(x, z);
    const s = rng.range(0.75, 1.45);
    dummy.position.set(x, y + rng.range(0.06, 0.2), z);
    dummy.rotation.set(rng.range(-0.22, 0.22), rng.range(0, Math.PI * 2), rng.range(-0.22, 0.22));
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(fIdx, dummy.matrix);

    // 52% soft cream coastal daisies, 38% warm buttercups, 10% Hebridean heather pink
    const r = rng.next();
    col.setHex(r < 0.52 ? 0xf6f2e2 : r < 0.9 ? 0xebcb4d : 0xd8919e);
    flowerMesh.setColorAt(fIdx, col);
    fIdx++;
  }
  flowerMesh.count = fIdx;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  scene.add(flowerMesh);

  // 4. Smooth Water-Worn Beach Pebbles & Coastal Stones (`org1.jpg` panel 4!)
  const pebbleGeo = new THREE.SphereGeometry(0.14, 9, 7);
  const pebPos = pebbleGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pebPos.count; i++) {
    const vx = pebPos.getX(i);
    const vy = pebPos.getY(i);
    const vz = pebPos.getZ(i);
    const wobble = 1 + 0.1 * Math.sin(vx * 18 + vz * 15);
    pebPos.setXYZ(i, vx * wobble, vy * 0.62, vz * wobble);
  }
  pebbleGeo.computeVertexNormals();
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.04,
  });
  owned.push(pebbleGeo, pebbleMat);

  const pebbleCount = Math.round(440 * safeDensity);
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleMesh.receiveShadow = true;
  pebbleMesh.castShadow = safeDensity >= 0.7;
  const pebbleCols = [0x6e6c66, 0x8b8275, 0x575b5c, 0xa89b84, 0x4b4c47, 0x7e6b58];
  let pIdx = 0;

  for (let i = 0; i < pebbleCount; i++) {
    const onBeach = rng.next() < 0.72;
    const x = onBeach ? rng.range(-21.0, 21.0) : rng.range(-8.0, 8.0);
    const z = onBeach ? rng.range(3.2, 13.0) : rng.range(-36.5, -14.0);
    const y = terrainHeight(x, z);
    const sx = rng.range(0.45, 2.15);
    const sy = rng.range(0.35, 0.92);
    const sz = rng.range(0.45, 1.9);
    dummy.position.set(x, y + sy * 0.025, z);
    dummy.rotation.set(rng.range(-0.22, 0.22), rng.range(0, Math.PI * 2), rng.range(-0.22, 0.22));
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(pIdx, dummy.matrix);
    col.setHex(pebbleCols[Math.floor(rng.next() * pebbleCols.length)]!);
    // Damp darker stones right along the wet tide line!
    const wetDarken = z > 8.8 ? -0.1 : 0;
    col.offsetHSL(0, 0, rng.range(-0.06, 0.06) + wetDarken);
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

  // Stone foundation plinth + soft radial ground contact AO skirt so the hut sits deeply rooted!
  const plinth = new THREE.Mesh(keep(new THREE.BoxGeometry(width + 0.28, 0.44, depth + 0.28)), stoneMat);
  plinth.position.y = 0.06;
  plinth.receiveShadow = true;
  plinth.castShadow = true;
  hut.add(plinth);

  const aoTex = keep(createContactAoTexture());
  const aoSkirt = new THREE.Mesh(
    keep(new THREE.PlaneGeometry(width + 2.4, depth + 2.4)),
    keep(new THREE.MeshBasicMaterial({ map: aoTex, transparent: true, opacity: 0.75, depthWrite: false })),
  );
  aoSkirt.rotation.x = -Math.PI * 0.5;
  aoSkirt.position.y = 0.04;
  hut.add(aoSkirt);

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
  const mullionV = new THREE.Mesh(keep(new THREE.BoxGeometry(0.06, 0.58, 0.17)), driftMat);
  mullionV.position.set(width * 0.28, 0.24 + wallH * 0.54, depth * 0.5 + 0.05);
  const mullionH = new THREE.Mesh(keep(new THREE.BoxGeometry(0.62, 0.06, 0.17)), driftMat);
  mullionH.position.set(width * 0.28, 0.24 + wallH * 0.54, depth * 0.5 + 0.05);
  hut.add(winFrame, winGlass, mullionV, mullionH);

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
  private rtScale: number;

  constructor(width: number, height: number, liteMode = false) {
    this.rtScale = liteMode ? 0.65 : 1.0;
    const w = Math.max(2, Math.floor(width * this.rtScale));
    const h = Math.max(2, Math.floor(height * this.rtScale));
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
        uBandHalfWidth: { value: 0.18 },
        uLite: { value: liteMode ? 1.0 : 0.0 },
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
        uniform float uBandHalfWidth;
        uniform float uLite;
        varying vec2 vUv;

        void main() {
          // Authentic 12-tap golden-angle circular macro tilt-shift bokeh on desktop;
          // lighter 4-tap diorama tilt-shift on mobile so the signature look stays intact.
          float distFromFocus = abs(vUv.y - uFocusY);
          float bandOuter = min(0.58, uBandHalfWidth + 0.27);
          float coc = smoothstep(uBandHalfWidth, bandOuter, distFromFocus) * uBlurStrength;

          vec4 col;
          if (coc < 0.03) {
            col = texture2D(tDiffuse, vUv);
          } else if (uLite > 0.5) {
            vec2 off = uTexel * coc * 1.1;
            col = texture2D(tDiffuse, vUv) * 0.28;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.3,  off.y * 0.9)) * 0.18;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.3,  off.y * 0.9)) * 0.18;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.3, -off.y * 0.9)) * 0.18;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.3, -off.y * 0.9)) * 0.18;
          } else {
            vec2 off = uTexel * coc;
            col = texture2D(tDiffuse, vUv) * 0.16;
            // Inner bokeh ring (6 taps)
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.25,  off.y * 0.72)) * 0.076;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.25,  off.y * 0.72)) * 0.076;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.25, -off.y * 0.72)) * 0.076;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.25, -off.y * 0.72)) * 0.076;
            col += texture2D(tDiffuse, vUv + vec2( 0.0,  off.y * 1.45)) * 0.076;
            col += texture2D(tDiffuse, vUv + vec2( 0.0, -off.y * 1.45)) * 0.076;
            // Outer circular miniature bokeh ring (6 taps)
            col += texture2D(tDiffuse, vUv + vec2( off.x * 2.65,  0.0)) * 0.064;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 2.65,  0.0)) * 0.064;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.6,  off.y * 2.45)) * 0.064;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.6,  off.y * 2.45)) * 0.064;
            col += texture2D(tDiffuse, vUv + vec2( off.x * 1.6, -off.y * 2.45)) * 0.064;
            col += texture2D(tDiffuse, vUv + vec2(-off.x * 1.6, -off.y * 2.45)) * 0.064;
          }

          // Subtle photographic filmic S-curve micro-contrast & warm golden-hour macro lens vignette
          vec3 graded = col.rgb;
          graded = mix(graded, graded * graded * (3.0 - 2.0 * graded), 0.14);
          vec2 centred = vUv - vec2(0.5);
          float vig = 1.0 - dot(centred, centred) * 0.24;
          graded *= clamp(vig, 0.82, 1.0);
          gl_FragColor = vec4(graded, col.a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const quad = new THREE.Mesh(this.quadGeo, this.quadMat);
    this.quadScene.add(quad);
  }

  get targetWidth(): number {
    return this.rt.width;
  }

  get targetHeight(): number {
    return this.rt.height;
  }

  resize(width: number, height: number): void {
    const w = Math.max(2, Math.floor(width * this.rtScale));
    const h = Math.max(2, Math.floor(height * this.rtScale));
    this.rt.setSize(w, h);
    this.texelSize.set(1 / w, 1 / h);
  }

  /** Mobile tilt-shift uses a smaller target and the lite shader path. */
  setLite(on: boolean): void {
    this.rtScale = on ? 0.65 : 1.0;
    this.quadMat.uniforms.uLite!.value = on ? 1.0 : 0.0;
  }

  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    enabled: boolean,
    focusY = 0.46,
    blurStrength = 1.55,
    bandHalfWidth = 0.18,
  ): number {
    if (!enabled) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return renderer.info.render.calls;
    }
    this.quadMat.uniforms.uFocusY!.value = focusY;
    this.quadMat.uniforms.uBlurStrength!.value = blurStrength;
    this.quadMat.uniforms.uBandHalfWidth!.value = bandHalfWidth;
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

/** Rebuilds the drawing buffer after a pixel-ratio change and sizes the tilt-shift target to match. */
export function syncTiltShiftToDrawingBuffer(
  renderer: {
    getPixelRatio(): number;
    setPixelRatio(value: number): void;
    getSize(target: THREE.Vector2): THREE.Vector2;
    setSize(width: number, height: number, updateStyle?: boolean): void;
    getDrawingBufferSize(target: THREE.Vector2): THREE.Vector2;
  },
  tiltShift: { resize(width: number, height: number): void } | null,
  pixelRatio: number,
): { width: number; height: number } {
  const size = renderer.getSize(new THREE.Vector2());
  if (renderer.getPixelRatio() !== pixelRatio) {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(size.x, size.y, false);
  }
  const buf = renderer.getDrawingBufferSize(new THREE.Vector2());
  const width = buf.x || size.x;
  const height = buf.y || size.y;
  tiltShift?.resize(width, height);
  return { width, height };
}

export interface DriftingCloudEntry {
  readonly group: THREE.Group;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly speed: number;
  readonly phase: number;
}

/**
 * Builds 10 surreal sheep-shaped needle-felted wool clouds drifting gently over the Highland coast!
 * Warm backlit wool Fresnel sheen makes them look like hanging macro craft puppets in the sky.
 */
export function buildDriftingWoolClouds(
  scene: THREE.Scene,
  seed: number,
  owned: { dispose(): void }[],
  cloudCount = 10,
): DriftingCloudEntry[] {
  const rng = new SeededRng(seed + 1777);
  const bumpTex = createWoolBumpTexture(seed + 1781);
  const normalTex = createWoolNormalTexture(seed + 1783, 2);
  const cloudMat = new THREE.MeshPhysicalMaterial({
    color: 0xfbf4e8,
    normalMap: normalTex,
    normalScale: new THREE.Vector2(0.8, 0.8),
    bumpMap: bumpTex,
    bumpScale: 0.045,
    roughness: 0.97,
    metalness: 0.0,
    sheen: 1.0,
    sheenRoughness: 0.78,
    sheenColor: new THREE.Color(0xfff1d4),
  });
  applyWoolFresnelRim(cloudMat, 0xffebd0, 0.62, 2.0);
  const lobeGeo = new THREE.IcosahedronGeometry(1.15, 1);
  const faceMat = new THREE.MeshPhysicalMaterial({
    color: 0xf3e2c8,
    roughness: 0.94,
    metalness: 0,
    sheen: 0.9,
    sheenColor: new THREE.Color(0xfff4e4),
  });
  const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x1c1612, roughness: 0.28, clearcoat: 0.7 });
  const faceGeo = new THREE.SphereGeometry(0.72, 12, 10);
  const earGeo = new THREE.SphereGeometry(0.28, 8, 6);
  const eyeGeo = new THREE.SphereGeometry(0.12, 8, 6);
  const hoofGeo = new THREE.CapsuleGeometry(0.11, 0.34, 3, 6);
  owned.push(bumpTex, normalTex, cloudMat, lobeGeo, faceMat, eyeMat, faceGeo, earGeo, eyeGeo, hoofGeo);

  const entries: DriftingCloudEntry[] = [];
  for (let i = 0; i < Math.max(1, Math.min(10, cloudCount)); i++) {
    const grp = new THREE.Group();
    const lobes = 4 + (i % 3);
    for (let l = 0; l < lobes; l++) {
      const m = new THREE.Mesh(lobeGeo, cloudMat);
      const ang = (l / lobes) * Math.PI * 2;
      const rx = l === 0 ? 0 : Math.cos(ang) * rng.range(1.1, 2.2);
      const rz = l === 0 ? 0 : Math.sin(ang) * rng.range(0.5, 1.0);
      const ry = l === 0 ? 0.35 : rng.range(-0.2, 0.45);
      m.position.set(rx, ry, rz);
      m.scale.set(rng.range(0.95, 1.55), rng.range(0.62, 1.05), rng.range(0.85, 1.25));
      grp.add(m);
    }
    // Sheep-cloud faces on both ends, floppy ears, and dangling knit hooves so any camera angle reads surreal.
    for (const faceZ of [-1.55, 1.55]) {
      const face = new THREE.Mesh(faceGeo, faceMat);
      face.position.set(0, 0.02, faceZ);
      face.scale.set(1.05, 0.95, 0.9);
      grp.add(face);
      const tuft = new THREE.Mesh(faceGeo, cloudMat);
      tuft.position.set(0, 0.48, faceZ * 0.78);
      tuft.scale.set(0.78, 0.58, 0.66);
      grp.add(tuft);
      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(earGeo, faceMat);
        ear.position.set(side * 0.62, 0.16, faceZ);
        ear.scale.set(0.72, 1.2, 0.48);
        ear.rotation.z = side * 0.62;
        grp.add(ear);
        const eye = new THREE.Mesh(eyeGeo, eyeMat);
        eye.position.set(side * 0.22, 0.06, faceZ + Math.sign(faceZ) * 0.52);
        grp.add(eye);
      }
    }
    for (let h = 0; h < 4; h++) {
      const hoof = new THREE.Mesh(hoofGeo, faceMat);
      hoof.position.set((h < 2 ? -1 : 1) * 0.55, -1.05, h % 2 === 0 ? -0.45 : 0.55);
      grp.add(hoof);
    }
    const baseX = -38 + i * 8.4 + rng.range(-2.5, 2.5);
    const baseY = rng.range(11.5, 17.5);
    const baseZ = rng.range(-36, 26);
    const s = rng.range(0.85, 1.45);
    grp.scale.setScalar(s);
    grp.position.set(baseX, baseY, baseZ);
    scene.add(grp);
    entries.push({
      group: grp,
      baseX,
      baseY,
      baseZ,
      speed: rng.range(0.35, 0.85),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  return entries;
}

export interface TeacupLighthouseHandle {
  readonly root: THREE.Group;
  readonly beamPivot: THREE.Group;
  readonly steamPuffs: readonly THREE.Mesh[];
}

/**
 * Show-stopping surrealist Scottish coastal landmark bobbing in the misty sea:
 * A giant pastel-blue needle-felted teacup & saucer cradling a striped miniature lighthouse
 * with a rotating golden beacon beam and rising wool-steam puffs!
 */
export function buildFloatingTeacupLighthouse(
  scene: THREE.Scene,
  seed: number,
  owned: { dispose(): void }[],
): TeacupLighthouseHandle {
  const keep = <T extends { dispose(): void }>(item: T): T => {
    owned.push(item);
    return item;
  };
  const root = new THREE.Group();
  // Floating giant pastel-blue teacup lighthouse framed cleanly on the right sea horizon!
  root.position.set(15.5, 0.1, 24.0);

  const cupTex = keep(createTeacupPatternTexture());
  const woolNormal = keep(createWoolNormalTexture(seed + 1889, 2));
  const cupMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: cupTex,
      normalMap: woolNormal,
      normalScale: new THREE.Vector2(0.5, 0.5),
      roughness: 0.92,
      metalness: 0.0,
      sheen: 0.95,
      sheenRoughness: 0.78,
      sheenColor: new THREE.Color(0xeef7fc),
    }),
  );
  applyWoolFresnelRim(cupMat, 0xd8eef7, 0.58, 2.2);

  // Saucer floating right on the sea surface
  const saucer = new THREE.Mesh(keep(new THREE.CylinderGeometry(2.9, 1.9, 0.42, 24)), cupMat);
  saucer.position.y = 0.08;
  saucer.castShadow = true;
  saucer.receiveShadow = true;
  root.add(saucer);

  // Giant wool teacup body
  const cup = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.95, 1.38, 2.1, 24)), cupMat);
  cup.position.y = 1.15;
  cup.castShadow = true;
  cup.receiveShadow = true;
  root.add(cup);

  // Curved felt handle
  const handle = new THREE.Mesh(keep(new THREE.TorusGeometry(0.72, 0.19, 10, 18, Math.PI * 1.25)), cupMat);
  handle.position.set(1.9, 1.18, 0);
  handle.rotation.z = -Math.PI * 0.62;
  handle.castShadow = true;
  root.add(handle);

  // Warm tea-foam ring inside the cup rim
  const teaMat = keep(new THREE.MeshPhysicalMaterial({ color: 0x6b4228, roughness: 0.25, clearcoat: 0.8 }));
  const teaSurface = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.78, 1.78, 0.08, 22)), teaMat);
  teaSurface.position.y = 2.08;
  root.add(teaSurface);

  // Miniature striped lighthouse tower rising from inside the teacup!
  const creamMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xf4eee0, roughness: 0.94, sheen: 0.9, sheenColor: new THREE.Color(0xffffff) }));
  const redMat = keep(new THREE.MeshPhysicalMaterial({ color: 0xb84234, roughness: 0.92, sheen: 0.9, sheenColor: new THREE.Color(0xffc9bf) }));
  const brassMat = keep(new THREE.MeshStandardMaterial({ color: 0xd9b355, roughness: 0.36, metalness: 0.8 }));

  for (let s = 0; s < 3; s++) {
    const seg = new THREE.Mesh(
      keep(new THREE.CylinderGeometry(0.58 - s * 0.08, 0.66 - s * 0.08, 0.82, 16)),
      s % 2 === 0 ? creamMat : redMat,
    );
    seg.position.y = 2.42 + s * 0.8;
    seg.castShadow = true;
    root.add(seg);
  }
  const gallery = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.52, 0.48, 0.14, 16)), brassMat);
  gallery.position.y = 4.46;
  root.add(gallery);

  const lanternGlowMat = keep(
    new THREE.MeshBasicMaterial({ color: 0xffe896 }),
  );
  const lantern = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.32, 0.32, 0.56, 12)), lanternGlowMat);
  lantern.position.y = 4.82;
  root.add(lantern);

  const roof = new THREE.Mesh(keep(new THREE.ConeGeometry(0.46, 0.58, 14)), redMat);
  roof.position.y = 5.36;
  root.add(roof);

  // Rotating golden light beam cones
  const beamPivot = new THREE.Group();
  beamPivot.position.y = 4.82;
  const beamGeo = keep(new THREE.ConeGeometry(1.15, 7.2, 14, 1, true));
  beamGeo.rotateZ(Math.PI * 0.5);
  beamGeo.translate(3.8, 0, 0);
  const beamMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xffeba8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const beamA = new THREE.Mesh(beamGeo, beamMat);
  const beamB = new THREE.Mesh(beamGeo, beamMat);
  beamB.rotation.y = Math.PI;
  beamPivot.add(beamA, beamB);
  root.add(beamPivot);

  // Floating felt wool-steam puffs rising from the warm teacup!
  const steamGeo = keep(new THREE.IcosahedronGeometry(0.32, 1));
  const steamMat = keep(
    new THREE.MeshPhysicalMaterial({
      color: 0xfbf5ea,
      roughness: 0.96,
      sheen: 1.0,
      transparent: true,
      opacity: 0.72,
    }),
  );
  const steamPuffs: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const sp = new THREE.Mesh(steamGeo, steamMat);
    sp.position.set(Math.cos(i * 1.6) * 0.85, 2.3 + i * 0.55, Math.sin(i * 1.6) * 0.85);
    root.add(sp);
    steamPuffs.push(sp);
  }

  scene.add(root);
  return { root, beamPivot, steamPuffs };
}
