import * as THREE from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const loader = new GLTFLoader();
let dracoConfigured = false;
const glbCache = new Map<string, Promise<GLTF>>();

/**
 * Optionally enables Draco / Meshopt decoding on the shared GLTFLoader so games can
 * ship compressed hero GLBs without bundling extra decoder instances.
 */
export function configureGlbDecoders(opts: { dracoDecoderPath?: string; meshoptDecoder?: unknown }): void {
  if (opts.dracoDecoderPath && !dracoConfigured) {
    const draco = new DRACOLoader();
    draco.setDecoderPath(opts.dracoDecoderPath);
    loader.setDRACOLoader(draco);
    dracoConfigured = true;
  }
  if (opts.meshoptDecoder) {
    loader.setMeshoptDecoder(opts.meshoptDecoder as never);
  }
}

/**
 * Resolves a path inside `public/` cleanly whether the page is served at `/`, `/play/`,
 * or under a sub-path like `/games/<slug>/play/`.
 */
export function publicAssetUrl(relPath: string): string {
  const clean = relPath.replace(/^\/+/, "");
  if (typeof window !== "undefined") {
    const p = window.location.pathname;
    if (p.includes("/play")) return new URL(`../${clean}`, window.location.href).href;
    return new URL(`./${clean}`, window.location.href).href;
  }
  return `/${clean}`;
}

/**
 * Loads a GLB once and caches the parsed GLTF across runs so repeated spawns
 * and career restarts share BufferGeometries and Textures with zero GPU leaks.
 */
export function loadGlb(url: string): Promise<GLTF> {
  let pending = glbCache.get(url);
  if (!pending) {
    pending = loader.loadAsync(url).catch((err) => {
      glbCache.delete(url);
      throw err;
    });
    glbCache.set(url, pending);
  }
  return pending;
}

/** Optional per-material color/emissive overrides keyed by substring of material name. */
export interface MaterialTintMap {
  [materialNameFragment: string]: {
    color?: number;
    emissive?: number;
    emissiveIntensity?: number;
    roughness?: number;
    metalness?: number;
  };
}

export interface SkinnedInstance {
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  actions: ReadonlyMap<string, THREE.AnimationAction>;
  bones: ReadonlyMap<string, THREE.Bone>;
  meshes: THREE.Mesh[];
  /** Smoothly crossfades to a named clip (case-insensitive). */
  play(name: string, fadeSec?: number, timeScale?: number): void;
  /** Steps the AnimationMixer cleanly. */
  update(dt: number): void;
  /** Disposes per-instance mixer and any cloned materials without freeing shared cached geometry/textures. */
  dispose(): void;
}

/**
 * Clones a loaded rigged GLB using SkeletonUtils.clone so each instance owns
 * an independent skeleton and AnimationMixer while sharing cached GPU buffers.
 */
export function cloneSkinnedGlb(gltf: GLTF, tints?: MaterialTintMap): SkinnedInstance {
  const root = SkeletonUtils.clone(gltf.scene);
  const bones = new Map<string, THREE.Bone>();
  const meshes: THREE.Mesh[] = [];
  const clonedMaterials: THREE.Material[] = [];

  root.traverse((obj) => {
    if (obj instanceof THREE.Bone) {
      bones.set(obj.name, obj);
      bones.set(obj.name.toLowerCase(), obj);
    }
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      // Skinned bounding spheres can clip when animated away from bind pose.
      if (obj instanceof THREE.SkinnedMesh) obj.frustumCulled = false;
      meshes.push(obj);
      if (tints) {
        const applyTint = (mat: THREE.Material): THREE.Material => {
          const matName = (mat.name || "").toLowerCase();
          for (const [key, spec] of Object.entries(tints)) {
            if (!matName.includes(key.toLowerCase())) continue;
            const copy = mat.clone();
            clonedMaterials.push(copy);
            if (copy instanceof THREE.MeshStandardMaterial) {
              if (spec.color !== undefined) copy.color.setHex(spec.color);
              if (spec.emissive !== undefined) copy.emissive.setHex(spec.emissive);
              if (spec.emissiveIntensity !== undefined) copy.emissiveIntensity = spec.emissiveIntensity;
              if (spec.roughness !== undefined) copy.roughness = spec.roughness;
              if (spec.metalness !== undefined) copy.metalness = spec.metalness;
            }
            return copy;
          }
          return mat;
        };
        obj.material = Array.isArray(obj.material) ? obj.material.map(applyTint) : applyTint(obj.material);
      }
    }
  });

  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  for (const clip of gltf.animations) {
    const action = mixer.clipAction(clip);
    actions.set(clip.name.toLowerCase(), action);
  }

  let current: THREE.AnimationAction | null = null;
  let currentName = "";

  const play = (name: string, fadeSec = 0.2, timeScale = 1): void => {
    const reqKey = name.toLowerCase();
    const resolvedKey = actions.has(reqKey) ? reqKey : actions.has("idle") ? "idle" : "";
    const next = resolvedKey ? actions.get(resolvedKey) : undefined;
    if (!next) return;
    next.timeScale = timeScale;
    if (resolvedKey === currentName && current) return;
    next.reset().setEffectiveWeight(1).play();
    if (current && current !== next) {
      current.crossFadeTo(next, fadeSec, false);
    }
    current = next;
    currentName = resolvedKey;
  };

  return {
    root,
    mixer,
    actions,
    bones,
    meshes,
    play,
    update(dt: number) {
      if (dt > 0) mixer.update(Math.min(dt, 0.1));
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      for (const m of meshes) {
        if (m instanceof THREE.SkinnedMesh) m.skeleton?.dispose();
      }
      for (const mat of clonedMaterials) mat.dispose();
    },
  };
}

/**
 * Clones a static (non-skinned) GLB scene graph sharing cached GPU buffers,
 * applying optional shadow flags and material tweaks.
 */
export function cloneStaticGlb(gltf: GLTF, opts?: { castShadow?: boolean; receiveShadow?: boolean; envMapIntensity?: number }): THREE.Group {
  const group = new THREE.Group();
  const clone = gltf.scene.clone(true);
  clone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (opts?.castShadow !== undefined) obj.castShadow = opts.castShadow;
      if (opts?.receiveShadow !== undefined) obj.receiveShadow = opts.receiveShadow;
      if (opts?.envMapIntensity !== undefined) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m instanceof THREE.MeshStandardMaterial) m.envMapIntensity = opts.envMapIntensity;
        }
      }
    }
  });
  group.add(clone);
  return group;
}
