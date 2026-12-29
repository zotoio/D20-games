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
  SCENE_ORDER,
  blendAtmosphere,
} from "../content/index.ts";
import type { GameSettings, GraphicsQuality, SceneSnapshot } from "../world/index.ts";
import * as THREE from "three";
import { type CameraRig, createCameraRig } from "./camera-rig.ts";
import { CHAPTER_3D_BUILDERS, type Chapter3DRig } from "./chapters3d.ts";
import { type FirstPersonRig, createFirstPersonRig } from "./fp-rig.ts";
import { type ParticleGuidanceSystem, createParticleGuidanceSystem } from "./particles.ts";
import { type CharcoalSharedUniforms, createSharedUniforms } from "./shaders.ts";
import type { SketchObjectMeta } from "./sketch-kit.ts";
import { type SaltmereTown, createSaltmereTown } from "./town.ts";

/**
 * Realtime 3D First-Person Charcoal-on-Cotton-Paper renderer for Quiet Hours.
 * - Three.js WebGL scene rendered into #paper-gl
 * - Transparent 2D charcoal reticle, directional breeze hint & vignette on #scene-ink
 * - Animated self-drawing geometry + particle guidance stream + Mara's swinging lantern
 * - Exact 3D raycast interaction against chapter props & diegetic Choice Plinths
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
  private readonly town: SaltmereTown;
  private readonly fpRig: FirstPersonRig;
  private readonly particles: ParticleGuidanceSystem;
  private readonly raycaster = new THREE.Raycaster();
  private readonly ndcTmp = new THREE.Vector2();
  private readonly projTmp = new THREE.Vector3();
  private readonly toTargetTmp = new THREE.Vector3();
  private readonly rightTmp = new THREE.Vector3();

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
  private pointerX = 0.5;
  private pointerY = 0.5;
  private moveX = 0;
  private moveZ = 0;
  private thumbX = 0;
  private thumbY = 0;
  private lastMoveEnergy = 0;
  private isTitleMode = true;
  private lastPageWasPlay = false;
  private activeCameraProfile: CameraArcProfile = "harbour_vista";
  private lastCameraChapterId: MechanicId | null = null;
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
    this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.15, 160);
    this.cameraRig = createCameraRig();
    this.shared = createSharedUniforms();
    this.town = createSaltmereTown(this.shared);
    this.fpRig = createFirstPersonRig(this.shared);
    this.particles = createParticleGuidanceSystem(this.shared);

    this.scene.add(this.town.root);
    this.scene.add(this.particles.root);
    this.camera.add(this.fpRig.root);
    this.scene.add(this.camera);

    this.resize(window.innerWidth || 1280, window.innerHeight || 720, "ultra");
  }

  resize(width: number, height: number, quality: GraphicsQuality): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.lastQuality = quality;
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const cap = quality === "ultra" ? 2.0 : quality === "high" ? 1.5 : 1.0;
    const dpr = Math.min(cap, rawDpr);

    this.gl.setPixelRatio(dpr);
    this.gl.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / Math.max(1, this.height);
    // Wider comfort FOV on tall mobile portrait so all 3 horizontal cottages/signs fit cleanly!
    this.camera.fov = this.camera.aspect < 0.8 ? 78 : this.camera.aspect < 1.2 ? 68 : 60;
    this.camera.updateProjectionMatrix();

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

  getCameraInfo(): { x: number; y: number; z: number; yaw: number; pitch: number; profile: CameraArcProfile } {
    return {
      x: this.cameraRig.position.x,
      y: this.cameraRig.position.y,
      z: this.cameraRig.position.z,
      yaw: this.cameraRig.yaw,
      pitch: this.cameraRig.pitch,
      profile: this.activeCameraProfile,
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
      if (!h.object.visible) continue;
      const meta = h.object.userData.sketchInteract as SketchObjectMeta | undefined;
      if (meta) return meta;
    }
    return null;
  }

  /** Projects a chapter's 3D interactable object center to CSS client pixels (for automated raycast/touch QA). */
  getInteractableClientPoint(kind: SketchObjectMeta["kind"], index?: number, actionId?: string): { x: number; y: number } | null {
    if (!this.activeChapter) return null;
    for (const obj of this.activeChapter.interactables) {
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

  triggerReachAndBurst(warm = true): void {
    this.fpRig.triggerReach();
    this.particles.spawnBurst(this.lastTargetWorld, 28, warm);
  }

  spawnPointerRipple(_nx: number, _ny: number, hit: boolean): void {
    if (hit) this.fpRig.triggerReach();
    this.particles.spawnBurst(this.lastTargetWorld, hit ? 30 : 12, hit);
  }

  spawnBurst(_nx: number, _ny: number, count = 18): void {
    this.particles.spawnBurst(this.lastTargetWorld, count, true);
  }

  spawnGuidingFilament(_x1: number, _y1: number, _x2: number, _y2: number): void {
    this.particles.spawnBurst(this.fpRig.lanternWorldPos, 10, true);
  }

  triggerCelebration(_nx: number, _ny: number): void {
    this.completionBloom = 1.0;
    this.particles.spawnBurst(this.lastFocusWorld, 64, true);
  }

  triggerTransitionGust(_dx: number, _dy: number): void {
    this.particles.spawnBurst(this.fpRig.lanternWorldPos, 24, true);
  }

  setMaraWalkTarget(_nx: number, _ny: number): void {
    this.fpRig.triggerReach();
  }

  setGhostHintActive(_on: boolean): void {
    // Flowing 3D particle guidance stream replaces the legacy 2D ghost hand.
  }

  recordDragTrail(_nx: number, _ny: number, _down: boolean): void {
    // Handled natively in 3D via Mara's swinging lantern & charcoal dust stream.
  }

  getMovementEnergy(): number {
    return this.lastMoveEnergy;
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
    // Start self-drawing charcoal reveal from scratch on arrival!
    this.chapterDrawProgress = 0.08;
    this.completionBloom = 0;
    this.lastChapterComplete = false;
    this.cameraRig.resetForChapter();
    return rig;
  }

  render(
    dt: number,
    snapshot: SceneSnapshot,
    settings: GameSettings,
    _audioEnergy: AudioEnergyBands,
    page: "title" | "play" | "ending",
    _actIndex: number,
  ): BlendedAtmosphere {
    if (settings.graphicsQuality !== this.lastQuality) {
      this.resize(this.width, this.height, settings.graphicsQuality);
    }

    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const clampedDt = Math.min(2.0, Math.max(0.001, dt));
    const animDt = Math.min(0.05, clampedDt);
    this.elapsed += clampedDt;
    this.isTitleMode = page === "title";

    this.setTargetEmotion(page === "ending" ? "grounded" : snapshot.liveEmotion, false);
    this.emoBlend = Math.min(1, this.emoBlend + clampedDt * 1.15);
    const atm = blendAtmosphere(
      PALETTES[this.fromEmo],
      PALETTES[this.toEmo],
      this.emoBlend,
      settings.highContrastInk,
      settings.reducedMotion,
    );

    // Sync shared NPR shader uniforms
    this.shared.uTime.value = this.elapsed;
    this.shared.uPaperColor.value.set(atm.paperHex);
    this.shared.uInkColor.value.set(atm.inkHex);
    this.shared.uWashColor.value.set(atm.washPrimaryHex);
    this.shared.uAccentColor.value.set(atm.accentHex);
    this.shared.uFogColor.value.set(atm.paperHex);
    this.shared.uFogDensity.value = 0.015 + atm.fogDensity * 0.022;
    this.shared.uReducedMotion.value = settings.reducedMotion ? 1 : 0;
    this.shared.uHighContrast.value = settings.highContrastInk ? 1 : 0;

    // Update chapter 3D diorama & animated self-drawing charcoal reveal (hide props behind pure harbour vista on Title/Ending!)
    const chapter = this.ensureChapter(snapshot.id);
    const isNowPlay = page === "play";
    if (isNowPlay && !this.lastPageWasPlay) {
      this.chapterDrawProgress = 0.08;
      this.completionBloom = 0;
      this.lastChapterComplete = false;
      this.cameraRig.resetForChapter();
    }
    this.lastPageWasPlay = isNowPlay;
    chapter.root.visible = isNowPlay;
    this.chapterDrawProgress = isNowPlay
      ? Math.min(1, this.chapterDrawProgress + clampedDt * (settings.reducedMotion ? 1.8 : 0.92))
      : 0.08;

    if (snapshot.chapterComplete && !this.lastChapterComplete) {
      this.triggerCelebration(0.5, 0.5);
    }
    this.lastChapterComplete = Boolean(snapshot.chapterComplete);
    if (this.completionBloom > 0) {
      this.completionBloom = Math.max(0, this.completionBloom - clampedDt * 0.55);
    }

    const arc = CHAPTER_CAMERA_ARC[snapshot.id];
    const profileKey: CameraArcProfile = isNowPlay ? arc.profile : "harbour_vista";
    const profile = CAMERA_PROFILES[profileKey];
    const isPortrait = this.camera.aspect < 0.8;
    const isSquare = this.camera.aspect < 1.2;
    const fov = isPortrait ? profile.fovPortrait : isSquare ? (profile.fovDesktop + profile.fovPortrait) * 0.5 : profile.fovDesktop;
    const off = isNowPlay ? arc.posOffset : undefined;
    const targetPos: readonly [number, number, number] = off
      ? [profile.basePos[0] + off[0], profile.basePos[1] + off[1], profile.basePos[2] + off[2]]
      : profile.basePos;
    const targetPitch = isNowPlay
      ? profile.basePitch + (arc.pitchOffset ?? 0)
      : page === "ending"
        ? 0.04
        : -0.04;
    const targetYaw = isNowPlay
      ? profile.baseYaw
      : Math.sin(this.elapsed * 0.18) * (settings.reducedMotion ? 0.02 : 0.12);
    const profileChanged = profileKey !== this.activeCameraProfile || snapshot.id !== this.lastCameraChapterId;
    const snapCamera = profileChanged && clampedDt >= 0.18;
    this.activeCameraProfile = profileKey;
    this.lastCameraChapterId = snapshot.id;
    this.cameraRig.setTarget({ pos: targetPos, yaw: targetYaw, pitch: targetPitch, fov }, snapCamera);
    this.fpRig.setPresence(isNowPlay ? profile.fpPresence : 0.0, snapCamera);

    // Update camera smoothly along the 5-Act emotional perspective arc
    if (page === "title" || page === "ending") {
      this.cameraRig.update(animDt, 0, 0, 0, 0, this.camera, settings.reducedMotion);
    } else {
      this.cameraRig.update(animDt, this.moveX, this.moveZ, this.thumbX, this.thumbY, this.camera, settings.reducedMotion);
    }

    this.fpRig.update(
      animDt,
      this.elapsed,
      this.cameraRig.moveSpeed,
      this.cameraRig.yawVel,
      this.cameraRig.pitchVel,
      settings.reducedMotion,
    );

    const chapterIdx = Math.max(0, SCENE_ORDER.indexOf(snapshot.id));
    this.town.update(this.elapsed, chapterIdx, Boolean(snapshot.chapterComplete), atm.bloomWarmth, atm.vignette, settings.reducedMotion);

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

      // On Title/Ending, keep particles flowing softly along the harbour horizon arch!
      const isPlay = page === "play";
      this.particles.update(
        clampedDt,
        this.elapsed,
        this.fpRig.lanternWorldPos,
        isPlay ? this.lastTargetWorld : new THREE.Vector3(0, 2.5, -14.2),
        this.cameraRig.forward,
        this.cameraRig.position,
        snapshot.rainOverride ?? atm.rainAmount,
        settings.reducedMotion,
      );

    this.gl.render(this.scene, this.camera);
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

    // Subtle cotton-paper deckle vignette around viewport edges
    const vg = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.48,
      Math.min(this.width, this.height) * 0.34,
      this.width * 0.5,
      this.height * 0.5,
      Math.hypot(this.width, this.height) * 0.56,
    );
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, atm.inkRgba(0.08 + atm.vignette * 0.2));
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.width, this.height);

    if (page !== "play") return;

    // Delicate diegetic lantern reticle (blooms warmly when aiming over any 3D interactable)
    const rx = this.pointerX * this.width;
    const ry = this.pointerY * this.height;
    const hovered = Boolean(this.hoveredMeta);
    ctx.save();
    ctx.strokeStyle = hovered ? atm.accentHex : atm.inkRgba(0.42);
    ctx.lineWidth = hovered ? 2.2 : 1.4;
    ctx.beginPath();
    ctx.arc(rx, ry, hovered ? 14 : 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hovered ? "#ffd274" : atm.inkRgba(0.55);
    ctx.beginPath();
    ctx.arc(rx, ry, hovered ? 3.5 : 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle directional turn-arc on screen edge when player looks away from the 3D objective
    this.toTargetTmp.subVectors(this.lastTargetWorld, this.cameraRig.position).normalize();
    const dot = this.cameraRig.forward.dot(this.toTargetTmp);
    if (dot < 0.72) {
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
    this.town.dispose();
    this.fpRig.dispose();
    this.particles.dispose();
    this.gl.dispose();
    void this.isTitleMode;
    void MECHANICS;
  }
}
