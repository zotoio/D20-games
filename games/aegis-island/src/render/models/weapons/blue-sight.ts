import * as THREE from "three";
import { cloneStaticGlb } from "@demos/render";
import { heroAssets } from "../heroes.ts";

type SightQuality = "mobile" | "low" | "medium" | "high" | "ultra";

const BLUE = new THREE.Color(0x3db7ff);
const RETICLE_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const RETICLE_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec2 p = vUv - 0.5;
    float r = length(p);
    float ring = smoothstep(0.018, 0.0, abs(r - 0.22)) + smoothstep(0.014, 0.0, abs(r - 0.34));
    float ticks = (smoothstep(0.012, 0.0, abs(p.x)) * step(0.24, abs(p.y)) * step(abs(p.y), 0.40))
                + (smoothstep(0.012, 0.0, abs(p.y)) * step(0.24, abs(p.x)) * step(abs(p.x), 0.40));
    float cross = (smoothstep(0.010, 0.0, abs(p.x)) * step(0.04, abs(p.y)) * step(abs(p.y), 0.16))
                + (smoothstep(0.010, 0.0, abs(p.y)) * step(0.04, abs(p.x)) * step(abs(p.x), 0.16));
    float pip = smoothstep(0.028, 0.0, r);
    float mark = clamp(ring + ticks + cross + pip, 0.0, 1.0);
    float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 2.4);
    vec3 glass = vec3(0.10, 0.16, 0.22) + fres * vec3(0.18, 0.28, 0.38);
    vec3 blue = vec3(0.22, 0.72, 1.0);
    vec3 col = mix(glass, blue, mark);
    float alpha = mix(0.38, 0.92, mark) + fres * 0.12;
    gl_FragColor = vec4(col * (1.0 + mark * 0.55), alpha);
  }
`;

const BEAM_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWPos;
  varying vec3 vWNorm;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWPos = wp.xyz;
    vWNorm = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const BEAM_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWPos;
  varying vec3 vWNorm;
  void main() {
    float fade = pow(1.0 - vUv.y, 1.35);
    vec3 viewDir = normalize(cameraPosition - vWPos);
    float core = pow(abs(dot(normalize(vWNorm), viewDir)), 1.4);
    float a = fade * (0.18 + 0.55 * core);
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.28, 0.74, 1.0) * a, a);
  }
`;

export interface BlueSightRig {
  root: THREE.Group;
  emitter: THREE.Object3D;
  window: THREE.Object3D;
  dispose(): void;
}

function reticleMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {},
    vertexShader: RETICLE_VERT,
    fragmentShader: RETICLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function glassMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0x8eb4c8,
    metalness: 0.04,
    roughness: 0.08,
    transparent: true,
    opacity: 0.38,
    envMapIntensity: 1.2,
    depthWrite: false,
  });
}

/** Mounts the Blender sight and laser on the day-1 rifle. Returns null until the GLB is loaded. */
export function attachBlueSight(root: THREE.Object3D, quality: SightQuality): BlueSightRig | null {
  const assets = heroAssets();
  const gltf = quality === "mobile" || quality === "low" ? (assets.blueSightLod ?? assets.blueSight) : assets.blueSight;
  if (!gltf) return null;
  const rig = cloneStaticGlb(gltf, { castShadow: false, receiveShadow: false, envMapIntensity: 1.05 });
  rig.name = "vk9-blue-sight";
  const reticle = reticleMaterial();
  const glass = glassMaterial();
  const owned: THREE.Material[] = [reticle, glass];
  rig.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const next = mats.map((m) => {
      const name = m?.name ?? "";
      if (name.includes("ReticleLens")) return reticle;
      if (name.includes("CoatedGlass")) return glass;
      if (m instanceof THREE.MeshStandardMaterial) {
        const c = m.clone();
        owned.push(c);
        if (name.includes("ElectricBlueEmit")) {
          c.emissive = BLUE.clone();
          c.emissiveIntensity = 1.35;
        }
        if (name.includes("AnodisedGunmetal")) {
          c.roughness = 0.48;
          c.metalness = 0.92;
        }
        return c;
      }
      return m;
    });
    obj.material = next.length === 1 ? next[0]! : next;
  });
  root.add(rig);
  const emitter = rig.getObjectByName("Laser_Emitter") ?? rig;
  const window = rig.getObjectByName("Sight_Window") ?? rig;
  return {
    root: rig,
    emitter,
    window,
    dispose() {
      for (const mat of owned) mat.dispose();
    },
  };
}

export class LaserFx {
  readonly beam: THREE.Mesh;
  readonly dot: THREE.Mesh;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  constructor(scene: THREE.Scene) {
    this.beamMat = new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0016, 1, 8, 1, true), this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.visible = false;
    this.beam.renderOrder = 3;
    this.dot = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0x6ad0ff, transparent: true, opacity: 0.9, depthWrite: false }),
    );
    this.dot.visible = false;
    this.dot.renderOrder = 4;
    scene.add(this.beam, this.dot);
  }

  hide(): void {
    this.beam.visible = false;
    this.dot.visible = false;
  }

  show(from: THREE.Vector3, to: THREE.Vector3, beam: boolean): void {
    this.from.copy(from);
    this.to.copy(to);
    this.dir.copy(this.to).sub(this.from);
    const len = Math.max(0.05, this.dir.length());
    this.dir.multiplyScalar(1 / len);
    this.dot.position.copy(this.to);
    this.dot.visible = true;
    if (!beam) {
      this.beam.visible = false;
      return;
    }
    this.mid.copy(this.from).add(this.to).multiplyScalar(0.5);
    this.beam.position.copy(this.mid);
    this.beam.scale.set(1, len, 1);
    this.beam.quaternion.setFromUnitVectors(this.up, this.dir);
    this.beam.visible = true;
  }

  dispose(): void {
    this.beam.removeFromParent();
    this.dot.removeFromParent();
    this.beam.geometry.dispose();
    this.dot.geometry.dispose();
    this.beamMat.dispose();
    (this.dot.material as THREE.Material).dispose();
  }
}

/** Maps a viewmodel-local point into the world using the player camera orientation. */
export function viewToWorld(stage: { camera: THREE.PerspectiveCamera; viewCamera: THREE.PerspectiveCamera }, local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.copy(local).applyQuaternion(stage.viewCamera.quaternion).add(stage.viewCamera.position);
  return out.applyQuaternion(stage.camera.quaternion).add(stage.camera.position);
}
