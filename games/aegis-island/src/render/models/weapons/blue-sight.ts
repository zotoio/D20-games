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
    if (r > 0.495) discard;
    float facing = step(0.0, dot(normalize(vN), normalize(vV)));
    float lw = max(fwidth(p.x) * 1.05, 0.0042);
    float gap = 0.024;
    float arm = 0.132;
    float hx = (1.0 - smoothstep(lw, lw * 1.55, abs(p.y))) * step(gap, abs(p.x)) * (1.0 - step(arm, abs(p.x)));
    float vy = (1.0 - smoothstep(lw, lw * 1.55, abs(p.x))) * step(gap, abs(p.y)) * (1.0 - step(arm, abs(p.y)));
    float pip = 1.0 - smoothstep(0.008, 0.014, r);
    float mark = clamp(hx + vy + pip, 0.0, 1.0) * facing;
    float fres = pow(1.0 - max(dot(normalize(vN), normalize(vV)), 0.0), 3.2);
    vec3 glass = vec3(0.78, 0.90, 0.96);
    vec3 blue = vec3(0.34, 0.86, 1.0);
    vec3 col = mix(glass, blue, mark);
    float alpha = mix(0.025 + fres * 0.05, 0.98, mark);
    gl_FragColor = vec4(col, alpha);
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
    float fade = pow(1.0 - vUv.y, 1.15);
    vec3 viewDir = normalize(cameraPosition - vWPos);
    float core = pow(abs(dot(normalize(vWNorm), viewDir)), 1.15);
    float a = fade * (0.46 + 0.50 * core);
    if (a < 0.01) discard;
    // Stay under the Ultra bloom threshold (1.12) so the beam stays a thin line.
    gl_FragColor = vec4(vec3(0.38, 0.86, 1.0) * min(a, 0.92), a);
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
    depthTest: true,
    side: THREE.FrontSide,
    fog: false,
  });
}

function glassMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: 0xd7eef8,
    transparent: true,
    opacity: 0.035,
    depthWrite: false,
    depthTest: true,
    fog: false,
    side: THREE.FrontSide,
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
    const glassMesh = next.some((m) => m === reticle || m === glass);
    if (glassMesh) {
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.renderOrder = next.includes(reticle) ? 3 : 2;
    }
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

function laserDotTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, "rgba(220, 250, 255, 1)");
  grd.addColorStop(0.22, "rgba(90, 210, 255, 0.98)");
  grd.addColorStop(0.55, "rgba(40, 150, 230, 0.42)");
  grd.addColorStop(1, "rgba(20, 70, 140, 0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class LaserFx {
  readonly beam: THREE.Mesh;
  readonly dot: THREE.Sprite;
  private readonly beamMat: THREE.ShaderMaterial;
  private readonly dotMap: THREE.CanvasTexture;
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
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0014, 1, 8, 1, true), this.beamMat);
    this.beam.frustumCulled = false;
    this.beam.visible = false;
    this.beam.renderOrder = 3;
    this.dotMap = laserDotTexture();
    this.dot = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: this.dotMap,
        color: 0xffffff,
        transparent: true,
        opacity: 1,
        depthWrite: false,
        depthTest: false,
        blending: THREE.NormalBlending,
      }),
    );
    this.dot.visible = false;
    this.dot.renderOrder = 4;
    scene.add(this.beam, this.dot);
  }

  hide(): void {
    this.beam.visible = false;
    this.dot.visible = false;
  }

  show(from: THREE.Vector3, to: THREE.Vector3, beam: boolean, camera?: THREE.PerspectiveCamera, viewHeight = 1080): void {
    this.from.copy(from);
    this.to.copy(to);
    this.dir.copy(this.to).sub(this.from);
    const len = Math.max(0.05, this.dir.length());
    this.dir.multiplyScalar(1 / len);
    // Keep the surface dot about nine pixels in radius so it stays readable in
    // daylight on both the desktop and landscape views, without a bloom halo.
    const dist = camera ? Math.max(0.5, camera.position.distanceTo(this.to)) : len;
    const fov = camera ? THREE.MathUtils.degToRad(camera.fov) : 1.22;
    const worldPerPx = (2 * dist * Math.tan(fov * 0.5)) / Math.max(1, viewHeight);
    const radius = Math.max(0.012, worldPerPx * 9);
    this.dot.scale.set(radius * 2, radius * 2, 1);
    this.dot.position.copy(this.to).addScaledVector(this.dir, -Math.max(0.02, radius * 0.35));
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
    this.beamMat.dispose();
    this.dotMap.dispose();
    (this.dot.material as THREE.Material).dispose();
  }
}

/** Maps a viewmodel-local point into the world using the player camera orientation. */
export function viewToWorld(stage: { camera: THREE.PerspectiveCamera; viewCamera: THREE.PerspectiveCamera }, local: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  out.copy(local).applyQuaternion(stage.viewCamera.quaternion).add(stage.viewCamera.position);
  return out.applyQuaternion(stage.camera.quaternion).add(stage.camera.position);
}
