import { InputDeviceDetector, resolveGlyph } from "./device.ts";
import { defineMechanic } from "./mechanic.ts";
import { emptyProgress, type GuidanceStoreData, loadGuidanceStore, saveGuidanceStore } from "./storage.ts";
import type {
  ActiveGuide,
  CodexEntry,
  GuidanceChange,
  GuidanceEvent,
  InputDevice,
  MechanicDef,
  MechanicProgress,
  MechanicStatus,
  StorageLike,
  StruggleOffer,
} from "./types.ts";

export interface GuidanceDirectorOptions<Ctx = unknown> {
  readonly gameId: string;
  readonly mechanics?: readonly MechanicDef<Ctx>[];
  readonly storage?: StorageLike | null;
  readonly deviceDetector?: InputDeviceDetector;
  /** Repeated failures before offering a gentle "show me again" nudge. Default: 3. */
  readonly struggleFailureThreshold?: number;
  /** Idle seconds while an unlocked mechanic is unmastered before gentle re-offer. Default: 14. */
  readonly struggleIdleSeconds?: number;
  /** Cooldown seconds between struggle re-offers for the same mechanic. Default: 22. */
  readonly struggleCooldownSeconds?: number;
  /** Optional clock provider in seconds (defaults to accumulated dt). */
  readonly nowSeconds?: () => number;
  readonly onChange?: (change: GuidanceChange<Ctx>) => void;
}

export class GuidanceDirector<Ctx = unknown> {
  readonly gameId: string;
  readonly deviceDetector: InputDeviceDetector;
  private readonly mechanics: MechanicDef<Ctx>[] = [];
  private readonly byId = new Map<string, MechanicDef<Ctx>>();
  private readonly storage: StorageLike | null | undefined;
  private readonly failureThreshold: number;
  private readonly idleThreshold: number;
  private readonly offerCooldown: number;
  private readonly nowSeconds: (() => number) | undefined;
  private readonly listeners = new Set<(change: GuidanceChange<Ctx>) => void>();

  private store: GuidanceStoreData;
  private clock = 0;
  private active: { mechanicId: string; stepIndex: number; isReplay: boolean } | null = null;
  private readonly queue: string[] = [];
  private offer: { mechanicId: string; reason: "failure" | "idle" | "custom" } | null = null;
  private readonly lastOfferAt = new Map<string, number>();

  constructor(options: GuidanceDirectorOptions<Ctx>) {
    this.gameId = options.gameId;
    this.storage = options.storage;
    this.deviceDetector = options.deviceDetector ?? new InputDeviceDetector();
    this.failureThreshold = Math.max(1, options.struggleFailureThreshold ?? 3);
    this.idleThreshold = Math.max(1, options.struggleIdleSeconds ?? 14);
    this.offerCooldown = Math.max(0, options.struggleCooldownSeconds ?? 22);
    this.nowSeconds = options.nowSeconds;
    this.store = loadGuidanceStore(this.gameId, this.storage);

    if (options.onChange) this.listeners.add(options.onChange);
    if (options.mechanics) this.registerAll(options.mechanics);
  }

  private get time(): number {
    return this.nowSeconds ? this.nowSeconds() : this.clock;
  }

  get device(): InputDevice {
    return this.deviceDetector.device;
  }

  get textScale(): "sm" | "md" | "lg" {
    return this.store.textScale;
  }

  get hintsEnabled(): boolean {
    return this.store.hintsEnabled;
  }

  setTextScale(scale: "sm" | "md" | "lg"): void {
    if (this.store.textScale === scale) return;
    this.store.textScale = scale;
    this.persist();
    this.emit({ reason: "prefs" });
  }

  setHintsEnabled(enabled: boolean): void {
    if (this.store.hintsEnabled === enabled) return;
    this.store.hintsEnabled = enabled;
    this.persist();
    this.emit({ reason: "prefs" });
  }

  subscribe(fn: (change: GuidanceChange<Ctx>) => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  register(raw: MechanicDef<Ctx>): MechanicDef<Ctx> {
    const def = defineMechanic(raw);
    if (this.byId.has(def.id)) {
      const idx = this.mechanics.findIndex((m) => m.id === def.id);
      if (idx >= 0) this.mechanics[idx] = def;
    } else {
      this.mechanics.push(def);
    }
    this.byId.set(def.id, def);
    this.ensureProgress(def.id);
    this.emit({ reason: "register", mechanic: def });
    return def;
  }

  registerAll(list: readonly MechanicDef<Ctx>[]): void {
    for (const def of list) this.register(def);
  }

  getMechanics(): readonly MechanicDef<Ctx>[] {
    return this.mechanics;
  }

  getMechanic(id: string): MechanicDef<Ctx> | undefined {
    return this.byId.get(id);
  }

  getProgress(id: string): MechanicProgress {
    return { ...this.ensureProgress(id) };
  }

  getStatus(id: string): MechanicStatus {
    const p = this.ensureProgress(id);
    if (this.active && this.active.mechanicId === id) return "active";
    if (p.mastered) return "mastered";
    if (!p.unlocked) return "locked";
    if (p.skipped) return "skipped";
    if (p.introduced) return "introduced";
    return "unlocked";
  }

  getActiveGuide(): ActiveGuide<Ctx> | null {
    if (!this.active) return null;
    const mechanic = this.byId.get(this.active.mechanicId);
    if (!mechanic) return null;
    const stepIndex = Math.min(this.active.stepIndex, mechanic.steps.length - 1);
    const step = mechanic.steps[stepIndex];
    if (!step) return null;
    return {
      mechanic,
      stepIndex,
      step,
      isReplay: this.active.isReplay,
    };
  }

  getStruggleOffer(): StruggleOffer<Ctx> | null {
    if (!this.offer) return null;
    const mechanic = this.byId.get(this.offer.mechanicId);
    if (!mechanic) return null;
    return { mechanic, reason: this.offer.reason };
  }

  /** Read-only snapshot of mechanic ids waiting behind the currently active show-how. */
  getQueuedIds(): readonly string[] {
    return [...this.queue];
  }

  getCodexEntries(): CodexEntry<Ctx>[] {
    const dev = this.device;
    return this.mechanics.map((mechanic) => {
      const progress = this.getProgress(mechanic.id);
      const status = this.getStatus(mechanic.id);
      const controlsSource = mechanic.controls ?? mechanic.steps[0]?.glyph ?? "";
      return {
        mechanic,
        status,
        progress,
        controlsLabel: resolveGlyph(controlsSource, dev),
      };
    });
  }

  /**
   * Advances unlock checks, auto-triggers show-how when newly unlocked/triggered,
   * checks active step completion, and updates struggle idle tracking.
   */
  update(ctx: Ctx, dtSeconds = 0, paused = false): void {
    if (paused) return;
    if (dtSeconds > 0) this.clock += dtSeconds;

    this.evaluateUnlocksAndTriggers(ctx);
    this.evaluateActiveStep(ctx);

    if (dtSeconds > 0) {
      this.trackIdleAndStruggle(ctx, dtSeconds);
    }
  }

  /** Feeds a real gameplay event into the director to trigger guides or advance mini-steps. */
  notify(event: GuidanceEvent, ctx: Ctx): void {
    this.evaluateUnlocksAndTriggers(ctx, event);
    this.evaluateActiveStep(ctx, event);
  }

  /** Explicitly unlocks a mechanic (and optionally starts its show-how if not yet introduced). */
  unlock(id: string, autoTrigger = true): boolean {
    const def = this.byId.get(id);
    if (!def) return false;
    const p = this.ensureProgress(id);
    const wasLocked = !p.unlocked;
    if (wasLocked) {
      p.unlocked = true;
      p.lastProgressAt = this.time;
      this.persist();
      this.emit({ reason: "unlock", mechanic: def });
    }
    if (autoTrigger && this.store.hintsEnabled && !p.introduced && !p.mastered && !p.skipped) {
      this.enqueueShowHow(id);
    }
    return wasLocked;
  }

  /** Records a failed attempt or struggle tick on a mechanic; triggers gentle re-offer at threshold. */
  recordFailure(id: string): void {
    const def = this.byId.get(id);
    if (!def) return;
    const p = this.ensureProgress(id);
    if (!p.unlocked || p.mastered) return;
    p.failures += 1;
    this.persist();
    if (this.store.hintsEnabled && p.failures >= this.failureThreshold) {
      this.tryOfferStruggle(def, "failure");
    }
  }

  /** Skips the currently active show-how tutorial (remains replayable from Help Codex). */
  skip(): boolean {
    if (!this.active) return false;
    const def = this.byId.get(this.active.mechanicId);
    const p = this.ensureProgress(this.active.mechanicId);
    p.introduced = true;
    p.skipped = true;
    p.lastProgressAt = this.time;
    this.active = null;
    this.persist();
    this.emit({ reason: "skip", mechanic: def });
    this.pumpQueue();
    return true;
  }

  /** Replays the interactive show-how for any unlocked mechanic (even if mastered or skipped). */
  replay(id: string): boolean {
    const def = this.byId.get(id);
    if (!def) return false;
    const p = this.ensureProgress(id);
    p.unlocked = true;
    p.introduced = true;
    p.showCount += 1;
    p.idleSeconds = 0;
    p.failures = 0;
    p.lastShownAt = this.time;
    p.lastProgressAt = this.time;
    this.active = { mechanicId: id, stepIndex: 0, isReplay: true };
    if (this.offer?.mechanicId === id) {
      this.offer = null;
    }
    this.persist();
    this.emit({ reason: "replay", mechanic: def, stepIndex: 0, isReplay: true });
    return true;
  }

  acceptStruggleOffer(): boolean {
    if (!this.offer) return false;
    const id = this.offer.mechanicId;
    this.offer = null;
    return this.replay(id);
  }

  dismissStruggleOffer(): void {
    if (!this.offer) return;
    const def = this.byId.get(this.offer.mechanicId);
    this.lastOfferAt.set(this.offer.mechanicId, this.time);
    if (def) {
      const p = this.ensureProgress(def.id);
      p.idleSeconds = 0;
      p.failures = 0;
    }
    this.offer = null;
    this.persist();
    this.emit({ reason: "dismiss-offer", mechanic: def });
  }

  resetProgress(): void {
    this.active = null;
    this.queue.length = 0;
    this.offer = null;
    this.lastOfferAt.clear();
    this.store = {
      version: 1,
      gameId: this.gameId,
      textScale: this.store.textScale,
      hintsEnabled: this.store.hintsEnabled,
      mechanics: {},
    };
    for (const def of this.mechanics) this.ensureProgress(def.id);
    this.persist();
    this.emit({ reason: "reset" });
  }

  dispose(): void {
    this.listeners.clear();
    this.deviceDetector.dispose();
  }

  private ensureProgress(id: string): MechanicProgress {
    let entry = this.store.mechanics[id];
    if (!entry) {
      entry = emptyProgress();
      this.store.mechanics[id] = entry;
    }
    return entry;
  }

  private evaluateUnlocksAndTriggers(ctx: Ctx, event?: GuidanceEvent): void {
    for (const def of this.mechanics) {
      const p = this.ensureProgress(def.id);
      if (!p.unlocked) {
        const shouldUnlock = def.unlockedWhen ? def.unlockedWhen(ctx) : true;
        if (shouldUnlock) {
          p.unlocked = true;
          p.lastProgressAt = this.time;
          this.persist();
          this.emit({ reason: "unlock", mechanic: def });
        }
      }

      if (p.unlocked && !p.introduced && !p.mastered && !p.skipped && this.store.hintsEnabled) {
        const shouldTrigger = def.triggerWhen
          ? def.triggerWhen(ctx, event)
          : def.unlockedWhen
            ? def.unlockedWhen(ctx)
            : true;
        if (shouldTrigger) {
          this.enqueueShowHow(def.id);
        }
      }
    }
  }

  private enqueueShowHow(id: string): void {
    if (this.active?.mechanicId === id || this.queue.includes(id)) return;
    if (!this.active) {
      this.startShowHow(id);
    } else {
      this.queue.push(id);
    }
  }

  private startShowHow(id: string): void {
    const def = this.byId.get(id);
    if (!def) return;
    const p = this.ensureProgress(id);
    p.unlocked = true;
    p.introduced = true;
    p.showCount += 1;
    p.idleSeconds = 0;
    p.lastShownAt = this.time;
    p.lastProgressAt = this.time;
    this.active = { mechanicId: id, stepIndex: 0, isReplay: false };
    this.persist();
    this.emit({ reason: "start", mechanic: def, stepIndex: 0, isReplay: false });
  }

  private pumpQueue(): void {
    if (this.active || !this.store.hintsEnabled) return;
    while (this.queue.length > 0) {
      const nextId = this.queue.shift()!;
      const p = this.ensureProgress(nextId);
      if (!p.mastered && !p.skipped && this.byId.has(nextId)) {
        this.startShowHow(nextId);
        return;
      }
    }
  }

  private evaluateActiveStep(ctx: Ctx, event?: GuidanceEvent): void {
    if (!this.active) return;
    const def = this.byId.get(this.active.mechanicId);
    if (!def) {
      this.active = null;
      return;
    }

    const step = def.steps[this.active.stepIndex];
    if (!step) return;

    const eventMatched = Boolean(step.completeOnEvent && event && event.type === step.completeOnEvent);
    const predicateMatched = Boolean(step.completeWhen?.(ctx, event));
    if (!eventMatched && !predicateMatched) return;

    const p = this.ensureProgress(def.id);
    p.idleSeconds = 0;
    p.failures = 0;
    p.lastProgressAt = this.time;

    if (this.active.stepIndex + 1 < def.steps.length) {
      this.active.stepIndex += 1;
      this.persist();
      this.emit({ reason: "step", mechanic: def, stepIndex: this.active.stepIndex, isReplay: this.active.isReplay });
    } else {
      const wasReplay = this.active.isReplay;
      p.mastered = true;
      p.skipped = false;
      this.active = null;
      if (this.offer?.mechanicId === def.id) this.offer = null;
      this.persist();
      this.emit({ reason: "master", mechanic: def, isReplay: wasReplay });
      this.pumpQueue();
    }
  }

  private trackIdleAndStruggle(ctx: Ctx, dtSeconds: number): void {
    if (!this.store.hintsEnabled || this.offer) return;

    if (this.active) {
      const def = this.byId.get(this.active.mechanicId);
      if (!def) return;
      const p = this.ensureProgress(def.id);
      p.idleSeconds += dtSeconds;
      if (def.struggleWhen?.(ctx, p)) {
        this.tryOfferStruggle(def, "custom");
      } else if (p.idleSeconds >= this.idleThreshold) {
        this.tryOfferStruggle(def, "idle");
      }
      return;
    }

    // Also notice skipped-but-unmastered mechanics if player gets stuck on them.
    for (const def of this.mechanics) {
      const p = this.ensureProgress(def.id);
      if (!p.unlocked || p.mastered) continue;
      if (def.struggleWhen?.(ctx, p)) {
        this.tryOfferStruggle(def, "custom");
        return;
      }
    }
  }

  private tryOfferStruggle(def: MechanicDef<Ctx>, reason: "failure" | "idle" | "custom"): void {
    const last = this.lastOfferAt.get(def.id);
    if (last !== undefined && this.time - last < this.offerCooldown) return;
    if (this.offer?.mechanicId === def.id) return;
    this.lastOfferAt.set(def.id, this.time);
    this.offer = { mechanicId: def.id, reason };
    this.emit({ reason: "struggle", mechanic: def });
  }

  private persist(): void {
    saveGuidanceStore(this.store, this.storage);
  }

  private emit(change: GuidanceChange<Ctx>): void {
    for (const fn of this.listeners) fn(change);
  }
}
