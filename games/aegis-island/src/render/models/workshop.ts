import * as THREE from "three";
import { createContactShadowMaterial, createContactShadowMesh, type SkinnedInstance } from "@demos/render";
import { Kit } from "../kit.ts";
import { shared, type MaterialLibrary } from "../materials.ts";
import { PAL } from "../palette.ts";

/** A rig is a group plus named joints the game animates. Forward is -z, matching yaw 0. */
export interface Rig {
  root: THREE.Group;
  joints: Record<string, THREE.Object3D>;
  /** Meshes that swap to the hit-flash material. */
  skin: THREE.Mesh[];
  eyes: THREE.Mesh[];
  /** Optional Blender SkinnedMesh + AnimationMixer rig (when GLB asset is loaded). */
  skinned?: SkinnedInstance;
  /** Optional LOD1 SkinnedMesh swapped in when far from the camera. */
  skinnedLod1?: SkinnedInstance;
}

const hdr = (hex: number, k: number) => {
  const m = new THREE.MeshBasicMaterial({ color: hex });
  m.color.multiplyScalar(k);
  return m;
};

/** Soft volumetric cone shader (headlight beams, drone scan cones, thruster plumes, relay sky-beams). */
function coneMaterial(color: number, intensity: number, pulse = 0, speed = 0, rimPow = 1.65): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color(color).multiplyScalar(intensity) },
      uPulse: { value: pulse },
      uSpeed: { value: speed },
      uRim: { value: rimPow },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        vWNorm = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uPulse;
      uniform float uSpeed;
      uniform float uRim;
      varying vec2 vUv;
      varying vec3 vWPos;
      varying vec3 vWNorm;
      void main() {
        vec3 viewDir = normalize(cameraPosition - vWPos);
        float edge = pow(abs(dot(normalize(vWNorm), viewDir)), uRim);
        // Cylinder UV.y runs 0 at bottom (far/open end) to 1 at top (emitter apex).
        float axial = smoothstep(0.0, 0.35, vUv.y) * (1.0 - smoothstep(0.84, 1.0, vUv.y));
        float wave = 1.0;
        if (uPulse > 0.001) {
          float ring = 0.5 + 0.5 * sin(vUv.y * 18.0 - uTime * uSpeed);
          wave = mix(1.0, 0.55 + 0.9 * pow(ring, 3.0), uPulse);
        }
        float a = edge * axial * wave;
        if (a < 0.002) discard;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
}

/** Animated holographic terminal screen shader with scrolling scanlines and telemetry bars. */
function holoScreenMaterial(color: number, intensity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: shared.uTime,
      uColor: { value: new THREE.Color(color).multiplyScalar(intensity) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float scan = 0.72 + 0.28 * sin(vUv.y * 95.0 - uTime * 8.0);
        float sweep = smoothstep(0.18, 0.0, abs(fract(vUv.y - uTime * 0.22) - 0.5));
        float row = floor(vUv.y * 8.0);
        float barLen = 0.32 + 0.58 * fract(sin(row * 17.3 + floor(uTime * 1.4) * 0.7) * 437.5);
        float text = step(0.08, vUv.x) * step(vUv.x, barLen) * step(0.32, fract(vUv.y * 8.0)) * step(fract(vUv.y * 8.0), 0.74);
        float border = max(step(vUv.x, 0.04) + step(0.96, vUv.x), step(vUv.y, 0.05) + step(0.95, vUv.y));
        float lum = clamp(0.18 + text * 0.75 + border * 0.85 + sweep * 0.35, 0.0, 1.5) * scan;
        gl_FragColor = vec4(uColor * lum, clamp(lum * 0.85, 0.12, 0.95));
      }`,
  });
}

/** The materials and the parts cache every model is built from. Each part is built once and shared by all copies. */
export class Workshop {
  readonly hard: THREE.MeshStandardMaterial;
  readonly gun: THREE.MeshPhysicalMaterial;
  /** Day-1 first-person gun and glove materials. World guns keep the later PBR set. */
  readonly day1Gun: THREE.MeshStandardMaterial;
  readonly day1Cloth: THREE.MeshStandardMaterial;
  readonly day1Glass: THREE.MeshStandardMaterial;
  readonly chrome: THREE.MeshPhysicalMaterial;
  readonly paint: THREE.MeshPhysicalMaterial;
  readonly armor: THREE.MeshPhysicalMaterial;
  readonly carbon: THREE.MeshPhysicalMaterial;
  readonly cloth: THREE.MeshPhysicalMaterial;
  readonly rubber: THREE.MeshStandardMaterial;
  readonly leather: THREE.MeshPhysicalMaterial;
  readonly skinMat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.62,
    metalness: 0.0,
    sheen: 0.24,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(0xeec8b0),
    envMapIntensity: 0.65,
  });
  readonly pane = new THREE.MeshPhysicalMaterial({
    color: 0xa6cad0,
    roughness: 0.03,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.52,
    reflectivity: 1.0,
    envMapIntensity: 2.5,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  readonly holoLens = new THREE.MeshPhysicalMaterial({
    color: 0x4ae8d2,
    roughness: 0.02,
    metalness: 0.14,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    ior: 1.56,
    reflectivity: 1.0,
    envMapIntensity: 2.8,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  readonly sensorLens = new THREE.MeshPhysicalMaterial({
    color: 0x162228,
    roughness: 0.025,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.54,
    reflectivity: 1.0,
    envMapIntensity: 2.8,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  readonly gaugeGlass = new THREE.MeshPhysicalMaterial({
    color: 0x1a2c34,
    roughness: 0.025,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.5,
    reflectivity: 1.0,
    envMapIntensity: 1.45,
    transparent: true,
    opacity: 0.09,
    depthWrite: false,
  });
  readonly visor = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.04,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.54,
    reflectivity: 1.0,
    envMapIntensity: 2.6,
  });
  readonly mirror = new THREE.MeshPhysicalMaterial({
    color: 0xdce6f0,
    roughness: 0.02,
    metalness: 1.0,
    clearcoat: 0.5,
    clearcoatRoughness: 0.02,
    envMapIntensity: 2.6,
  });
  readonly glass = new THREE.MeshPhysicalMaterial({
    color: 0x0c171c,
    roughness: 0.04,
    metalness: 0.52,
    clearcoat: 1.0,
    clearcoatRoughness: 0.02,
    ior: 1.54,
    reflectivity: 1.0,
    envMapIntensity: 2.5,
  });
  readonly flash = hdr(0xffc8a0, 0.92);
  readonly beamHead = coneMaterial(0xfff0d4, 0.24, 0, 0, 1.85);
  readonly beamBoost = coneMaterial(0x6bf0ff, 1.35, 0.5, 16, 1.3);
  readonly beamBoostWarm = coneMaterial(0xff9234, 1.45, 0.55, 18, 1.3);
  readonly scanCalm = coneMaterial(0xff9c3a, 0.22, 0.35, 5, 1.75);
  readonly scanAlert = coneMaterial(0xff2e1c, 0.38, 0.55, 9, 1.65);
  readonly beamRelay = coneMaterial(PAL.aegis, 0.62, 0.65, 6.5, 1.45);
  readonly holoLoot = holoScreenMaterial(PAL.loot, 1.45);
  readonly holoHuman = holoScreenMaterial(PAL.human, 1.35);
  readonly glow = {
    aegis: hdr(PAL.aegis, 5.2),
    core: hdr(PAL.aegis, 1.55),
    calm: hdr(0xffa24a, 2.8),
    hot: hdr(0xfff0dc, 9.5),
    human: hdr(PAL.human, 3.2),
    loot: hdr(PAL.loot, 3.2),
    warm: hdr(0xffe2b8, 6.5),
    tail: hdr(0xff2a16, 2.2),
    brake: hdr(0xff2210, 6.2),
    boost: hdr(0x88f6ff, 7.2),
    amber: hdr(0xffaa38, 4.4),
    off: new THREE.MeshStandardMaterial({ color: 0x181b1d, roughness: 0.3 }),
  };
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly extras: { dispose(): void }[] = [];
  private readonly contactGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly contactMat = createContactShadowMaterial(0.5);

  constructor(lib: MaterialLibrary) {
    this.hard = lib.hardSurface("body", 0.9);
    this.gun = lib.gunSurface("gun", 3.6);
    this.day1Gun = lib.day1GunSurface("gun-day1", 3.2);
    this.day1Cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
    this.day1Glass = new THREE.MeshStandardMaterial({ color: 0x0c1518, roughness: 0.06, metalness: 0.6 });
    this.chrome = lib.chromeSurface("chrome", 2.8);
    this.paint = lib.paintSurface("paint", 0.72);
    this.armor = lib.armorSurface("armor", 1.8);
    this.carbon = lib.carbonSurface("carbon", 2.4);
    this.cloth = lib.fabricSurface("cloth", 3.2);
    this.rubber = lib.rubberSurface("rubber", 2.6);
    this.leather = lib.leatherSurface("leather", 4.6);
  }

  /** Tracks per-rig disposables (like diegetic weapon readout textures) so Stage.dispose() frees them cleanly. */
  track<T extends { dispose(): void }>(item: T): T {
    this.extras.push(item);
    return item;
  }

  geo(key: string, make: (k: Kit) => void): THREE.BufferGeometry {
    let g = this.geos.get(key);
    if (!g) {
      const k = new Kit();
      make(k);
      g = k.build();
      this.geos.set(key, g);
    }
    return g;
  }

  mesh(key: string, mat: THREE.Material, make: (k: Kit) => void, shadow = true): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(key, make), mat);
    m.castShadow = shadow;
    m.receiveShadow = shadow;
    m.userData.baseMat = mat;
    return m;
  }

  joint(parent: THREE.Object3D, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  }

  /** Attaches a soft elliptical ground-contact shadow under a character or vehicle root. */
  contactShadow(parent: THREE.Object3D, rx: number, rz = rx, y = 0.028): THREE.Mesh {
    const m = createContactShadowMesh(this.contactGeo, this.contactMat, rx, rz, y);
    parent.add(m);
    return m;
  }

  dispose(): void {
    this.contactGeo.dispose();
    this.contactMat.dispose();
    for (const g of this.geos.values()) g.dispose();
    for (const e of this.extras) e.dispose();
    for (const m of [
      this.hard,
      this.gun,
      this.day1Gun,
      this.day1Cloth,
      this.day1Glass,
      this.chrome,
      this.paint,
      this.armor,
      this.carbon,
      this.cloth,
      this.rubber,
      this.leather,
      this.skinMat,
      this.glass,
      this.visor,
      this.mirror,
      this.pane,
      this.holoLens,
      this.sensorLens,
      this.gaugeGlass,
      this.flash,
      this.beamHead,
      this.beamBoost,
      this.beamBoostWarm,
      this.scanCalm,
      this.scanAlert,
      this.beamRelay,
      this.holoLoot,
      this.holoHuman,
      ...Object.values(this.glow),
    ]) {
      m.dispose();
    }
  }
}
