import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import {
  type DioramaClipName,
  type OptionalAssetManifest,
  OptionalAssetManifestSchema,
} from "../content/assets.ts";

export interface LoadedGlbAsset {
  readonly scene: THREE.Group;
  readonly animations: readonly THREE.AnimationClip[];
}

export interface DioramaGlbInstance {
  readonly root: THREE.Object3D;
  readonly mixer: THREE.AnimationMixer | null;
  readonly actions: ReadonlyMap<DioramaClipName, THREE.AnimationAction>;
  readonly fringeNode: THREE.Object3D | null;
  readonly fringeBasePos: THREE.Vector3;
  readonly fringeBaseRot: THREE.Euler;
  readonly fringeLeftNode: THREE.Object3D | null;
  readonly fringeRightNode: THREE.Object3D | null;
  readonly fringeLeftBasePos: THREE.Vector3;
  readonly fringeRightBasePos: THREE.Vector3;
  readonly fringeLeftBaseRot: THREE.Euler;
  readonly fringeRightBaseRot: THREE.Euler;
  readonly eyelidLeftNode: THREE.Object3D | null;
  readonly eyelidRightNode: THREE.Object3D | null;
  readonly squintLeftNode: THREE.Object3D | null;
  readonly squintRightNode: THREE.Object3D | null;
  readonly blushLeftNode: THREE.Object3D | null;
  readonly blushRightNode: THREE.Object3D | null;
  readonly earLeftNode: THREE.Object3D | null;
  readonly earRightNode: THREE.Object3D | null;
  readonly headBoneNode: THREE.Object3D | null;
  currentClip: DioramaClipName | null;
  playClip(clip: DioramaClipName, timeScale?: number): void;
  update(dt: number): void;
  /** Advances the GLB AnimationMixer on discrete stop-motion ticks (~12–15 Hz) while rendering at 60 fps. */
  updateStepped(dt: number, hz: number): void;
  dispose(): void;
}

export interface LoadedOptionalAssets {
  readonly manifest: OptionalAssetManifest;
  readonly models: ReadonlyMap<string, LoadedGlbAsset>;
  readonly textures: ReadonlyMap<string, THREE.Texture>;
  readonly introVideoUrl: string | null;
  dispose(): void;
}

const EMPTY_MANIFEST: OptionalAssetManifest = {
  version: 1,
  models: {},
  textures: {},
  moos: {},
};

const EYE_NAME_RE = /eye|cornea|sclera|pupil|iris|lens/i;
const CATCHLIGHT_NAME_RE = /catchlight|glint/i;
const SQUINT_NAME_RE = /squint/i;
const BLUSH_NAME_RE = /blush/i;
const EYELID_NAME_RE = /eyelid/i;
const NOSTRIL_NAME_RE = /nostril|smile/i;
const EAR_INNER_NAME_RE = /ear_inner/i;
const METAL_NAME_RE = /tin|metal|mower|steel|iron|chassis|blade|wheel_hub|rivet/i;
const LED_NAME_RE = /led|beacon|lamp|glow|sensor/i;
const FUR_NAME_RE = /wool|fur|felt|coat|fleece|knit|sweater|fringe|hair|mane|tail|cap|hat/i;
const FRINGE_NODE_NAME = "cow_fringe_brushable";

const TEXTURE_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "aoMap",
  "bumpMap",
  "emissiveMap",
  "alphaMap",
  "lightMap",
  "envMap",
  "clearcoatMap",
  "clearcoatNormalMap",
  "clearcoatRoughnessMap",
  "sheenColorMap",
  "sheenRoughnessMap",
] as const;

function collectMaterialResources(mat: THREE.Material, owned: { dispose(): void }[]): void {
  owned.push(mat);
  const rec = mat as unknown as Record<string, unknown>;
  for (const key of TEXTURE_SLOTS) {
    const val = rec[key];
    if (val instanceof THREE.Texture) {
      owned.push(val);
    }
  }
}

export interface GlbInstanceStyle {
  readonly sheenHex?: number;
  /** Optional multiplicative RGB coat tint applied to cloned wool/fur materials (preserves baked PBR textures). */
  readonly coatTintRgb?: readonly [number, number, number];
  /** When true, clones each mesh material so per-instance tinting/sheen never mutates the shared GLB template. */
  readonly cloneMaterials?: boolean;
}

function applyCoatTint(mat: THREE.MeshStandardMaterial, coatTintRgb?: readonly [number, number, number]): void {
  if (!coatTintRgb) return;
  mat.color.setRGB(coatTintRgb[0], coatTintRgb[1], coatTintRgb[2]);
}

/**
 * Injects a warm backlit subsurface Fresnel hair-rim glow + longitudinal highlight band onto a `MeshPhysicalMaterial`
 * so both layered Highland hair cards and photorealistic GLB coats shimmer with lifelike coastal sunlight.
 */
export function applyWoolFresnelRim(
  mat: THREE.MeshPhysicalMaterial,
  rimHex: number,
  strength = 0.62,
  power = 2.25,
): void {
  const rimCol = new THREE.Color(rimHex).lerp(new THREE.Color(0xffe9bf), 0.48);
  const key = `hf-hair-rim-${rimCol.getHexString()}-${strength.toFixed(2)}-${power.toFixed(2)}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWoolRimColor = { value: rimCol };
    shader.uniforms.uWoolRimStrength = { value: strength };
    shader.uniforms.uWoolRimPower = { value: power };
    shader.fragmentShader =
      `uniform vec3 uWoolRimColor;\nuniform float uWoolRimStrength;\nuniform float uWoolRimPower;\n` +
      shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `
      vec3 hfN = normalize(normal);
      vec3 hfV = normalize(vViewPosition);
      float hfNdotV = clamp(abs(dot(hfN, hfV)), 0.0, 1.0);
      float hfRim = pow(1.0 - hfNdotV, uWoolRimPower) * uWoolRimStrength;
      // Anisotropic-feel golden hair-band sheen across curved locks!
      float hfBand = pow(clamp(1.0 - abs(hfN.y - 0.32), 0.0, 1.0), 6.0) * 0.16;
      outgoingLight += uWoolRimColor * (hfRim * (0.52 + 0.48 * max(hfN.y, 0.0)) + hfBand * (0.4 + 0.6 * hfNdotV));
      #include <opaque_fragment>
      `,
    );
  };
  mat.needsUpdate = true;
}

function upgradeToWoolPhysical(
  src: THREE.MeshStandardMaterial,
  sheenHex: number,
  owned: { dispose(): void }[],
  cloneMaterial: boolean,
  coatTintRgb?: readonly [number, number, number],
): THREE.MeshPhysicalMaterial {
  if (!cloneMaterial) {
    collectMaterialResources(src, owned);
  }
  if (src instanceof THREE.MeshPhysicalMaterial) {
    const target = cloneMaterial ? src.clone() : src;
    if (cloneMaterial) owned.push(target);
    target.roughness = Math.max(0.92, target.roughness);
    target.metalness = 0.0;
    target.sheen = 0.85;
    target.sheenRoughness = 0.68;
    target.sheenColor = new THREE.Color(sheenHex).lerp(new THREE.Color(0xffe8c2), 0.34);
    applyCoatTint(target, coatTintRgb);
    applyWoolFresnelRim(target, sheenHex, 0.38, 2.35);
    return target;
  }
  const phys = new THREE.MeshPhysicalMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map,
    normalMap: src.normalMap,
    normalScale: src.normalScale.clone(),
    roughnessMap: src.roughnessMap,
    aoMap: src.aoMap,
    aoMapIntensity: src.aoMapIntensity,
    bumpMap: src.bumpMap,
    bumpScale: src.bumpScale,
    alphaMap: src.alphaMap,
    transparent: src.transparent,
    opacity: src.opacity,
    side: src.side,
    vertexColors: src.vertexColors,
    roughness: Math.max(0.92, src.roughness),
    metalness: 0.0,
    sheen: 0.85,
    sheenRoughness: 0.68,
    sheenColor: new THREE.Color(sheenHex).lerp(new THREE.Color(0xffe8c2), 0.34),
  });
  applyCoatTint(phys, coatTintRgb);
  applyWoolFresnelRim(phys, sheenHex, 0.38, 2.35);
  owned.push(phys);
  return phys;
}

/**
 * Enhances materials on loaded TRELLIS.2 + Blender 5.2.1 + SkinTokens diorama GLBs while
 * preserving all baked PBR textures (`map`, `normalMap`, `roughnessMap`, `aoMap`, `metalnessMap`):
 * - Wool / fur / knit / felt meshes -> matte needle-felted `MeshPhysicalMaterial` (`roughness 0.92`, `sheen 0.88`)
 *   with optional per-instance material cloning and natural Highland coat RGB tinting
 * - Cow eye meshes -> glossy catchlight `MeshPhysicalMaterial` (`roughness 0.08`, `clearcoat 1.0`)
 * - Weathered-tin mower meshes -> weathered metal (`metalness 0.65`, `roughness 0.62`) + emissive LEDs
 */
export function enhanceDioramaGlbMaterials(
  root: THREE.Object3D,
  slot: string,
  owned: { dispose(): void }[],
  sheenOrStyle: number | GlbInstanceStyle = 0xe8a060,
): void {
  const style: GlbInstanceStyle = typeof sheenOrStyle === "number" ? { sheenHex: sheenOrStyle } : sheenOrStyle;
  const sheenHex = style.sheenHex ?? 0xe8a060;
  const cloneMaterials = style.cloneMaterials ?? false;
  const coatTintRgb = style.coatTintRgb;

  const isMowerSlot = /mower/i.test(slot);
  const isCowOrFarmer = /cow|farmer|bull/i.test(slot);

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;

    const meshName = obj.name || "";
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = mats.map((rawMat) => {
      if (!(rawMat instanceof THREE.MeshStandardMaterial)) return rawMat;
      const key = `${meshName} ${rawMat.name || ""}`;

      if (LED_NAME_RE.test(key)) {
        const mat = cloneMaterials ? rawMat.clone() : rawMat;
        if (cloneMaterials) owned.push(mat);
        mat.emissive = mat.emissive.getHex() === 0 ? new THREE.Color(0xff2820) : mat.emissive;
        mat.emissiveIntensity = Math.max(1.8, mat.emissiveIntensity);
        return mat;
      }

      if (CATCHLIGHT_NAME_RE.test(key)) {
        const glintMat = new THREE.MeshBasicMaterial({
          name: rawMat.name,
          color: 0xfffcf5,
        });
        owned.push(glintMat);
        return glintMat;
      }

      if (SQUINT_NAME_RE.test(key) || NOSTRIL_NAME_RE.test(key)) {
        const darkMat = cloneMaterials ? rawMat.clone() : rawMat;
        if (cloneMaterials) owned.push(darkMat);
        darkMat.roughness = SQUINT_NAME_RE.test(key) ? 0.72 : 0.44;
        darkMat.metalness = 0.0;
        darkMat.needsUpdate = true;
        return darkMat;
      }

      if (BLUSH_NAME_RE.test(key)) {
        const blushPhys = new THREE.MeshPhysicalMaterial({
          name: rawMat.name,
          color: rawMat.color.clone(),
          roughness: 0.92,
          metalness: 0.0,
          sheen: 0.55,
          sheenRoughness: 0.85,
          sheenColor: new THREE.Color(0xffc9c9),
          transparent: true,
          opacity: 0.72,
        });
        owned.push(blushPhys);
        return blushPhys;
      }

      if (EYELID_NAME_RE.test(key)) {
        return upgradeToWoolPhysical(rawMat, sheenHex, owned, cloneMaterials, coatTintRgb);
      }

      if (EAR_INNER_NAME_RE.test(key)) {
        const earPhys = new THREE.MeshPhysicalMaterial({
          name: rawMat.name,
          color: rawMat.color.clone(),
          roughness: 0.90,
          metalness: 0.0,
          sheen: 0.45,
          sheenRoughness: 0.86,
          sheenColor: new THREE.Color(0xffe0da),
        });
        owned.push(earPhys);
        return earPhys;
      }

      if (EYE_NAME_RE.test(key)) {
        if (!cloneMaterials) collectMaterialResources(rawMat, owned);
        if (rawMat instanceof THREE.MeshPhysicalMaterial) {
          const mat = cloneMaterials ? rawMat.clone() : rawMat;
          if (cloneMaterials) owned.push(mat);
          mat.roughness = 0.08;
          mat.metalness = 0.0;
          mat.clearcoat = 1.0;
          mat.clearcoatRoughness = 0.06;
          mat.needsUpdate = true;
          return mat;
        }
        const eyePhys = new THREE.MeshPhysicalMaterial({
          name: rawMat.name,
          color: rawMat.color.clone(),
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          roughness: 0.08,
          metalness: 0.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.06,
        });
        owned.push(eyePhys);
        return eyePhys;
      }

      if (isMowerSlot || METAL_NAME_RE.test(key)) {
        const mat = cloneMaterials ? rawMat.clone() : rawMat;
        if (cloneMaterials) owned.push(mat);
        mat.metalness = mat.metalnessMap ? Math.max(0.55, mat.metalness) : 0.65;
        mat.roughness = mat.roughnessMap ? Math.max(0.52, mat.roughness) : 0.62;
        mat.needsUpdate = true;
        return mat;
      }

      if (/snout|muzzle|nose/i.test(key)) {
        const muzzlePhys = new THREE.MeshPhysicalMaterial({
          name: rawMat.name,
          color: rawMat.color.clone(),
          map: rawMat.map,
          normalMap: rawMat.normalMap,
          roughness: 0.76,
          metalness: 0.0,
          clearcoat: 0.12,
          clearcoatRoughness: 0.45,
          sheen: 0.48,
          sheenRoughness: 0.82,
          sheenColor: new THREE.Color(0xffe4d8),
        });
        owned.push(muzzlePhys);
        return muzzlePhys;
      }

      if (/horn|hoof/i.test(key)) {
        const mat = cloneMaterials ? rawMat.clone() : rawMat;
        if (cloneMaterials) owned.push(mat);
        mat.roughness = 0.58;
        mat.metalness = 0.05;
        mat.needsUpdate = true;
        return mat;
      }

      if (FUR_NAME_RE.test(key) || (isCowOrFarmer && !/horn|hoof|snout|muzzle|wood|brush|handle|gun|boot/i.test(key))) {
        return upgradeToWoolPhysical(rawMat, sheenHex, owned, cloneMaterials, coatTintRgb);
      }

      // Default diorama craft matte finish (wood, stone, snout, horn, feather)
      const mat = cloneMaterials ? rawMat.clone() : rawMat;
      if (cloneMaterials) owned.push(mat);
      mat.roughness = Math.max(0.82, mat.roughness);
      mat.metalness = Math.min(0.14, mat.metalness);
      mat.needsUpdate = true;
      return mat;
    });

    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]!;
  });
}

/** Finds the brushable cow eye-fringe bone or child node (`Cow_Fringe_Brushable`) inside a GLB hierarchy. */
export function findBrushableFringeNode(root: THREE.Object3D): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    const norm = obj.name.toLowerCase();
    if (norm === FRINGE_NODE_NAME || norm.includes(FRINGE_NODE_NAME)) {
      found = obj;
    }
  });
  return found;
}

/** Maps a GLB AnimationClip name onto one of the 5 canonical diorama animation triggers. */
export function matchDioramaClipName(clipName: string): DioramaClipName | null {
  const n = clipName.toLowerCase();
  if (n.includes("brush") || n.includes("groom") || n.includes("snort")) return "brush";
  if (n.includes("charge") || n.includes("run") || n.includes("gallop") || n.includes("attack")) return "charge";
  if (n.includes("flap") || n.includes("fly") || n.includes("glide") || n.includes("swoop")) return "flap";
  if (n.includes("walk") || n.includes("trot") || n.includes("move") || n.includes("roll")) return "walk";
  if (n.includes("idle") || n.includes("graze") || n.includes("breathe") || n.includes("stand")) return "idle";
  return null;
}

/**
 * Instantiates a rigged/animated diorama GLB using `SkeletonUtils.clone` (preserving `SkinnedMesh` bones),
 * binds a `THREE.AnimationMixer` for (`idle`, `walk`, `charge`, `brush`, `flap`), and locates
 * `Cow_Fringe_Brushable` when present so brushing parts the fringe dynamically.
 */
export function instantiateDioramaGlb(
  asset: LoadedGlbAsset,
  slot: string,
  owned: { dispose(): void }[],
  sheenOrStyle: number | GlbInstanceStyle = 0xe8a060,
): DioramaGlbInstance {
  const root = SkeletonUtils.clone(asset.scene);
  const style: GlbInstanceStyle =
    typeof sheenOrStyle === "number"
      ? { sheenHex: sheenOrStyle, cloneMaterials: true }
      : { cloneMaterials: true, ...sheenOrStyle };
  enhanceDioramaGlbMaterials(root, slot, owned, style);

  const actions = new Map<DioramaClipName, THREE.AnimationAction>();
  const mixer = asset.animations.length > 0 ? new THREE.AnimationMixer(root) : null;

  if (mixer) {
    for (const clip of asset.animations) {
      const mapped = matchDioramaClipName(clip.name);
      if (mapped && !actions.has(mapped)) {
        actions.set(mapped, mixer.clipAction(clip));
      }
    }
    // If clips have arbitrary names (e.g., "ArmatureAction"), bind the first clip as `idle` fallback
    if (actions.size === 0 && asset.animations[0]) {
      actions.set("idle", mixer.clipAction(asset.animations[0]));
    }
  }

  const findByName = (target: string): THREE.Object3D | null => {
    const lc = target.toLowerCase();
    let hit: THREE.Object3D | null = null;
    root.traverse((obj) => {
      if (hit) return;
      if (obj.name.toLowerCase() === lc) hit = obj;
    });
    return hit;
  };

  const fringeNode = findBrushableFringeNode(root);
  const fringeBasePos = fringeNode ? fringeNode.position.clone() : new THREE.Vector3();
  const fringeBaseRot = fringeNode ? fringeNode.rotation.clone() : new THREE.Euler();
  const fringeLeftNode = findByName("Cow_Fringe_Left");
  const fringeRightNode = findByName("Cow_Fringe_Right");
  const fringeLeftBasePos = fringeLeftNode ? fringeLeftNode.position.clone() : new THREE.Vector3();
  const fringeRightBasePos = fringeRightNode ? fringeRightNode.position.clone() : new THREE.Vector3();
  const fringeLeftBaseRot = fringeLeftNode ? fringeLeftNode.rotation.clone() : new THREE.Euler();
  const fringeRightBaseRot = fringeRightNode ? fringeRightNode.rotation.clone() : new THREE.Euler();
  const eyelidLeftNode = findByName("Cow_Eyelid_L");
  const eyelidRightNode = findByName("Cow_Eyelid_R");
  const squintLeftNode = findByName("Cow_Squint_L");
  const squintRightNode = findByName("Cow_Squint_R");
  const blushLeftNode = findByName("Cow_Blush_L");
  const blushRightNode = findByName("Cow_Blush_R");
  const earLeftNode = findByName("Ear_L") ?? findByName("Cow_Ear_L");
  const earRightNode = findByName("Ear_R") ?? findByName("Cow_Ear_R");
  const headBoneNode = findByName("Head");

  // Start with bright open sparkling eyes (hide closed blink eyelids & happy squint arcs!)
  if (eyelidLeftNode) eyelidLeftNode.visible = false;
  if (eyelidRightNode) eyelidRightNode.visible = false;
  if (squintLeftNode) squintLeftNode.visible = false;
  if (squintRightNode) squintRightNode.visible = false;

  let stepAccumulator = 0;

  const instance: DioramaGlbInstance = {
    root,
    mixer,
    actions,
    fringeNode,
    fringeBasePos,
    fringeBaseRot,
    fringeLeftNode,
    fringeRightNode,
    fringeLeftBasePos,
    fringeRightBasePos,
    fringeLeftBaseRot,
    fringeRightBaseRot,
    eyelidLeftNode,
    eyelidRightNode,
    squintLeftNode,
    squintRightNode,
    blushLeftNode,
    blushRightNode,
    earLeftNode,
    earRightNode,
    headBoneNode,
    currentClip: null,
    playClip(clip: DioramaClipName, timeScale = 1) {
      if (!mixer) return;
      const target = actions.get(clip) ?? actions.get("idle");
      if (!target) return;
      target.timeScale = timeScale;
      if (this.currentClip === clip) return;
      const prev = this.currentClip ? actions.get(this.currentClip) : undefined;
      if (prev && prev !== target) {
        prev.fadeOut(0.18);
      }
      target.reset().fadeIn(0.18).play();
      this.currentClip = clip;
    },
    update(dt: number) {
      if (mixer) mixer.update(dt);
    },
    updateStepped(dt: number, hz: number) {
      if (!mixer) return;
      const step = 1 / Math.max(1, hz);
      stepAccumulator += Math.max(0, dt);
      if (stepAccumulator >= step) {
        const chunks = Math.floor(stepAccumulator / step);
        const advance = chunks * step;
        stepAccumulator -= advance;
        mixer.update(advance);
      }
    },
    dispose() {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
      }
    },
  };

  if (actions.has("idle")) {
    instance.playClip("idle", 1);
  }
  return instance;
}

/**
 * Fetches and strictly Zod-validates `public/assets/manifest.json`, then opportunistically
 * loads any configured diorama GLBs, ComfyUI matte PBR maps, and intro video path.
 * Silently falls back to procedural wool-felt assets with ZERO 404s if the manifest is empty.
 */
export async function loadOptionalAssets(manifestUrl = "../assets/manifest.json"): Promise<LoadedOptionalAssets> {
  const models = new Map<string, LoadedGlbAsset>();
  const textures = new Map<string, THREE.Texture>();
  const owned: { dispose(): void }[] = [];

  let manifest: OptionalAssetManifest = EMPTY_MANIFEST;
  if (typeof fetch === "function") {
    try {
      const res = await fetch(manifestUrl, { cache: "no-cache" });
      if (res.ok) {
        const parsed = OptionalAssetManifestSchema.safeParse(await res.json());
        if (parsed.success) {
          manifest = parsed.data;
        }
      }
    } catch {
      // Offline / headless environment without asset server — keep empty manifest.
    }
  }

  const gltfLoader = new GLTFLoader();
  const texLoader = new THREE.TextureLoader();

  const modelEntries = Object.entries(manifest.models).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );
  await Promise.all(
    modelEntries.map(async ([slot, url]) => {
      try {
        const gltf = await gltfLoader.loadAsync(url);
        enhanceDioramaGlbMaterials(gltf.scene, slot, owned);
        gltf.scene.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            if (obj.geometry) owned.push(obj.geometry);
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
            for (const m of mats) collectMaterialResources(m, owned);
          }
        });
        models.set(slot, { scene: gltf.scene, animations: gltf.animations ?? [] });
      } catch {
        // Optional hero GLB missing — procedural wool-felt mesh remains active.
      }
    }),
  );

  const texEntries = Object.entries(manifest.textures).filter(
    (entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0,
  );
  await Promise.all(
    texEntries.map(async ([slot, url]) => {
      try {
        const tex = await texLoader.loadAsync(url);
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.colorSpace = slot.toLowerCase().includes("bump") ? THREE.NoColorSpace : THREE.SRGBColorSpace;
        owned.push(tex);
        textures.set(slot, tex);
      } catch {
        // Optional ComfyUI PBR map missing — procedural matte CanvasTexture remains active.
      }
    }),
  );

  return {
    manifest,
    models,
    textures,
    introVideoUrl: manifest.introVideo ?? null,
    dispose() {
      const seen = new Set<{ dispose(): void }>();
      for (const item of owned) {
        if (seen.has(item)) continue;
        seen.add(item);
        try {
          item.dispose();
        } catch {
          // Ignore double-disposal on shared GLTF materials.
        }
      }
      owned.length = 0;
      models.clear();
      textures.clear();
    },
  };
}
