import {
  type AudioEnergyBands,
  type BlendedAtmosphere,
  CAMERA_PROFILES,
  CHAPTER_CAMERA_ARC,
  type CameraArcProfile,
  type EmotionalState,
  MECHANICS,
  type MechanicId,
  PALETTES,
  blendAtmosphere,
} from "../content/index.ts";
import { AdaptiveSession, extractGpuRenderer, probeQualityPreset, type QualityPresetId } from "@demos/quality";
import type { GameSettings, GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import * as THREE from "three";
import { type CameraRig, createCameraRig } from "./camera-rig.ts";
import { CHAPTER_3D_BUILDERS, type Chapter3DRig } from "./chapters3d.ts";
import { type CharcoalPostProcessor, createCharcoalPostProcessor } from "./charcoal-post.ts";
import { CHAPTER_ENVIRONMENT, type EnvironmentId, type EnvironmentRig, buildEnvironment } from "./environments.ts";
import { type FirstPersonRig, createFirstPersonRig } from "./fp-rig.ts";
import { GuidanceEnvelope } from "./guidance.ts";
import { type ParticleGuidanceSystem, createParticleGuidanceSystem } from "./particles.ts";
import { type CharcoalSharedUniforms, createSharedUniforms } from "./shaders.ts";
import { type SketchObjectMeta, setDrawProgressRecursive } from "./sketch-kit.ts";

/** Returns true only when `obj` and every ancestor in its scene graph chain are visible. */
export function isEffectivelyVisible(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

/**
 * Returns true when an object is sufficiently revealed by draw-on progress and material opacity.
 * Invisible raycast hit proxies tagged with `userData.isHitProxy = true` pass through if ancestors are revealed.
 */
export function isDrawOnRevealed(obj: THREE.Object3D, minAlpha = 0.2): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const dp = cur.userData.drawProgress;
    if (typeof dp === "number" && dp < minAlpha) return false;
    cur = cur.parent;
  }
  if (obj.userData.isHitProxy) return true;
  if (obj instanceof THREE.Mesh) {
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    let anyVisible = false;
    for (const m of mats) {
      if (!m) continue;
      if (m instanceof THREE.ShaderMaterial) {
        const dp = m.uniforms.uDrawProgress?.value;
        const op = m.uniforms.uOpacity?.value;
        const effDp = typeof dp === "number" ? dp : 1;
        const effOp = typeof op === "number" ? op : 1;
        if (effDp >= minAlpha && effOp >= minAlpha) anyVisible = true;
      } else if (!m.transparent || m.opacity >= minAlpha) {
        anyVisible = true;
      }
    }
    return anyVisible;
  }
  return true;
}

/**
 * Realtime 3D First-Person Charcoal-on-Cotton-Paper renderer for Quiet Hours.
 * - Mara is ALWAYS in true 3D first-person with sculpted hands, caged brass lantern & charcoal holder
 * - Each chapter mounts its own distinct authored 3D coastal environment (cafe, terraced street,
 *   bus kerb, printworks, stairwell, switchboard office, sea cave, salt flat, open-sea headland
 *   lighthouse, kitchen, rooftop garden)
 * - True 2-pass WebGL NPR charcoal post-processor (wobbly Sobel ink edges + double-stroke contour
 *   + lighting-driven 4-layer cross-hatching + paper tooth + smudge + warm lantern glow)
 * - Bold glowing amber-and-charcoal particle stream curving from Mara's lantern straight to the goal
 */
export class QuietHoursRenderer {
  private readonly glCanvas: HTMLCanvasElement;
  private readonly overlayCanvas: HTMLCanvasElement;
  private readonly overlayCtx: CanvasRenderingContext2D | null;
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly cameraRig: CameraRig;
  private readonly shared: CharcoalSharedUniforms;
  private readonly post: CharcoalPostProcessor;
  private readonly fpRig: FirstPersonRig;
  private readonly particles: ParticleGuidanceSystem;
  private readonly guidance = new GuidanceEnvelope();
  private lastGuidanceIntensity = 0;
  private lastStreamActive = false;
  private lastHelpOpen = false;
  private lastIdleSeconds = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcTmp = new THREE.Vector2();
  private readonly projTmp = new THREE.Vector3();
  private readonly toTargetTmp = new THREE.Vector3();
  private readonly rightTmp = new THREE.Vector3();

  private activeEnv: EnvironmentRig | null = null;
  private activeEnvId: EnvironmentId | null = null;
  private activeChapter: Chapter3DRig | null = null;
  private activeChapterId: MechanicId | null = null;
  private chapterDrawProgress = 0;
  private completionBloom = 0;
  private lastChapterComplete = false;
  private lastTargetWorld = new THREE.Vector3(0, 1.5, -5.8);
  private lastFocusWorld = new THREE.Vector3(0, 1.5, -6.0);
  private hoveredMeta: SketchObjectMeta | null = null;

  private fromEmo: EmotionalState = "overbooked";
  private toEmo: EmotionalState = "overbooked";
  private emoBlend = 1;
  private elapsed = 0;
  private width = 1280;
  private height = 720;
  private lastQuality: GraphicsQuality = "ultra";
  private lastMapped: GraphicsQuality | "" = "";
  private activePreset: QualityPresetId = "ultra";
  private governor = new AdaptiveSession({ storageKey: "quiet-hours/quality", override: "auto" });
  private adaptiveFarScale = 1;
  private pointerX = 0.5;
  private pointerY = 0.5;
  private moveX = 0;
  private moveZ = 0;
  private thumbX = 0;
  private thumbY = 0;
  private lastMoveEnergy = 0;
  private lastPageWasPlay = false;
  private activeCameraProfile: CameraArcProfile = "fp_standing";
  private lastCameraChapterId: MechanicId | null = null;
  private lockedDrawProgress: number | null = null;
  private perfSamples: number[] = [];
  private disposed = false;

  constructor(glCanvas: HTMLCanvasElement, overlayCanvas: HTMLCanvasElement) {
    this.glCanvas = glCanvas;
    this.overlayCanvas = overlayCanvas;
    this.overlayCtx = overlayCanvas.getContext("2d");

    this.gl = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.gl.outputColorSpace = THREE.SRGBColorSpace;
    this.gl.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 180);
    this.cameraRig = createCameraRig();
    this.shared = createSharedUniforms();
    this.post = createCharcoalPostProcessor(this.shared);
    this.fpRig = createFirstPersonRig(this.shared);
    this.particles = createParticleGuidanceSystem(this.shared);

    this.scene.add(this.particles.root);
    this.scene.add(this.camera);
    // Keep edge-line raycast precision tight so neighboring tiles/props don't steal taps
    // (Three.js defaults to a 1.0 world-unit Line threshold).
    this.raycaster.params.Line.threshold = 0.06;

    this.resize(window.innerWidth || 1280, window.innerHeight || 720, "ultra");
  }

  get resolvedQuality(): QualityPresetId {
    return this.activePreset;
  }

  stepGovernor(dtSec: number): void {
    const adaptive = this.governor.step(dtSec);
    if (this.governor.override === "auto" && this.governor.preset !== this.activePreset) {
      this.activePreset = this.governor.preset;
    }
    this.adaptiveFarScale = adaptive.view.farScale;
    const dpr = adaptive.pixelRatio;
    const isLite = this.activePreset === "mobile" || this.activePreset === "low" || adaptive.view.postScale < 0.5;
    this.post.setMobileMode(isLite);
    this.gl.shadowMap.enabled = adaptive.view.shadowScale >= 0.75;
    const far =
      (this.activePreset === "mobile" || this.activePreset === "low" ? 98 : this.activePreset === "medium" ? 140 : 180) *
      this.adaptiveFarScale *
      Math.max(0.55, adaptive.view.lodBias);
    if (Math.abs(this.camera.far - far) > 0.5) {
      this.camera.far = far;
      this.camera.updateProjectionMatrix();
    }
    if (Math.abs(this.gl.getPixelRatio() - dpr) > 0.01) {
      this.gl.setPixelRatio(dpr);
      this.gl.setSize(this.width, this.height, false);
      this.post.resize(this.width, this.height, dpr);
      this.overlayCanvas.width = Math.max(1, Math.round(this.width * dpr));
      this.overlayCanvas.height = Math.max(1, Math.round(this.height * dpr));
      if (this.overlayCtx) this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  resize(width: number, height: number, quality: GraphicsQuality): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const mapped = quality === "standard" ? "medium" : quality;
    if (mapped !== this.lastMapped) {
      this.governor = new AdaptiveSession({
        storageKey: "quiet-hours/quality",
        gpuRenderer: extractGpuRenderer(this.gl.getContext()),
        override: mapped,
      });
      this.lastMapped = mapped;
    }
    this.lastQuality = quality;
    this.activePreset = mapped === "auto" ? this.governor.preset : probeQualityPreset(mapped, extractGpuRenderer(this.gl.getContext()), "ultra").preset;
    const isLite = this.activePreset === "mobile" || this.activePreset === "low";
    const dpr = this.governor.pixelRatio;

    this.gl.setPixelRatio(dpr);
    this.gl.setSize(this.width, this.height, false);
    this.post.setMobileMode(isLite);
    this.post.resize(this.width, this.height, dpr);
    this.camera.far = (isLite ? 98 : this.activePreset === "medium" ? 140 : 180) * this.adaptiveFarScale;
    this.camera.aspect = this.width / Math.max(1, this.height);
    this.camera.fov = this.camera.aspect < 0.8 ? 78 : this.camera.aspect < 1.2 ? 68 : 62;
    this.camera.updateProjectionMatrix();
    this.fpRig.resize(this.width, this.height);
    this.fpRig.setQuality(quality);

    this.overlayCanvas.width = Math.max(1, Math.round(this.width * dpr));
    this.overlayCanvas.height = Math.max(1, Math.round(this.height * dpr));
    if (this.overlayCtx) {
      this.overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  getStageAspect(): number {
    return this.width / Math.max(1, this.height);
  }

  getHoveredMeta(): SketchObjectMeta | null {
    return this.hoveredMeta;
  }

  /** QA helper: lock self-drawing charcoal reveal to an exact stage [0..1] (null resumes normal animation). */
  setDrawProgressLock(value: number | null): void {
    this.lockedDrawProgress = value === null ? null : Math.max(0, Math.min(1, value));
    if (this.lockedDrawProgress !== null) {
      this.chapterDrawProgress = this.lockedDrawProgress;
    }
  }

  getCameraInfo(): {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    profile: CameraArcProfile;
    environment: EnvironmentId | null;
    drawProgress: number;
  } {
    return {
      x: this.cameraRig.position.x,
      y: this.cameraRig.position.y,
      z: this.cameraRig.position.z,
      yaw: this.cameraRig.yaw,
      pitch: this.cameraRig.pitch,
      profile: this.activeCameraProfile,
      environment: this.activeEnvId,
      drawProgress: this.chapterDrawProgress,
    };
  }

  setMoveInput(moveX: number, moveZ: number, thumbX = 0, thumbY = 0): void {
    this.moveX = moveX;
    this.moveZ = moveZ;
    this.thumbX = thumbX;
    this.thumbY = thumbY;
    this.lastMoveEnergy = Math.min(1, Math.hypot(moveX + thumbX, moveZ + thumbY));
  }

  applyLookDelta(dxPx: number, dyPx: number): void {
    this.cameraRig.applyLookDelta(dxPx, dyPx);
  }

  setTargetEmotion(emotion: EmotionalState, snap = false): void {
    if (snap) {
      this.fromEmo = emotion;
      this.toEmo = emotion;
      this.emoBlend = 1;
      return;
    }
    if (emotion !== this.toEmo) {
      this.fromEmo = this.toEmo;
      this.toEmo = emotion;
      this.emoBlend = 0;
      if (this.lastPageWasPlay) {
        this.guidance.pulse(0.65);
      }
    }
  }

  updatePointerFromClient(clientX: number, clientY: number, _active: boolean): [number, number] {
    const rect = this.overlayCanvas.getBoundingClientRect();
    const nx = THREE.MathUtils.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const ny = THREE.MathUtils.clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    this.pointerX = nx;
    this.pointerY = ny;
    this.hoveredMeta = this.raycastNorm(nx, ny);
    return [nx, ny];
  }

  raycastClient(clientX: number, clientY: number): SketchObjectMeta | null {
    const rect = this.overlayCanvas.getBoundingClientRect();
    const nx = THREE.MathUtils.clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    const ny = THREE.MathUtils.clamp((clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    return this.raycastNorm(nx, ny);
  }

  raycastCenter(): SketchObjectMeta | null {
    return this.raycastNorm(0.5, 0.5);
  }

  private raycastNorm(nx: number, ny: number): SketchObjectMeta | null {
    if (!this.activeChapter) return null;
    this.ndcTmp.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndcTmp, this.camera);
    const hits = this.raycaster.intersectObjects(this.activeChapter.interactables, true);
    for (const h of hits) {
      if (!isEffectivelyVisible(h.object)) continue;
      if (!isDrawOnRevealed(h.object, 0.2)) continue;
      let cur: THREE.Object3D | null = h.object;
      while (cur) {
        const meta = cur.userData.sketchInteract as SketchObjectMeta | undefined;
        if (meta) return meta;
        cur = cur.parent;
      }
    }
    return null;
  }

  getInteractableClientPoint(kind: SketchObjectMeta["kind"], index?: number, actionId?: string): { x: number; y: number } | null {
    if (!this.activeChapter) return null;
    for (const obj of this.activeChapter.interactables) {
      if (!isEffectivelyVisible(obj)) continue;
      if (!isDrawOnRevealed(obj, 0.2)) continue;
      const m = obj.userData.sketchInteract as SketchObjectMeta | undefined;
      if (!m || m.kind !== kind) continue;
      if (actionId && m.actionId !== actionId) continue;
      if (index !== undefined && m.index !== index) continue;
      obj.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(obj);
      box.getCenter(this.projTmp);
      this.projTmp.project(this.camera);
      if (this.projTmp.z > 1) return null;
      return {
        x: (this.projTmp.x * 0.5 + 0.5) * this.width,
        y: (-this.projTmp.y * 0.5 + 0.5) * this.height,
      };
    }
    return null;
  }

  pulseGuidance(strength = 0.72): void {
    this.guidance.pulse(strength);
  }

  getDrawProgress(): number {
    return this.chapterDrawProgress;
  }

  getGuidanceDebugState(): {
    rawIntensity: number;
    streamActive: boolean;
    lookAwaySeconds: number;
    counts: ReturnType<ParticleGuidanceSystem["getActiveCounts"]>;
  } {
    return {
      rawIntensity: this.lastGuidanceIntensity,
      streamActive: this.lastStreamActive,
      lookAwaySeconds: this.guidance.currentLookAwaySeconds,
      counts: this.particles.getActiveCounts(),
    };
  }

  triggerReachAndBurst(warm = true): void {
    this.fpRig.triggerReach();
    this.guidance.pulse(0.76);
    this.particles.spawnBurst(this.lastTargetWorld, 30, warm);
  }

  spawnPointerRipple(_nx: number, _ny: number, hit: boolean): void {
    if (hit) {
      this.fpRig.triggerReach();
      this.guidance.pulse(0.72);
    }
    this.particles.spawnBurst(this.lastTargetWorld, hit ? 32 : 12, hit);
  }

  spawnBurst(_nx: number, _ny: number, count = 18): void {
    this.particles.spawnBurst(this.lastTargetWorld, count, true);
  }

  spawnGuidingFilament(_x1: number, _y1: number, _x2: number, _y2: number): void {
    this.guidance.pulse(0.55);
    this.particles.spawnBurst(this.fpRig.lanternWorldPos, 8, true);
  }

  triggerCelebration(_nx: number, _ny: number): void {
    this.completionBloom = 1.0;
    this.guidance.pulse(1.0);
    this.particles.spawnBurst(this.lastFocusWorld, 68, true);
  }

  triggerTransitionGust(_dx: number, _dy: number): void {
    this.guidance.pulse(0.6);
    this.particles.spawnBurst(this.fpRig.lanternWorldPos, 18, true);
  }

  setMaraWalkTarget(_nx: number, _ny: number): void {
    this.fpRig.triggerReach();
  }

  setGhostHintActive(on: boolean): void {
    if (on) this.guidance.pulse(0.8);
  }

  recordDragTrail(_nx: number, _ny: number, _down: boolean): void {
    // Handled natively in 3D via Mara's lantern & particle stream.
  }

  getMovementEnergy(): number {
    return this.lastMoveEnergy;
  }

  private ensureEnvironment(envId: EnvironmentId): EnvironmentRig {
    if (this.activeEnv && this.activeEnvId === envId) {
      return this.activeEnv;
    }
    if (this.activeEnv) {
      this.scene.remove(this.activeEnv.root);
      this.activeEnv.dispose();
      this.activeEnv = null;
    }
    const env = buildEnvironment(envId, this.shared);
    this.activeEnv = env;
    this.activeEnvId = envId;
    this.scene.add(env.root);
    return env;
  }

  private ensureChapter(id: MechanicId): Chapter3DRig {
    if (this.activeChapter && this.activeChapterId === id) {
      return this.activeChapter;
    }
    if (this.activeChapter) {
      this.scene.remove(this.activeChapter.root);
      this.activeChapter.dispose();
      this.activeChapter = null;
    }
    const rig = CHAPTER_3D_BUILDERS[id](this.shared);
    this.activeChapter = rig;
    this.activeChapterId = id;
    this.scene.add(rig.root);
    this.chapterDrawProgress = 0.08;
    this.completionBloom = 0;
    this.lastChapterComplete = false;
    this.cameraRig.resetForChapter();
    if (this.lastPageWasPlay) {
      this.guidance.notifyChapterEnter();
    }
    return rig;
  }

  render(
    dt: number,
    snapshot: SceneSnapshot,
    settings: GameSettings,
    _audioEnergy: AudioEnergyBands,
    page: "title" | "play" | "ending",
    _actIndex: number,
    guidanceContext?: { idleSeconds: number; helpOpen: boolean; helpHighlight?: boolean },
  ): BlendedAtmosphere {
    if (settings.graphicsQuality !== this.lastQuality) {
      this.resize(this.width, this.height, settings.graphicsQuality);
    }

    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const clampedDt = Math.min(2.0, Math.max(0.001, dt));
    const animDt = Math.min(0.05, clampedDt);
    this.elapsed += clampedDt;

    this.setTargetEmotion(page === "ending" ? "grounded" : snapshot.liveEmotion, false);
    this.emoBlend = Math.min(1, this.emoBlend + clampedDt * 1.15);
    const atm = blendAtmosphere(
      PALETTES[this.fromEmo],
      PALETTES[this.toEmo],
      this.emoBlend,
      settings.highContrastInk,
      settings.reducedMotion,
    );

    const isNowPlay = page === "play";
    const envId: EnvironmentId = isNowPlay ? CHAPTER_ENVIRONMENT[snapshot.id] : "title_jetty";
    const env = this.ensureEnvironment(envId);
    const chapter = this.ensureChapter(snapshot.id);

    if (isNowPlay && !this.lastPageWasPlay) {
      this.chapterDrawProgress = this.lockedDrawProgress ?? 0.08;
      this.completionBloom = 0;
      this.lastChapterComplete = false;
      this.cameraRig.resetForChapter();
      this.guidance.notifyChapterEnter();
    } else if (!isNowPlay && this.lastPageWasPlay) {
      this.guidance.resetOffPlay();
    }
    this.lastPageWasPlay = isNowPlay;
    chapter.root.visible = isNowPlay;

    if (this.lockedDrawProgress !== null) {
      this.chapterDrawProgress = this.lockedDrawProgress;
    } else if (isNowPlay) {
      this.chapterDrawProgress = Math.min(1, this.chapterDrawProgress + clampedDt * (settings.reducedMotion ? 1.8 : 0.72));
    } else {
      this.chapterDrawProgress = 1.0;
    }

    if (snapshot.chapterComplete && !this.lastChapterComplete) {
      this.triggerCelebration(0.5, 0.5);
    }
    this.lastChapterComplete = Boolean(snapshot.chapterComplete);
    if (this.completionBloom > 0) {
      this.completionBloom = Math.max(0, this.completionBloom - clampedDt * 0.55);
    }

    // Sync shared NPR shader uniforms
    this.shared.uTime.value = this.elapsed;
    this.shared.uPaperColor.value.set(atm.paperHex);
    this.shared.uInkColor.value.set(atm.inkHex);
    this.shared.uWashColor.value.set(atm.washPrimaryHex);
    this.shared.uAccentColor.value.set(atm.accentHex);
    this.shared.uFogColor.value.set(atm.paperHex);
    const isLite = this.activePreset === "mobile" || this.activePreset === "low";
    this.shared.uFogDensity.value = 0.014 + atm.fogDensity * 0.018 + (isLite ? 0.008 : 0);
    const farReveal = envId === "sea_headland_lighthouse" || envId === "title_jetty" || envId === "salt_flat" ? 46.0 : 28.0;
    this.shared.uWalkRevealFar.value = isLite ? farReveal * 0.76 : farReveal;
    this.shared.uReducedMotion.value = settings.reducedMotion ? 1 : 0;
    this.shared.uHighContrast.value = settings.highContrastInk ? 1 : 0;

    // True FIRST-PERSON camera framing on every single chapter!
    const arc = CHAPTER_CAMERA_ARC[snapshot.id];
    const profileKey: CameraArcProfile = isNowPlay ? arc.profile : "fp_standing";
    const profile = CAMERA_PROFILES[profileKey];
    const isPortrait = this.camera.aspect < 0.8;
    const isSquare = this.camera.aspect < 1.2;
    const fov = isPortrait ? profile.fovPortrait : isSquare ? (profile.fovDesktop + profile.fovPortrait) * 0.5 : profile.fovDesktop;
    const off = isNowPlay ? arc.posOffset : undefined;
    const targetPos: readonly [number, number, number] = isNowPlay
      ? off
        ? [profile.basePos[0] + off[0], profile.basePos[1] + off[1], profile.basePos[2] + off[2]]
        : profile.basePos
      : [0, 1.65, 2.2];
    const targetPitch = isNowPlay
      ? profile.basePitch + (arc.pitchOffset ?? 0)
      : page === "ending"
        ? 0.03
        : -0.02;
    const targetYaw = isNowPlay
      ? profile.baseYaw
      : Math.sin(this.elapsed * 0.16) * (settings.reducedMotion ? 0.02 : 0.08);

    const profileChanged = profileKey !== this.activeCameraProfile || snapshot.id !== this.lastCameraChapterId;
    const snapCamera = profileChanged && clampedDt >= 0.18;
    this.activeCameraProfile = profileKey;
    this.lastCameraChapterId = snapshot.id;
    this.cameraRig.setTarget({ pos: targetPos, yaw: targetYaw, pitch: targetPitch, fov }, snapCamera);
    // Mara's sculpted lantern & charcoal holder remain present in EVERY chapter!
    this.fpRig.setPresence(isNowPlay ? profile.fpPresence : 0.78, snapCamera);

    if (page === "title" || page === "ending") {
      this.cameraRig.update(animDt, 0, 0, 0, 0, this.camera, settings.reducedMotion);
    } else {
      this.cameraRig.update(animDt, this.moveX, this.moveZ, this.thumbX, this.thumbY, this.camera, settings.reducedMotion);
    }
    this.shared.uCameraPos.value.copy(this.cameraRig.position);

    this.fpRig.update(
      animDt,
      this.elapsed,
      this.cameraRig.moveSpeed,
      this.cameraRig.yawVel,
      this.cameraRig.pitchVel,
      settings.reducedMotion,
      this.camera.aspect,
      this.camera.fov,
      this.camera,
    );

    env.update(this.elapsed, atm.bloomWarmth, atm.vignette, settings.reducedMotion);
    setDrawProgressRecursive(env.root, isNowPlay ? Math.max(0.2, this.chapterDrawProgress) : 1.0);

    const syncRes = chapter.sync({
      dt: Math.min(0.5, clampedDt),
      time: this.elapsed,
      drawProgress: this.chapterDrawProgress,
      snapshot,
      hoveredMeta: this.hoveredMeta,
      reducedMotion: settings.reducedMotion,
      completionBloom: this.completionBloom,
    });
    this.lastFocusWorld.copy(syncRes.focusWorldPos);
    this.lastTargetWorld.copy(syncRes.targetHintWorldPos);

    const idleSeconds = guidanceContext?.idleSeconds ?? this.lastIdleSeconds;
    const helpOpen = guidanceContext?.helpOpen ?? this.lastHelpOpen;
    this.lastIdleSeconds = idleSeconds;
    if (helpOpen && !this.lastHelpOpen && isNowPlay) {
      this.guidance.pulse(1.0);
    }
    this.lastHelpOpen = helpOpen;

    this.toTargetTmp.subVectors(this.lastTargetWorld, this.cameraRig.position).normalize();
    const alignDot = THREE.MathUtils.clamp(this.cameraRig.forward.dot(this.toTargetTmp), -1, 1);

    const guidanceState = this.guidance.step({
      dt: clampedDt,
      isPlay: isNowPlay,
      drawProgress: this.chapterDrawProgress,
      idleSeconds,
      alignDot,
      chapterComplete: Boolean(snapshot.chapterComplete),
      helpOpen,
      reducedMotion: settings.reducedMotion,
    });
    this.lastGuidanceIntensity = guidanceState.rawIntensity;
    this.lastStreamActive = guidanceState.streamActive;

    // Gentle warm lantern boost when the guidance envelope pulses
    if (isNowPlay && guidanceState.visualIntensity > 0.05) {
      this.shared.uLanternPower.value += guidanceState.visualIntensity * 0.16;
    }

    this.particles.update({
      dt: clampedDt,
      time: this.elapsed,
      startWorld: this.fpRig.lanternWorldPos,
      targetWorld: this.lastTargetWorld,
      cameraDir: this.cameraRig.forward,
      cameraPos: this.cameraRig.position,
      rainAmount: snapshot.rainOverride ?? atm.rainAmount,
      reducedMotion: settings.reducedMotion,
      emotion: snapshot.liveEmotion,
      quality: settings.graphicsQuality,
      guidance: guidanceState,
      isPlay: isNowPlay,
      helpHighlight: Boolean(guidanceContext?.helpHighlight ?? helpOpen),
    });

    // 2-pass NPR charcoal render (wobbly Sobel edges + 4-layer cross-hatch + paper tooth!)
    // Isolated viewmodel scene renders inside both color & normal passes with cleared depth.
    this.post.render(this.gl, this.scene, this.camera, this.shared, this.chapterDrawProgress, {
      scene: this.fpRig.vmScene,
      camera: this.fpRig.vmCamera,
    });
    this.drawOverlay(atm, page);

    if (t0 > 0) {
      const ms = performance.now() - t0;
      this.perfSamples.push(ms);
      if (this.perfSamples.length > 60) this.perfSamples.shift();
    }
    return atm;
  }

  private drawOverlay(atm: BlendedAtmosphere, page: "title" | "play" | "ending"): void {
    const ctx = this.overlayCtx;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);

    if (page !== "play") return;

    const rx = this.pointerX * this.width;
    const ry = this.pointerY * this.height;
    const hovered = Boolean(this.hoveredMeta);
    ctx.save();
    ctx.strokeStyle = hovered ? atm.accentHex : atm.inkRgba(0.45);
    ctx.lineWidth = hovered ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, hovered ? 14 : 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hovered ? "#ffd274" : atm.inkRgba(0.6);
    ctx.beginPath();
    ctx.arc(rx, ry, hovered ? 3.5 : 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    this.toTargetTmp.subVectors(this.lastTargetWorld, this.cameraRig.position).normalize();
    const dot = this.cameraRig.forward.dot(this.toTargetTmp);
    if (dot < 0.72 && (this.lastGuidanceIntensity > 0.1 || this.lastHelpOpen)) {
      this.rightTmp.crossVectors(this.cameraRig.forward, this.camera.up).normalize();
      const side = this.rightTmp.dot(this.toTargetTmp) >= 0 ? 1 : -1;
      const ax = side > 0 ? this.width - 28 : 28;
      const ay = this.height * 0.5;
      ctx.save();
      ctx.strokeStyle = atm.accentHex;
      ctx.globalAlpha = THREE.MathUtils.clamp((0.72 - dot) * 1.4, 0.2, 0.85);
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ax - side * 12, ay - 16);
      ctx.lineTo(ax, ay);
      ctx.lineTo(ax - side * 12, ay + 16);
      ctx.stroke();
      ctx.restore();
    }
  }

  sampleFrame(): { mean: number; spread: number; colour: number; black: number; white: number } | null {
    const probe = document.createElement("canvas");
    probe.width = 96;
    probe.height = 54;
    const ctx = probe.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(this.glCanvas, 0, 0, 96, 54);
    const { data } = ctx.getImageData(0, 0, 96, 54);
    let sum = 0;
    let sumSq = 0;
    let satSum = 0;
    let black = 0;
    let white = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]! / 255;
      const g = data[i + 1]! / 255;
      const b = data[i + 2]! / 255;
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      sum += lum;
      sumSq += lum * lum;
      satSum += Math.max(r, g, b) - Math.min(r, g, b);
      if (lum < 0.04) black++;
      if (lum > 0.96) white++;
    }
    const mean = sum / n;
    return {
      mean,
      spread: Math.sqrt(Math.max(0, sumSq / n - mean * mean)),
      colour: satSum / n,
      black: black / n,
      white: white / n,
    };
  }

  getGpuStats(): { webglActive: boolean; programs: number; buffers: number; textures: number } {
    const info = this.gl.info;
    return {
      webglActive: !this.gl.getContext().isContextLost(),
      programs: info.programs?.length ?? 1,
      buffers: info.memory.geometries,
      textures: info.memory.textures,
    };
  }

  getPerfStats(): { avgMs: number; fps: number; drawCalls: number; triangles: number } {
    const avgMs =
      this.perfSamples.length > 0 ? this.perfSamples.reduce((a, b) => a + b, 0) / this.perfSamples.length : 16.6;
    return {
      avgMs,
      fps: avgMs > 0 ? Math.min(120, Math.round(1000 / Math.max(avgMs, 1))) : 60,
      drawCalls: this.gl.info.render.calls,
      triangles: this.gl.info.render.triangles,
    };
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.activeChapter) {
      this.scene.remove(this.activeChapter.root);
      this.activeChapter.dispose();
      this.activeChapter = null;
    }
    if (this.activeEnv) {
      this.scene.remove(this.activeEnv.root);
      this.activeEnv.dispose();
      this.activeEnv = null;
    }
    this.fpRig.dispose();
    this.particles.dispose();
    this.post.dispose();
    this.gl.dispose();
    void MECHANICS;
  }
}
