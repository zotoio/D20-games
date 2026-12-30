import * as THREE from "three";
import { CHAPTER_VISUALS, MECHANICS, type MechanicId } from "../content/index.ts";
import type { DrawPrimitive, SceneSnapshot } from "../world/index.ts";
import { type CharcoalSharedUniforms, createBeamMaterial } from "./shaders.ts";
import {
  type SketchObjectMeta,
  animateTownsfolk,
  disposeObjectTree,
  makeCafeChair3D,
  makeCafeTable3D,
  makeChoicePlinth3D,
  makeCloud3D,
  makeCoastalHouse3D,
  makeHarbourCat3D,
  makeKettle3D,
  makeLantern3D,
  makePaperSignMesh,
  makePocketWatch3D,
  makeSketchPart,
  makeTeaCup3D,
  makeTownsfolk3D,
  makeWashingLine3D,
  makeWetDog3D,
  makeWoodenBoat3D,
  setBloomRecursive,
  setDrawProgressRecursive,
  setHoverRecursive,
  setPartColorRecursive,
  tagInteractable,
  updatePaperSignMesh,
} from "./sketch-kit.ts";
import {
  buildCrowdedTable,
  buildDarkHall,
  buildOpenDoor,
  buildStormPane,
  buildUnquietBed,
} from "./night-rooms.ts";

export interface ChapterSyncContext {
  dt: number;
  time: number;
  drawProgress: number;
  snapshot: SceneSnapshot;
  hoveredMeta: SketchObjectMeta | null;
  reducedMotion: boolean;
  completionBloom: number;
}

export interface ChapterSyncResult {
  focusWorldPos: THREE.Vector3;
  targetHintWorldPos: THREE.Vector3;
}

export interface Chapter3DRig {
  readonly id: MechanicId | string;
  readonly root: THREE.Group;
  readonly interactables: THREE.Object3D[];
  sync(ctx: ChapterSyncContext): ChapterSyncResult;
  dispose(): void;
}

type BuilderFn = (shared: CharcoalSharedUniforms) => Chapter3DRig;

function findRects(prims: readonly DrawPrimitive[]) {
  return prims.filter((p): p is Extract<DrawPrimitive, { kind: "rect" }> => p.kind === "rect");
}
function findCircles(prims: readonly DrawPrimitive[]) {
  return prims.filter((p): p is Extract<DrawPrimitive, { kind: "circle" }> => p.kind === "circle");
}
function findBeams(prims: readonly DrawPrimitive[]) {
  return prims.filter((p): p is Extract<DrawPrimitive, { kind: "beam" }> => p.kind === "beam");
}

function isSameMeta(a: SketchObjectMeta | null, b: SketchObjectMeta | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.choiceId || b.choiceId) return a.choiceId === b.choiceId;
  if (a.actionId || b.actionId) return a.actionId === b.actionId;
  return a.index === b.index;
}

/** Shared wrapper creating diegetic 3D Choice Plinths right beside/ahead of every chapter's goal. */
function wrapWithChoices(
  id: MechanicId | string,
  shared: CharcoalSharedUniforms,
  stageRoot: THREE.Group,
  stageInteractables: THREE.Object3D[],
  syncStage: (ctx: ChapterSyncContext) => ChapterSyncResult,
): Chapter3DRig {
  const root = new THREE.Group();
  root.add(stageRoot);

  const meta = MECHANICS[id as MechanicId];
  const vis = CHAPTER_VISUALS[id as MechanicId];
  const choiceGroup = new THREE.Group();
  const choicePlinths: THREE.Group[] = [];
  const effects = meta?.effects ?? [];
  const spread = effects.length >= 3 ? 2.4 : 2.1;

  for (let i = 0; i < effects.length; i++) {
    const eff = effects[i]!;
    const cv = vis?.choices[eff.id];
    const x = (i - (effects.length - 1) * 0.5) * spread;
    const z = -2.2 - Math.abs(x) * 0.14;
    const accent = eff.stance === "honest" || eff.stance === "reconciled" ? "#d9a24e" : "#6f8091";
    const plinth = makeChoicePlinth3D(shared, cv?.shortLabel ?? eff.id, cv?.icon ?? "○", accent, {
      kind: "choice",
      choiceId: eff.id,
      index: i,
      label: cv?.shortLabel ?? eff.id,
    });
    plinth.position.set(x, 0, z);
    choiceGroup.add(plinth);
    choicePlinths.push(plinth);
    stageInteractables.push(plinth);
  }
  root.add(choiceGroup);

  let choiceDraw = 0;
  return {
    id,
    root,
    interactables: stageInteractables,
    sync(ctx) {
      const res = syncStage(ctx);
      setDrawProgressRecursive(stageRoot, ctx.drawProgress);
      const showChoices = Boolean(ctx.snapshot.chapterComplete || ctx.snapshot.readyToResolve);
      const targetC = showChoices ? 1 : 0;
      choiceDraw += (targetC - choiceDraw) * Math.min(1, ctx.dt * 4.5);
      choiceGroup.visible = choiceDraw > 0.08;
      choiceGroup.userData.drawProgress = choiceDraw;
      setDrawProgressRecursive(choiceGroup, choiceDraw);
      for (let i = 0; i < choicePlinths.length; i++) {
        const pl = choicePlinths[i]!;
        const hovered = isSameMeta(ctx.hoveredMeta, pl.userData.sketchInteract as SketchObjectMeta);
        const eff = effects[i]!;
        const suggested = ctx.snapshot.suggestedChoiceId === eff.id && ctx.snapshot.chapterComplete;
        setHoverRecursive(pl, hovered ? 1 : suggested ? 0.48 + Math.sin(ctx.time * 4) * 0.2 : 0);
        setBloomRecursive(pl, ctx.completionBloom * (suggested ? 0.8 : 0.3));
        const bob = ctx.reducedMotion ? 0 : Math.sin(ctx.time * 2 + i * 1.1) * 0.025;
        pl.position.y = bob + (hovered ? 0.08 : 0);
      }
      if (ctx.snapshot.chapterComplete && choicePlinths.length > 0) {
        const sugIdx = Math.max(
          0,
          effects.findIndex((e) => e.id === ctx.snapshot.suggestedChoiceId),
        );
        const sp = choicePlinths[sugIdx]!;
        res.targetHintWorldPos.set(sp.position.x, sp.position.y + 1.35, sp.position.z);
      }
      return res;
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}

/** 1. Booked Floor — 12 crowded bistro café tables & bentwood chairs inside the Harbour Diner. */
const buildBookedFloor: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const tables: THREE.Group[] = [];
  const cups: THREE.Group[] = [];
  const cards: THREE.Mesh[] = [];
  const goalRings: THREE.Mesh[] = [];
  const goalBeacons: THREE.Mesh[] = [];
  const SUGGESTED_CLEAR = new Set([1, 5, 9]);
  const times = ["19:30", "20:00", "20:30", "21:00", "21:15", "21:30", "21:45", "22:00", "22:15", "22:30", "22:45", "23:00"];

  const cat = makeHarbourCat3D(shared, 1.15);
  cat.position.set(4.1, 0, -4.6);
  cat.rotation.y = -0.5;
  root.add(cat);
  const tomas = makeTownsfolk3D(shared, "#495663", "#c89658", 1.18);
  tomas.position.set(-4.35, 0, -6.2);
  tomas.rotation.y = 0.55;
  root.add(tomas);

  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      const idx = r * 4 + c;
      const g = new THREE.Group();
      const bistro = makeCafeTable3D(shared, 0.56);
      const chair = makeCafeChair3D(shared);
      chair.position.set(0, 0, -0.58);
      chair.rotation.y = Math.PI + (idx % 2 === 0 ? 0.14 : -0.14);
      const cup = makeTeaCup3D(shared, 0.92);
      cup.position.set(-0.22, 0.82, 0.08);
      const card = makePaperSignMesh(times[idx]!, { width: 0.68, height: 0.3, accent: SUGGESTED_CLEAR.has(idx) ? "#d99838" : "#b85c42" });
      card.position.set(0.14, 1.16, 0.02);

      // Pulsing golden halo ring & floating ember diamond clearly identifying the 3 suggested tables to clear!
      const ringMat = new THREE.MeshBasicMaterial({
        color: "#f8cb66",
        transparent: true,
        opacity: SUGGESTED_CLEAR.has(idx) ? 0.85 : 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.78, 28), ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = 0.81;
      ring.userData.skipEdgePass = true;

      const beaconMat = new THREE.MeshBasicMaterial({
        color: "#ffda78",
        transparent: true,
        opacity: SUGGESTED_CLEAR.has(idx) ? 0.92 : 0.0,
        depthWrite: false,
      });
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), beaconMat);
      beacon.position.set(0, 1.54, 0);
      beacon.userData.skipEdgePass = true;

      g.add(bistro, chair, cup, card, ring, beacon);
      const simX = 0.22 + c * 0.18;
      const simY = 0.305 + r * 0.2;
      tagInteractable(g, { kind: "target", index: idx, simClick: [simX, simY], label: times[idx] });
      g.position.set((c - 1.5) * 1.48, 0, -4.4 - r * 1.72);
      root.add(g);
      tables.push(g);
      cups.push(cup);
      cards.push(card);
      goalRings.push(ring);
      goalBeacons.push(beacon);
      interactables.push(g);
    }
  }

  const focus = new THREE.Vector3(0, 1.1, -6.2);
  const hint = new THREE.Vector3(0, 1.1, -5.0);
  return wrapWithChoices("booked_floor", shared, root, interactables, (ctx) => {
    animateTownsfolk(tomas, ctx.time, 0.4, ctx.reducedMotion);
    const rects = findRects(ctx.snapshot.primitives);
    const done = Boolean(ctx.snapshot.chapterComplete);
    let nextSuggested = -1;
    let firstBusy = -1;
    for (let i = 0; i < 12; i++) {
      const r = i >> 2;
      const c = i & 3;
      const rect = rects[i];
      const free = rect?.fill === "void";
      const isGoal = !done && !free && SUGGESTED_CLEAR.has(i);
      if (isGoal && nextSuggested < 0) nextSuggested = i;
      if (!free && firstBusy < 0) firstBusy = i;
      const tbl = tables[i]!;
      const spreadX = done ? 1.98 : free ? 1.84 : 1.42;
      const targetX = (c - 1.5) * spreadX;
      const targetZ = -4.4 - r * (done ? 2.15 : 1.65);
      tbl.position.x += (targetX - tbl.position.x) * Math.min(1, ctx.dt * 4);
      tbl.position.z += (targetZ - tbl.position.z) * Math.min(1, ctx.dt * 4);
      const hovered = isSameMeta(ctx.hoveredMeta, tbl.userData.sketchInteract as SketchObjectMeta);
      const pulse = ctx.reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(ctx.time * 4.2 + i * 0.9);
      tbl.position.y = (free ? -0.14 : isGoal ? 0.04 + pulse * 0.04 : 0) + (hovered ? 0.1 : 0);
      setPartColorRecursive(tbl.children[0]!, free ? "#98b09a" : isGoal ? "#f6d99a" : "#e6dac4");
      setHoverRecursive(tbl, hovered ? 1 : isGoal ? 0.25 + pulse * 0.35 : 0);
      setBloomRecursive(tbl, free ? 0.45 + ctx.completionBloom * 0.5 : isGoal ? 0.15 + pulse * 0.2 : 0);

      const ring = goalRings[i]!;
      ring.visible = isGoal;
      if (isGoal) {
        ring.scale.setScalar(0.92 + pulse * 0.16);
        (ring.material as THREE.MeshBasicMaterial).opacity = 0.58 + pulse * 0.34;
      }
      const beacon = goalBeacons[i]!;
      beacon.visible = isGoal;
      if (isGoal) {
        beacon.position.y = 1.52 + (ctx.reducedMotion ? 0 : Math.sin(ctx.time * 3.1 + i) * 0.08);
        beacon.rotation.y = ctx.time * 1.4 + i;
      }

      cards[i]!.visible = !free;
      cups[i]!.rotation.y = ctx.time * (free ? 0.4 : 0.05) + i;
      if (!free) {
        updatePaperSignMesh(cards[i]!, times[i]!, {
          bg: isGoal ? "rgba(255, 240, 198, 0.96)" : "rgba(248, 240, 226, 0.88)",
          accent: isGoal ? "#d99228" : "#b85c42",
        });
      }
    }
    const tail = cat.getObjectByName("tail");
    if (tail && !ctx.reducedMotion) tail.rotation.z = 0.55 + Math.sin(ctx.time * 3.1) * 0.25;
    const targetIdx = nextSuggested >= 0 ? nextSuggested : firstBusy >= 0 ? firstBusy : 0;
    const tg = tables[targetIdx]!;
    hint.set(tg.position.x, tg.position.y + 1.25, tg.position.z);
    return { focusWorldPos: focus.clone(), targetHintWorldPos: hint.clone() };
  });
};

/** 2. Split Shift — Two doorways pulled apart; merge them into one warm hearth or work each room. */
const buildSplitShift: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  const leftRoom = new THREE.Group();
  leftRoom.add(makeCoastalHouse3D(shared, 2.3, 3.1, 2.0, "#4b5a68", "#e8dfd0"));
  const leftSign = makePaperSignMesh("Voice Room", { width: 1.5, height: 0.48, accent: "#5f7f94" });
  leftSign.position.set(0, 2.35, 1.08);
  leftRoom.add(leftSign);
  leftRoom.position.set(-2.9, 0, -6.4);
  tagInteractable(leftRoom, { kind: "target", index: 0, simClick: [0.26, 0.34], label: "Voice Room" });
  root.add(leftRoom);
  interactables.push(leftRoom);

  const rightRoom = new THREE.Group();
  rightRoom.add(makeCoastalHouse3D(shared, 2.3, 3.1, 2.0, "#6c5548", "#e8dfd0"));
  const rightSign = makePaperSignMesh("Hands Room", { width: 1.5, height: 0.48, accent: "#b87a52" });
  rightSign.position.set(0, 2.35, 1.08);
  rightRoom.add(rightSign);
  rightRoom.position.set(2.9, 0, -6.4);
  tagInteractable(rightRoom, { kind: "target", index: 1, simClick: [0.74, 0.34], label: "Hands Room" });
  root.add(rightRoom);
  interactables.push(rightRoom);

  // Central Merge Arch / Bell (cancel_clash) — one coat fits both rooms!
  const mergeBell = new THREE.Group();
  const arch = makeSketchPart(shared, new THREE.TorusGeometry(0.85, 0.14, 6, 16, Math.PI), { color: "#d9a24e", wash: 0.85 });
  arch.position.y = 1.65;
  const lamp = makeLantern3D(shared, "#ffd47e", 1.15);
  lamp.position.y = 2.05;
  const sign = makePaperSignMesh("Merge Both", { width: 1.35, height: 0.42, accent: "#d9a24e" });
  sign.position.set(0, 1.15, 0.15);
  mergeBell.add(arch, lamp, sign);
  mergeBell.position.set(0, 0, -6.1);
  tagInteractable(mergeBell, { kind: "action", actionId: "cancel_clash", index: 2, label: "Merge Both" });
  root.add(mergeBell);
  interactables.push(mergeBell);

  return wrapWithChoices("split_shift", shared, root, interactables, (ctx) => {
    const done = Boolean(ctx.snapshot.chapterComplete);
    const gap = done ? 1.18 : 2.95 + Math.sin(ctx.time * 1.4) * (ctx.reducedMotion ? 0 : 0.18);
    leftRoom.position.x += (-gap - leftRoom.position.x) * Math.min(1, ctx.dt * 4);
    rightRoom.position.x += (gap - rightRoom.position.x) * Math.min(1, ctx.dt * 4);
    for (const obj of [leftRoom, rightRoom, mergeBell]) {
      const hov = isSameMeta(ctx.hoveredMeta, obj.userData.sketchInteract as SketchObjectMeta);
      setHoverRecursive(obj, hov ? 1 : 0);
      setBloomRecursive(obj, done ? 0.5 + ctx.completionBloom * 0.4 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -6.2), targetHintWorldPos: new THREE.Vector3(0, 2.05, -6.0) };
  });
};

/** 3. Drifting Stop — Sliding bus shelter, dashed 22:10 Kerb Anchor, hydrangeas & overhead pocket watch. */
const buildDriftingStop: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  // True Kerb Anchor post on the left
  const kerb = new THREE.Group();
  const post = makeSketchPart(shared, new THREE.CylinderGeometry(0.1, 0.12, 2.0, 6), { color: "#54765a", wash: 0.85 });
  post.position.y = 1.0;
  const kSign = makePaperSignMesh("22:10 Kerb", { width: 1.35, height: 0.46, accent: "#54765a" });
  kSign.position.set(0, 2.25, 0);
  kerb.add(post, kSign);
  kerb.position.set(-2.5, 0, -6.0);
  tagInteractable(kerb, { kind: "target", index: 0, simClick: [0.29, 0.52], label: "22:10 Kerb" });
  root.add(kerb);
  interactables.push(kerb);

  // Drifting iron & glass bus stop shelter
  const shelter = new THREE.Group();
  const glass = makeSketchPart(shared, new THREE.BoxGeometry(2.4, 2.1, 0.2), { color: "#c2d4d2", wash: 0.58, opacity: 0.78 });
  glass.position.y = 1.05;
  const roof = makeSketchPart(shared, new THREE.BoxGeometry(2.8, 0.24, 1.35), { color: "#4e6b5c", wash: 0.88 });
  roof.position.set(0, 2.22, 0.42);
  const bench = makeSketchPart(shared, new THREE.BoxGeometry(1.9, 0.16, 0.55), { color: "#8a684a", wash: 0.88 });
  bench.position.set(0, 0.55, 0.35);
  const board = makePaperSignMesh("STOP 7", { subtext: "21:40", width: 1.25, height: 0.58, accent: "#7c5348" });
  board.position.set(0, 1.68, 0.16);
  shelter.add(glass, roof, bench, board);
  shelter.position.set(0.4, 0, -6.2);
  root.add(shelter);

  // Pocket watch overhead (tap to nudge +/-10m)
  const watch = makePocketWatch3D(shared, 0.92);
  watch.position.set(0, 3.6, -6.0);
  tagInteractable(watch, { kind: "target", index: 1, simClick: [0.5, 0.25], label: "Pocket Watch" });
  root.add(watch);
  interactables.push(watch);

  // Mrs. Hale's hydrangea bush on right
  const bush = new THREE.Group();
  for (const [bx, by, br, col] of [
    [-0.45, 0.55, 0.55, "#6b8b70"],
    [0, 0.78, 0.64, "#5f7d65"],
    [0.45, 0.52, 0.52, "#7c94b4"],
  ] as const) {
    const p = makeSketchPart(shared, new THREE.IcosahedronGeometry(br, 1), { color: col, wash: 0.86 });
    p.position.set(bx, by, 0);
    bush.add(p);
  }
  bush.position.set(3.2, 0, -6.0);
  tagInteractable(bush, { kind: "target", index: 2, simClick: [0.78, 0.58], label: "Hydrangeas" });
  root.add(bush);
  interactables.push(bush);

  return wrapWithChoices("drifting_stop", shared, root, interactables, (ctx) => {
    const stopRect = findRects(ctx.snapshot.primitives).find((r) => r.label === "STOP 7");
    const nx = stopRect ? stopRect.x + stopRect.w * 0.5 : 0.6;
    const sub = stopRect?.sublabel ?? "21:40";
    const honest = sub === "22:10" || Boolean(ctx.snapshot.chapterComplete);
    const targetX = (nx - 0.5) * 8.2;
    shelter.position.x += (targetX - shelter.position.x) * Math.min(1, ctx.dt * 4.5);
    updatePaperSignMesh(board, "STOP 7", { subtext: sub, accent: honest ? "#4f7252" : "#b85c42" });
    const minH = watch.getObjectByName("minuteHand");
    if (minH) minH.rotation.z = -(ctx.time * (honest ? 0.2 : 1.1));
    for (const obj of [kerb, watch, bush]) {
      setHoverRecursive(obj, isSameMeta(ctx.hoveredMeta, obj.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    }
    setBloomRecursive(shelter, honest ? 0.5 + ctx.completionBloom * 0.4 : 0);
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -6.2), targetHintWorldPos: new THREE.Vector3(kerb.position.x, 2.1, kerb.position.z) };
  });
};

/** 4. Choir of Machines — 4 towering letterpress drums with falling note spheres. */
const buildChoirOfMachines: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const drums: THREE.Group[] = [];
  const names = ["PRESS", "FOLDER", "GUILLOTINE", "ROLLER"];
  const notePool: THREE.Group[] = [];

  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const cyl = makeSketchPart(shared, new THREE.CylinderGeometry(0.62, 0.62, 1.65, 12), { color: "#4e5662", wash: 0.88 });
    cyl.rotation.z = Math.PI * 0.5;
    cyl.position.y = 1.45;
    const stand = makeSketchPart(shared, new THREE.BoxGeometry(1.4, 1.1, 0.72), { color: "#cdc4b4", wash: 0.82 });
    stand.position.y = 0.55;
    const sign = makePaperSignMesh(names[i]!, { width: 1.25, height: 0.4 });
    sign.position.set(0, 2.75, 0);
    g.add(cyl, stand, sign);
    g.position.set((i - 1.5) * 1.95, 0, -6.0);
    tagInteractable(g, { kind: "target", index: i, simClick: [0.215 + i * 0.18, 0.74], label: names[i] });
    root.add(g);
    drums.push(g);
    interactables.push(g);
  }

  for (let n = 0; n < 8; n++) {
    const orb = makeLantern3D(shared, "#f0c25e", 0.72);
    orb.visible = false;
    root.add(orb);
    notePool.push(orb);
  }

  return wrapWithChoices("choir_of_machines", shared, root, interactables, (ctx) => {
    const circles = findCircles(ctx.snapshot.primitives);
    for (let i = 0; i < notePool.length; i++) {
      const c = circles[i];
      const orb = notePool[i]!;
      if (c) {
        orb.visible = true;
        orb.position.set((c.x - 0.5) * 9.8, 4.4 - c.y * 3.1, -5.4);
      } else {
        orb.visible = false;
      }
    }
    const done = Boolean(ctx.snapshot.chapterComplete);
    for (let i = 0; i < 4; i++) {
      const hov = isSameMeta(ctx.hoveredMeta, drums[i]!.userData.sketchInteract as SketchObjectMeta);
      drums[i]!.children[0]!.rotation.x += ctx.dt * (done ? 0.8 : 2.6 + i * 0.25);
      drums[i]!.position.y = hov ? 0.12 : 0;
      setHoverRecursive(drums[i]!, hov ? 1 : 0);
      setBloomRecursive(drums[i]!, done ? 0.48 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -6.0), targetHintWorldPos: new THREE.Vector3(drums[0]!.position.x, 1.8, -5.5) };
  });
};

/** 5. Misheard Street — 3 coastal cottages with EXACT horizontal hanging signs (index 0, 1, 2). */
const buildMisheardStreet: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const houses: THREE.Group[] = [];
  const signs: THREE.Group[] = [];
  const signMeshes: THREE.Mesh[] = [];
  const xs = [-2.35, 0, 2.35];
  const simXs = [0.265, 0.505, 0.745];

  root.add(makeWashingLine3D(shared, -4.4, 4.4, 4.5, -6.2, 6));
  const nora = makeTownsfolk3D(shared, "#6a4c44", "#d9a24e", 1.1);
  nora.position.set(-4.3, 0, -5.2);
  nora.rotation.y = 0.5;
  root.add(nora);

  for (let i = 0; i < 3; i++) {
    const h = makeCoastalHouse3D(shared, 1.95, 2.9, 1.7, "#4c5660", "#ece4d6");
    h.position.set(xs[i]!, 0, -7.2);
    root.add(h);
    houses.push(h);

    const sg = new THREE.Group();
    const plate = makePaperSignMesh(`Sign ${i + 1}`, { width: 1.95, height: 0.68, accent: "#b85c42" });
    sg.add(plate);
    sg.position.set(xs[i]!, 4.55, -5.85);
    tagInteractable(sg, { kind: "target", index: i, simClick: [simXs[i]!, 0.36], label: `Sign ${i + 1}` });
    root.add(sg);
    signs.push(sg);
    signMeshes.push(plate);
    interactables.push(sg);
  }

  return wrapWithChoices("misheard_street", shared, root, interactables, (ctx) => {
    animateTownsfolk(nora, ctx.time, 0.8, ctx.reducedMotion);
    const signRects = findRects(ctx.snapshot.primitives).filter((r) => r.y < 0.4 && r.h < 0.16);
    let nextWrong = -1;
    for (let i = 0; i < 3; i++) {
      const sr = signRects[i];
      const real = sr?.fill === "paper";
      if (!real && nextWrong < 0) nextWrong = i;
      const lbl = sr?.label ?? `Sign ${i + 1}`;
      const shortLbl = lbl
        .replace(/^(REAL VERSE|MISHEARD):\s*/, "")
        .replace(/["'“”]/g, "")
        .trim()
        .split(/\s+/)
        .slice(0, 3)
        .join(" ");
      updatePaperSignMesh(signMeshes[i]!, shortLbl || `Sign ${i + 1}`, {
        subtext: real ? "✓" : undefined,
        bg: real ? "rgba(246, 240, 224, 0.94)" : "rgba(218, 224, 232, 0.88)",
        accent: real ? "#4f7a54" : "#8f5442",
      });
      const hov = isSameMeta(ctx.hoveredMeta, signs[i]!.userData.sketchInteract as SketchObjectMeta);
      const tilt = real ? 0 : Math.sin(ctx.time * 2.2 + i) * (ctx.reducedMotion ? 0 : 0.1);
      houses[i]!.rotation.z += (tilt * 0.4 - houses[i]!.rotation.z) * Math.min(1, ctx.dt * 5);
      signs[i]!.rotation.z = tilt;
      signs[i]!.position.y = 4.55 + (hov ? 0.14 : 0);
      setHoverRecursive(signs[i]!, hov ? 1 : 0);
      setBloomRecursive(houses[i]!, real ? 0.42 + ctx.completionBloom * 0.4 : 0);
    }
    const ti = nextWrong >= 0 ? nextWrong : 1;
    return {
      focusWorldPos: new THREE.Vector3(0, 2.4, -6.5),
      targetHintWorldPos: new THREE.Vector3(xs[ti]!, 4.55, -5.5),
    };
  });
};

/** 6. Wrong Lyric Weather — 3 sculpted 3D horizontal clouds above flooded coastal houses (index 0, 1, 2). */
const buildWrongLyricWeather: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const clouds: THREE.Group[] = [];
  const cloudLabels: THREE.Mesh[] = [];
  const xs = [-2.8, 0, 2.8];
  const ys = [4.05, 4.45, 4.05];
  const simPts: Array<[number, number]> = [
    [0.28, 0.22],
    [0.5, 0.3],
    [0.72, 0.22],
  ];

  for (let i = 0; i < 3; i++) {
    const h = makeCoastalHouse3D(shared, 1.9, 2.7, 1.65, "#4f5a66", "#e8e0d0");
    h.position.set(xs[i]!, 0, -7.2);
    root.add(h);

    const cl = makeCloud3D(shared, "#8f9cae", 1.15);
    const lbl = makePaperSignMesh("Cloud", { width: 1.55, height: 0.48 });
    lbl.position.set(0, -0.78, 0.45);
    cl.add(lbl);
    cl.position.set(xs[i]!, ys[i]!, -5.8);
    tagInteractable(cl, { kind: "target", index: i, simClick: simPts[i]!, label: `Cloud ${i + 1}` });
    root.add(cl);
    clouds.push(cl);
    cloudLabels.push(lbl);
    interactables.push(cl);
  }

  return wrapWithChoices("wrong_lyric_weather", shared, root, interactables, (ctx) => {
    const cRects = findRects(ctx.snapshot.primitives).filter((r) => r.y < 0.4 && r.h < 0.16);
    let nextStorm = -1;
    for (let i = 0; i < 3; i++) {
      const cr = cRects[i];
      const isClear = cr?.fill === "accent";
      const isFlood = cr?.fill === "danger";
      if (!isClear && nextStorm < 0) nextStorm = i;
      setPartColorRecursive(clouds[i]!, isClear ? "#f5eedc" : isFlood ? "#586274" : "#9aa8b8");
      const modeText = isClear ? "CLEAR" : isFlood ? "FLOOD" : "SQUALL";
      updatePaperSignMesh(cloudLabels[i]!, modeText, {
        accent: isClear ? "#d9a24e" : isFlood ? "#a85242" : "#5e7488",
      });
      const hov = isSameMeta(ctx.hoveredMeta, clouds[i]!.userData.sketchInteract as SketchObjectMeta);
      clouds[i]!.position.y = ys[i]! + (ctx.reducedMotion ? 0 : Math.sin(ctx.time * 1.4 + i) * 0.12) + (hov ? 0.18 : 0);
      setHoverRecursive(clouds[i]!, hov ? 1 : 0);
      setBloomRecursive(clouds[i]!, isClear ? 0.48 : 0);
    }
    const ti = nextStorm >= 0 ? nextStorm : 1;
    return { focusWorldPos: new THREE.Vector3(0, 3.0, -6.2), targetHintWorldPos: new THREE.Vector3(xs[ti]!, ys[ti]!, -5.6) };
  });
};

/** 7. Peeled Number — Three cottage doors with removable brass plate 14. */
const buildPeeledNumber: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const doors: THREE.Group[] = [];
  const plaques: THREE.Mesh[] = [];
  const xs = [-2.6, 0, 2.6];

  for (let i = 0; i < 3; i++) {
    const h = makeCoastalHouse3D(shared, 2.0, 3.0, 1.65, "#4c5a5a", "#e8e0d0");
    const pl = makePaperSignMesh(`${12 + i * 2}`, { width: 0.72, height: 0.42, accent: "#c2944f" });
    pl.position.set(0, 1.45, 0.9);
    h.add(pl);
    h.position.set(xs[i]!, 0, -6.2);
    tagInteractable(h, { kind: "target", index: i, simClick: [0.245 + i * 0.25, 0.5], label: `Door ${i + 1}` });
    root.add(h);
    doors.push(h);
    plaques.push(pl);
    interactables.push(h);
  }

  return wrapWithChoices("peeled_number", shared, root, interactables, (ctx) => {
    const rects = findRects(ctx.snapshot.primitives);
    let targetIdx = 0;
    for (let i = 0; i < 3; i++) {
      const r = rects[i];
      const lbl = r?.label ?? "";
      const is14 = lbl.includes("14");
      const isDone = Boolean(ctx.snapshot.chapterComplete);
      updatePaperSignMesh(plaques[i]!, lbl.replace("DOOR ", "").slice(0, 10) || "—", {
        accent: is14 ? "#d9a24e" : "#707880",
      });
      if (is14 && !isDone) targetIdx = i;
      const hov = isSameMeta(ctx.hoveredMeta, doors[i]!.userData.sketchInteract as SketchObjectMeta);
      setHoverRecursive(doors[i]!, hov ? 1 : 0);
      setBloomRecursive(doors[i]!, r?.fill === "accent" ? 0.52 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.6, -6.2), targetHintWorldPos: new THREE.Vector3(xs[targetIdx]!, 1.6, -5.2) };
  });
};

/** 8. One Digit — 4 rotating 3D brass tumbler drums with upper + and lower − tap caps (4162). */
const buildOneDigit: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const digitSigns: THREE.Mesh[] = [];
  const wheels: THREE.Group[] = [];
  const xs = [-2.25, -0.75, 0.75, 2.25];
  const simXs = [0.25, 0.41, 0.57, 0.73];

  const archFrame = makeSketchPart(shared, new THREE.BoxGeometry(6.8, 0.45, 1.2), { color: "#5e564e", wash: 0.8 });
  archFrame.position.set(0, 3.3, -6.0);
  root.add(archFrame);

  for (let i = 0; i < 4; i++) {
    const wg = new THREE.Group();
    const drum = makeSketchPart(shared, new THREE.CylinderGeometry(0.58, 0.58, 0.92, 14), { color: "#c89a56", wash: 0.85 });
    drum.rotation.z = Math.PI * 0.5;
    const face = makePaperSignMesh("0", { width: 0.84, height: 0.78, accent: "#c2944f" });
    face.position.set(0, 0, 0.62);
    const upCap = makeSketchPart(shared, new THREE.ConeGeometry(0.32, 0.42, 4), { color: "#688c6c", wash: 0.88 });
    upCap.position.set(0, 0.92, 0);
    tagInteractable(upCap, { kind: "target", index: i * 2, simClick: [simXs[i]!, 0.2], label: `+${i + 1}` });
    const dnCap = makeSketchPart(shared, new THREE.ConeGeometry(0.32, 0.42, 4), { color: "#9c6252", wash: 0.88 });
    dnCap.rotation.z = Math.PI;
    dnCap.position.set(0, -0.92, 0);
    tagInteractable(dnCap, { kind: "target", index: i * 2 + 1, simClick: [simXs[i]!, 0.36], label: `-${i + 1}` });
    wg.add(drum, face, upCap, dnCap);
    wg.position.set(xs[i]!, 1.85, -6.0);
    root.add(wg);
    wheels.push(wg);
    digitSigns.push(face);
    interactables.push(upCap, dnCap);
  }

  return wrapWithChoices("one_digit", shared, root, interactables, (ctx) => {
    const rects = findRects(ctx.snapshot.primitives).filter((r) => r.y < 0.4 && r.h < 0.25);
    const done = Boolean(ctx.snapshot.chapterComplete);
    for (let i = 0; i < 4; i++) {
      const val = rects[i]?.label ?? `${i}`;
      updatePaperSignMesh(digitSigns[i]!, val, {
        bg: done ? "rgba(232, 242, 226, 0.95)" : "rgba(248, 242, 228, 0.94)",
        accent: done ? "#4f7a54" : "#b88440",
      });
      wheels[i]!.rotation.x = done ? 0 : Math.sin(ctx.time + i) * 0.04;
      setBloomRecursive(wheels[i]!, done ? 0.5 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.9, -6.0), targetHintWorldPos: new THREE.Vector3(xs[2]!, 2.75, -5.8) };
  });
};

/** 9. Missing Stair — 6 ascending wooden stairs leading to an attic lantern doorway. */
const buildMissingStair: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const steps: THREE.Group[] = [];

  const nora = makeTownsfolk3D(shared, "#6a4c44", "#d9a24e", 1.05);
  nora.position.set(-2.4, 0, -5.2);
  nora.rotation.y = 0.6;
  root.add(nora);

  for (let i = 0; i < 6; i++) {
    const s = new THREE.Group();
    const plank = makeSketchPart(shared, new THREE.BoxGeometry(2.8, 0.28, 0.88), {
      color: i === 3 ? "#c27a5c" : "#d8cebc",
      wash: 0.84,
    });
    s.add(plank);
    s.position.set(0, 0.25 + i * 0.44, -4.4 - i * 0.82);
    tagInteractable(s, { kind: "target", index: i, simClick: [0.49, 0.5], label: `Step ${i + 1}` });
    root.add(s);
    steps.push(s);
    interactables.push(s);
  }
  const atticLamp = makeLantern3D(shared, "#ffd87e", 1.3);
  atticLamp.position.set(0, 3.6, -8.8);
  root.add(atticLamp);

  return wrapWithChoices("missing_stair", shared, root, interactables, (ctx) => {
    animateTownsfolk(nora, ctx.time, 0.6, ctx.reducedMotion);
    const done = Boolean(ctx.snapshot.chapterComplete);
    for (let i = 0; i < 6; i++) {
      const hov = isSameMeta(ctx.hoveredMeta, steps[i]!.userData.sketchInteract as SketchObjectMeta);
      setHoverRecursive(steps[i]!, hov ? 1 : i === 3 && !done ? 0.35 + Math.sin(ctx.time * 3.2) * 0.2 : 0);
      setBloomRecursive(steps[i]!, i === 3 && done ? 0.65 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -6.4), targetHintWorldPos: new THREE.Vector3(0, 1.75, -6.8) };
  });
};

/** 10. Switchboard City — 4 upper brass jacks & 4 lower sockets with drooping 3D catenary patch cords. */
const buildSwitchboardCity: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const topJacks: THREE.Group[] = [];
  const botJacks: THREE.Group[] = [];
  const xs = [-2.4, -0.8, 0.8, 2.4];

  const board = makeSketchPart(shared, new THREE.BoxGeometry(6.8, 3.2, 0.32), { color: "#4e443d", wash: 0.88 });
  board.position.set(0, 1.85, -6.2);
  const boardTrim = makeSketchPart(shared, new THREE.BoxGeometry(7.05, 0.2, 0.42), { color: "#382f28", wash: 0.92 });
  boardTrim.position.set(0, 3.45, -6.18);
  const boardBase = makeSketchPart(shared, new THREE.BoxGeometry(7.1, 0.28, 0.72), { color: "#382f28", wash: 0.92 });
  boardBase.position.set(0, 0.24, -6.0);
  root.add(board, boardTrim, boardBase);

  for (let i = 0; i < 4; i++) {
    // Vertical walnut divider grooves & hanging braided cord line
    const groove = makeSketchPart(shared, new THREE.BoxGeometry(0.06, 2.85, 0.36), { color: "#332b25", wash: 0.92 });
    groove.position.set(xs[i]!, 1.85, -6.18);
    root.add(groove);

    // Subtle warm indicator bulb above each top jack
    const bulb = makeSketchPart(shared, new THREE.SphereGeometry(0.075, 10, 8), {
      color: "#ffd980",
      emissive: "#ffc95e",
      emissiveStrength: 0.45,
      wash: 0.92,
      noEdge: true,
    });
    bulb.position.set(xs[i]!, 3.12, -5.98);
    root.add(bulb);

    const simX = 0.14 + i * 0.1;
    const tj = new THREE.Group();
    const tjRing = makeSketchPart(shared, new THREE.TorusGeometry(0.24, 0.055, 8, 16), { color: "#d4a252", wash: 0.92 });
    const tjHole = makeSketchPart(shared, new THREE.CylinderGeometry(0.18, 0.18, 0.18, 12), { color: "#20242a", wash: 0.95 });
    tjHole.rotation.x = Math.PI * 0.5;
    tj.add(tjRing, tjHole);
    tj.position.set(xs[i]!, 2.62, -5.94);
    tagInteractable(tj, { kind: "target", index: i, simClick: [simX, 0.3], label: `Top ${i + 1}` });
    root.add(tj);
    topJacks.push(tj);
    interactables.push(tj);

    const bj = new THREE.Group();
    const bjRing = makeSketchPart(shared, new THREE.TorusGeometry(0.24, 0.055, 8, 16), { color: "#769cb2", wash: 0.92 });
    const bjHole = makeSketchPart(shared, new THREE.CylinderGeometry(0.18, 0.18, 0.18, 12), { color: "#20242a", wash: 0.95 });
    bjHole.rotation.x = Math.PI * 0.5;
    bj.add(bjRing, bjHole);
    bj.position.set(xs[i]!, 1.15, -5.94);
    tagInteractable(bj, { kind: "target", index: 4 + i, simClick: [simX, 0.68], label: `Bot ${i + 1}` });
    root.add(bj);
    botJacks.push(bj);
    interactables.push(bj);
  }

  return wrapWithChoices("switchboard_city", shared, root, interactables, (ctx) => {
    const done = Boolean(ctx.snapshot.chapterComplete);
    for (let i = 0; i < 4; i++) {
      setHoverRecursive(topJacks[i]!, isSameMeta(ctx.hoveredMeta, topJacks[i]!.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
      setHoverRecursive(botJacks[i]!, isSameMeta(ctx.hoveredMeta, botJacks[i]!.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
      setBloomRecursive(topJacks[i]!, done ? 0.55 : 0);
      setBloomRecursive(botJacks[i]!, done ? 0.55 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.9, -6.0), targetHintWorldPos: new THREE.Vector3(xs[0]!, 2.65, -5.8) };
  });
};

/** 11. You Are the Smell — Scent wisp, wool-coat walker, wet dog, rain curtain & steaming kitchen window. */
const buildYouAreTheSmell: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  const kitchen = makeCoastalHouse3D(shared, 2.5, 3.2, 2.1, "#6b5044", "#f0e6d2");
  kitchen.position.set(3.2, 0, -6.2);
  kitchen.rotation.y = -0.35;
  tagInteractable(kitchen, { kind: "target", index: 0, simClick: [0.85, 0.58], dragMode: "scent", label: "Warm Kitchen" });
  root.add(kitchen);
  interactables.push(kitchen);

  const kettle = makeKettle3D(shared, 1.15);
  kettle.position.set(2.35, 1.15, -5.2);
  root.add(kettle);

  const dog = makeWetDog3D(shared, 1.35);
  dog.position.set(0.4, 0, -5.6);
  tagInteractable(dog, { kind: "target", index: 1, simClick: [0.6, 0.62], dragMode: "scent", label: "Wet Dog" });
  root.add(dog);
  interactables.push(dog);

  const coat = makeTownsfolk3D(shared, "#4e5662", "#9e7c5a", 1.15);
  coat.position.set(-1.6, 0, -5.8);
  tagInteractable(coat, { kind: "target", index: 3, simClick: [0.38, 0.58], dragMode: "scent", label: "Wool Coat" });
  root.add(coat);
  interactables.push(coat);

  const wisp = makeLantern3D(shared, "#f5d484", 0.9);
  wisp.position.set(-2.6, 1.45, -5.2);
  const wispProxy = new THREE.Mesh(
    new THREE.SphereGeometry(0.78, 8, 8),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  wispProxy.userData.isHitProxy = true;
  wispProxy.userData.skipEdgePass = true;
  wisp.add(wispProxy);
  tagInteractable(wisp, { kind: "target", index: 2, simClick: [0.14, 0.52], dragMode: "scent", label: "Scent" });
  root.add(wisp);
  interactables.push(wisp);

  return wrapWithChoices("you_are_the_smell", shared, root, interactables, (ctx) => {
    animateTownsfolk(coat, ctx.time, 1.2, ctx.reducedMotion);
    const circles = findCircles(ctx.snapshot.primitives);
    const sc = circles.find((c) => c.label === "SCENT");
    const dg = circles.find((c) => c.label === "WET DOG");
    const ct = circles.find((c) => c.label === "WOOL COAT");
    if (sc) {
      wisp.position.set((sc.x - 0.5) * 7.8, 1.2 + (1 - sc.y) * 1.1, -5.2);
      const wm = wisp.userData.sketchInteract as SketchObjectMeta;
      wm.simClick = [sc.x, sc.y];
    }
    if (dg) {
      dog.position.x = (dg.x - 0.5) * 7.4;
      const dm = dog.userData.sketchInteract as SketchObjectMeta;
      dm.simClick = [dg.x, dg.y];
    }
    if (ct) {
      coat.position.x = (ct.x - 0.5) * 7.4;
      const cm = coat.userData.sketchInteract as SketchObjectMeta;
      cm.simClick = [ct.x, ct.y];
    }
    const tail = dog.getObjectByName("tail");
    if (tail && !ctx.reducedMotion) tail.rotation.z = 0.7 + Math.sin(ctx.time * 6.5) * 0.35;
    setBloomRecursive(kitchen, ctx.snapshot.chapterComplete ? 0.68 : 0.2);
    return { focusWorldPos: new THREE.Vector3(0.8, 1.6, -5.8), targetHintWorldPos: new THREE.Vector3(wisp.position.x, wisp.position.y, wisp.position.z) };
  });
};

/** 12. Ink Ground — Full 10x6 archive grid matching simulation columns 0..9 (including Study cols 8 & 9!). */
const buildInkGround: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const tiles: THREE.Group[] = [];
  const cols = 10;
  const rows = 6;
  const stepX = 0.56;
  const stepZ = 0.64;

  for (let gy = 0; gy < rows; gy++) {
    for (let gx = 0; gx < cols; gx++) {
      const isStudyCol = gx >= 8;
      const isWallCol = gx === 4 || gx === 7;
      const t = makeSketchPart(shared, new THREE.BoxGeometry(0.5, 0.14, 0.56), {
        color: isStudyCol ? "#f3dfae" : isWallCol ? "#6f6a64" : "#e8dfd0",
        wash: isStudyCol ? 0.9 : 0.78,
      });
      t.position.set((gx - 4.5) * stepX, 0.08, -5.15 - gy * stepZ);
      tagInteractable(t, {
        kind: "target",
        index: gy * cols + gx,
        simClick: [0.1 + (gx + 0.5) * 0.08, 0.2 + (gy + 0.5) * 0.1],
        label: `Tile ${gx},${gy}`,
      });
      root.add(t);
      tiles.push(t);
      interactables.push(t);
    }
  }

  // Diegetic Eraser Toggle block positioned cleanly inside both portrait & landscape viewports
  const eraser = new THREE.Group();
  eraser.add(makeSketchPart(shared, new THREE.BoxGeometry(0.68, 0.4, 0.44), { color: "#c87868", wash: 0.88 }));
  const eLbl = makePaperSignMesh("Erase/Draw", { width: 1.15, height: 0.36 });
  eLbl.position.set(0, 0.58, 0);
  eraser.add(eLbl);
  eraser.position.set(-2.35, 0.28, -4.15);
  tagInteractable(eraser, { kind: "action", actionId: "toggle_erase", index: 99, label: "Erase/Draw" });
  root.add(eraser);
  interactables.push(eraser);

  const studyLamp = makeLantern3D(shared, "#ffd87e", 1.25);
  studyLamp.position.set(2.55, 1.35, -6.75);
  root.add(studyLamp);
  const studySign = makePaperSignMesh("STUDY", { width: 1.05, height: 0.34, accent: "#c8964e" });
  studySign.position.set(2.55, 0.92, -6.45);
  root.add(studySign);

  return wrapWithChoices("ink_ground", shared, root, interactables, (ctx) => {
    const done = Boolean(ctx.snapshot.chapterComplete);
    const rects = findRects(ctx.snapshot.primitives);
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i]!;
      const r = rects[i];
      const hov = isSameMeta(ctx.hoveredMeta, tile.userData.sketchInteract as SketchObjectMeta);
      setHoverRecursive(tile, hov ? 1 : 0);
      if (r) {
        const isWall = r.fill === "ink";
        const isDrawn = r.fill === "paper";
        tile.scale.y = isWall ? 2.6 : isDrawn ? 1.25 : 0.72;
        tile.position.y = isWall ? 0.22 : isDrawn ? 0.1 : 0.05;
        setBloomRecursive(tile, done ? 0.35 : isDrawn ? 0.18 : 0);
      } else {
        setBloomRecursive(tile, done ? 0.35 : 0);
      }
    }
    setHoverRecursive(eraser, isSameMeta(ctx.hoveredMeta, eraser.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    return { focusWorldPos: new THREE.Vector3(0, 0.9, -6.5), targetHintWorldPos: new THREE.Vector3(2.55, 0.8, -6.5) };
  });
};

/** 13. Symmetry Thief — Quay lamp, footbridge & mooring post reflected upside down in mirror water. */
const buildSymmetryThief: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const pairs: THREE.Group[] = [];
  const xs = [-2.6, 0, 2.6];
  const labels = ["Quay Lamp", "Footbridge", "Mooring Post"];

  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    if (i === 0) {
      const pole = makeSketchPart(shared, new THREE.CylinderGeometry(0.08, 0.1, 2.2, 6), { color: "#32363e", wash: 0.9 });
      pole.position.y = 1.1;
      const lmp = makeLantern3D(shared, "#ffd47e", 1.0);
      lmp.position.y = 2.35;
      g.add(pole, lmp);
    } else if (i === 1) {
      const arch = makeSketchPart(shared, new THREE.TorusGeometry(1.1, 0.18, 6, 14, Math.PI), { color: "#5e8064", wash: 0.88 });
      arch.position.y = 0.2;
      g.add(arch);
    } else {
      const post = makeSketchPart(shared, new THREE.CylinderGeometry(0.24, 0.28, 1.45, 8), { color: "#6e5644", wash: 0.88 });
      post.position.y = 0.72;
      g.add(post);
    }
    g.position.set(xs[i]!, 0, -6.0);
    tagInteractable(g, { kind: "target", index: i, simClick: [0.26 + i * 0.24, 0.36], label: labels[i] });
    root.add(g);
    pairs.push(g);
    interactables.push(g);
  }

  return wrapWithChoices("symmetry_thief", shared, root, interactables, (ctx) => {
    const dry = findRects(ctx.snapshot.primitives).filter((r) => r.y < 0.45 && r.h < 0.2);
    let firstMissing = -1;
    for (let i = 0; i < 3; i++) {
      const solid = dry[i]?.fill === "accent";
      if (!solid && firstMissing < 0) firstMissing = i;
      pairs[i]!.position.y += ((solid ? 0 : -0.75) - pairs[i]!.position.y) * Math.min(1, ctx.dt * 4);
      setHoverRecursive(pairs[i]!, isSameMeta(ctx.hoveredMeta, pairs[i]!.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
      setBloomRecursive(pairs[i]!, solid ? 0.5 : 0);
    }
    const ti = firstMissing >= 0 ? firstMissing : 1;
    return { focusWorldPos: new THREE.Vector3(0, 1.2, -6.0), targetHintWorldPos: new THREE.Vector3(xs[ti]!, 1.35, -5.8) };
  });
};

/** 14. Salt and Silence — Pale salt pan where quiet taps grow golden stepping reeds toward the boathouse. */
const buildSaltAndSilence: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const reeds: THREE.Group[] = [];

  for (let i = 0; i < 6; i++) {
    const g = new THREE.Group();
    const stalk = makeSketchPart(shared, new THREE.CylinderGeometry(0.06, 0.08, 1.15, 6), { color: "#c8a85c", wash: 0.88 });
    stalk.position.y = 0.58;
    const base = makeSketchPart(shared, new THREE.CylinderGeometry(0.45, 0.5, 0.14, 7), { color: "#efe6d4", wash: 0.82 });
    g.add(base, stalk);
    g.position.set(-2.5 + i * 1.0, 0, -5.6);
    tagInteractable(g, { kind: "target", index: i, simClick: [0.5, 0.5], label: `Reed ${i + 1}` });
    root.add(g);
    reeds.push(g);
    interactables.push(g);
  }
  const boathouse = makeCoastalHouse3D(shared, 2.2, 2.8, 1.8, "#52686c", "#efe6d6");
  boathouse.position.set(4.2, 0, -6.0);
  root.add(boathouse);

  return wrapWithChoices("salt_and_silence", shared, root, interactables, (ctx) => {
    const count = Math.round(ctx.snapshot.progress * 6);
    for (let i = 0; i < 6; i++) {
      const grown = i < count || Boolean(ctx.snapshot.chapterComplete);
      reeds[i]!.scale.y += ((grown ? 1.15 : 0.25) - reeds[i]!.scale.y) * Math.min(1, ctx.dt * 5);
      setBloomRecursive(reeds[i]!, grown ? 0.5 : 0);
    }
    const ti = Math.min(5, count);
    return { focusWorldPos: new THREE.Vector3(0.4, 1.2, -5.6), targetHintWorldPos: new THREE.Vector3(reeds[ti]!.position.x, 1.0, -5.6) };
  });
};

/** 15. Echo Cartographer — Dim sea cave hiding 3 stacked stone cairns lit by expanding echo rings. */
const buildEchoCartographer: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const cairns: THREE.Group[] = [];
  const pts: Array<[number, number, number, [number, number]]> = [
    [-2.4, 0, -5.8, [0.36, 0.3]],
    [0.6, 0, -7.2, [0.58, 0.68]],
    [2.6, 0, -5.4, [0.8, 0.38]],
  ];

  for (let i = 0; i < 3; i++) {
    const [cx, cy, cz, sc] = pts[i]!;
    const g = new THREE.Group();
    for (const [oy, r] of [
      [0.24, 0.55],
      [0.68, 0.4],
      [1.04, 0.28],
    ] as const) {
      const stone = makeSketchPart(shared, new THREE.SphereGeometry(r, 8, 6), { color: "#6e655a", wash: 0.88 });
      stone.scale.set(1.2, 0.52, 1.1);
      stone.position.y = oy;
      g.add(stone);
    }
    const lmp = makeLantern3D(shared, "#ffd87e", 0.9);
    lmp.name = "cairnLamp";
    lmp.position.y = 1.48;
    g.add(lmp);
    g.position.set(cx, cy, cz);
    tagInteractable(g, { kind: "target", index: i, simClick: sc, label: `Cairn ${i + 1}` });
    root.add(g);
    cairns.push(g);
    interactables.push(g);
  }

  return wrapWithChoices("echo_cartographer", shared, root, interactables, (ctx) => {
    const circles = findCircles(ctx.snapshot.primitives).filter((c) => c.label?.startsWith("CAIRN") || c.label === "?");
    let firstDark = -1;
    for (let i = 0; i < 3; i++) {
      const lit = circles[i]?.fill === "accent";
      if (!lit && firstDark < 0) firstDark = i;
      const lmp = cairns[i]!.getObjectByName("cairnLamp");
      if (lmp) lmp.visible = lit || Boolean(ctx.snapshot.chapterComplete);
      setBloomRecursive(cairns[i]!, lit ? 0.58 : 0);
      setHoverRecursive(cairns[i]!, isSameMeta(ctx.hoveredMeta, cairns[i]!.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    }
    const ti = firstDark >= 0 ? firstDark : 1;
    return { focusWorldPos: new THREE.Vector3(0, 1.2, -6.2), targetHintWorldPos: new THREE.Vector3(cairns[ti]!.position.x, 1.5, cairns[ti]!.position.z) };
  });
};

/** 16. Tide Ledger — 3 harbour tally racks with red crates and carved − / + brass pegs. */
const buildTideLedger: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];
  const rows: THREE.Group[] = [];
  const rowLabels: THREE.Mesh[] = [];
  const names = ["HERRING", "SALT", "DRIFTWOOD"];
  const simYs = [0.285, 0.455, 0.625];

  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const beam = makeSketchPart(shared, new THREE.BoxGeometry(4.4, 0.42, 0.72), { color: "#785a46", wash: 0.88 });
    const lbl = makePaperSignMesh(names[i]!, { width: 1.55, height: 0.44 });
    lbl.position.set(0, 0.62, 0.25);
    const minus = makeSketchPart(shared, new THREE.CylinderGeometry(0.32, 0.32, 0.25, 8), { color: "#547c5e", wash: 0.9 });
    minus.rotation.x = Math.PI * 0.5;
    minus.position.set(-1.65, 0, 0.38);
    tagInteractable(minus, { kind: "target", index: i * 2, simClick: [0.36, simYs[i]!], label: `− ${names[i]}` });
    const plus = makeSketchPart(shared, new THREE.CylinderGeometry(0.32, 0.32, 0.25, 8), { color: "#b85c48", wash: 0.9 });
    plus.rotation.x = Math.PI * 0.5;
    plus.position.set(1.65, 0, 0.38);
    tagInteractable(plus, { kind: "target", index: i * 2 + 1, simClick: [0.74, simYs[i]!], label: `+ ${names[i]}` });
    g.add(beam, lbl, minus, plus);
    g.position.set(0, 2.7 - i * 0.92, -6.0);
    root.add(g);
    rows.push(g);
    rowLabels.push(lbl);
    interactables.push(minus, plus);
  }

  return wrapWithChoices("tide_ledger", shared, root, interactables, (ctx) => {
    const rects = findRects(ctx.snapshot.primitives);
    const done = Boolean(ctx.snapshot.chapterComplete);
    for (let i = 0; i < 3; i++) {
      const r = rects[i];
      updatePaperSignMesh(rowLabels[i]!, r?.label ?? names[i]!, {
        accent: done ? "#4f7a54" : "#b85c48",
      });
      setBloomRecursive(rows[i]!, done ? 0.45 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -6.0), targetHintWorldPos: new THREE.Vector3(-1.65, 2.7, -5.6) };
  });
};

/** 17. The Unreliable Lighthouse — Open-sea headland masonry tower, catwalk gallery, volumetric Fresnel beam, curved wooden ferries ON WATER & clean brass wheel lever! */
const buildUnreliableLighthouse: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  // Towering flared masonry lighthouse perched ON the rocky sea headland island (z = -13.5)
  const tower = new THREE.Group();
  const basePlinth = makeSketchPart(shared, new THREE.CylinderGeometry(1.55, 1.85, 1.0, 14), {
    color: "#52565e",
    wash: 0.92,
  });
  basePlinth.position.y = 0.5;
  const shaft = makeSketchPart(shared, new THREE.CylinderGeometry(0.72, 1.48, 5.4, 16), {
    color: "#2c3139",
    wash: 0.92,
  });
  shaft.position.y = 3.7;
  const stripe = makeSketchPart(shared, new THREE.CylinderGeometry(0.95, 1.18, 1.35, 16), {
    color: "#f2ece0",
    wash: 0.92,
  });
  stripe.position.y = 3.85;
  // Cantilevered balcony catwalk gallery & iron railing ring
  const gallery = makeSketchPart(shared, new THREE.CylinderGeometry(1.08, 0.84, 0.24, 16), {
    color: "#383c44",
    wash: 0.94,
  });
  gallery.position.y = 6.42;
  const railRing = makeSketchPart(shared, new THREE.TorusGeometry(1.04, 0.04, 6, 20), {
    color: "#22262e",
    wash: 0.95,
  });
  railRing.rotation.x = Math.PI * 0.5;
  railRing.position.y = 6.82;
  // Glazed lantern room + copper dome cap & finial
  const lanternGlass = makeLantern3D(shared, "#ffe596", 2.05);
  lanternGlass.position.y = 6.95;
  const dome = makeSketchPart(shared, new THREE.SphereGeometry(0.78, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), {
    color: "#4c6860",
    wash: 0.92,
  });
  dome.position.y = 7.45;
  tower.add(basePlinth, shaft, stripe, gallery, railRing, lanternGlass, dome);
  const towerProxy = new THREE.Mesh(
    new THREE.CylinderGeometry(1.15, 1.75, 7.6, 12),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
  );
  towerProxy.position.y = 3.9;
  towerProxy.userData.isHitProxy = true;
  towerProxy.userData.skipEdgePass = true;
  tower.add(towerProxy);
  tower.position.set(0, 0.5, -13.5);
  tagInteractable(tower, { kind: "target", index: 11, simClick: [0.5, 0.38], dragMode: "beam", label: "Lighthouse Beam" });
  root.add(tower);
  interactables.push(tower);

  // Sweeping soft volumetric Fresnel beam shining forward from the glazed lantern room over the boats (+Z)
  const beamMat = createBeamMaterial();
  const beamGeo = new THREE.ConeGeometry(2.4, 11.4, 22, 1, true);
  beamGeo.translate(0, -5.7, 0);
  beamGeo.rotateX(-Math.PI * 0.5);
  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.set(0, 7.35, -12.35);
  beamMesh.rotation.order = "YXZ";
  beamMesh.rotation.x = 0.62;
  beamMesh.userData.skipEdgePass = true;
  root.add(beamMesh);

  // 3 curved wooden coastal ferries/fishing boats floating DIRECTLY ON THE OCEAN WAVES
  const boats: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const b = makeWoodenBoat3D(shared, 1.28);
    b.position.set((i - 1) * 3.4, -0.16, -6.2 - Math.abs(i - 1) * 1.1);
    b.rotation.y = (i - 1) * -0.18;
    const ferryProxy = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 2.2, 1.5),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }),
    );
    ferryProxy.position.y = 0.95;
    ferryProxy.userData.isHitProxy = true;
    ferryProxy.userData.skipEdgePass = true;
    b.add(ferryProxy);
    tagInteractable(b, { kind: "target", index: i, simClick: [0.22 + i * 0.28, 0.38], dragMode: "beam", label: `Ferry ${i + 1}` });
    root.add(b);
    boats.push(b);
    interactables.push(b);
  }

  // Diegetic brass Fresnel lens wheel mounted cleanly atop the foreground pier rail, clear below all 3 ferries on portrait & desktop
  const lever = new THREE.Group();
  const lPost = makeSketchPart(shared, new THREE.CylinderGeometry(0.08, 0.11, 0.44, 10), { color: "#b88946", wash: 0.92 });
  lPost.position.y = 0.22;
  const wheel = makeSketchPart(shared, new THREE.TorusGeometry(0.22, 0.036, 7, 16), { color: "#c8964e", wash: 0.94 });
  wheel.position.y = 0.5;
  const lSign = makePaperSignMesh("Narrow", { width: 0.82, height: 0.26, accent: "#4f7a54" });
  lSign.position.set(0, 0.8, 0);
  lever.add(lPost, wheel, lSign);
  lever.position.set(0.0, -0.42, -2.55);
  tagInteractable(lever, { kind: "action", actionId: "toggle_beam", index: 10, label: "Lens" });
  root.add(lever);
  interactables.push(lever);

  return wrapWithChoices("unreliable_lighthouse", shared, root, interactables, (ctx) => {
    const b = findBeams(ctx.snapshot.primitives)[0];
    const spread = b?.spread ?? 0.24;
    const angle = b?.angle ?? -Math.PI * 0.5;
    beamMesh.rotation.y = (angle + Math.PI * 0.5) * 0.95;
    beamMesh.scale.set(spread * 3.1, spread * 1.35, 1);
    beamMat.uniforms.uOpacity!.value = b?.hot ? 0.36 : 0.24;
    beamMat.uniforms.uHot!.value = b?.hot ? 0.7 : 0.0;
    const rects = findRects(ctx.snapshot.primitives);
    for (let i = 0; i < boats.length; i++) {
      const r = rects[i];
      if (r) {
        boats[i]!.position.x = (r.x + r.w * 0.5 - 0.5) * 9.2;
      }
      boats[i]!.position.y = -0.14 + (ctx.reducedMotion ? 0 : Math.sin(ctx.time * 2.1 + i * 1.3) * 0.12);
      boats[i]!.rotation.z = ctx.reducedMotion ? 0 : Math.sin(ctx.time * 1.6 + i) * 0.055;
      setHoverRecursive(boats[i]!, isSameMeta(ctx.hoveredMeta, boats[i]!.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    }
    const isWide = spread > 0.4;
    wheel.rotation.z += ((isWide ? 1.1 : 0) - wheel.rotation.z) * Math.min(1, ctx.dt * 6);
    updatePaperSignMesh(lSign, isWide ? "Wide" : "Narrow", { accent: isWide ? "#d97a4e" : "#4f7a54" });
    setHoverRecursive(lever, isSameMeta(ctx.hoveredMeta, lever.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    return { focusWorldPos: new THREE.Vector3(0, 2.8, -10.0), targetHintWorldPos: new THREE.Vector3(boats[1]!.position.x, 2.55, boats[1]!.position.z) };
  });
};

/** 18. Borrowed Hours — Seated eye-level across from breathing Nora with steaming tea, wall pocket watch & 3 minimal tokens. */
const buildBorrowedHours: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  const table = makeCafeTable3D(shared, 1.45);
  table.position.set(0, 0.08, -4.8);
  const cup1 = makeTeaCup3D(shared, 1.15);
  cup1.position.set(-0.56, 0.9, -4.45);
  const cup2 = makeTeaCup3D(shared, 1.15);
  cup2.position.set(0.56, 0.9, -5.05);
  const nora = makeTownsfolk3D(shared, "#6a4c44", "#d9a24e", 1.18);
  nora.position.set(0, 0, -6.25);
  const watch = makePocketWatch3D(shared, 1.18);
  watch.position.set(0, 3.15, -5.85);
  root.add(table, cup1, cup2, nora, watch);

  // 3 diegetic table tokens positioned gently on the front rim so Nora's face stays unobstructed!
  const tokSpecs: Array<[string, string, number, string]> = [
    ["answer_candid", "Plainly", -1.18, "#4f7a54"],
    ["answer_guarded", "Guarded", 0, "#707c8a"],
    ["rewind_15m", "Rewind", 1.18, "#b86b42"],
  ];
  const tokens: THREE.Group[] = [];
  for (let i = 0; i < tokSpecs.length; i++) {
    const [aid, lbl, tx, col] = tokSpecs[i]!;
    const tg = new THREE.Group();
    tg.add(makeSketchPart(shared, new THREE.CylinderGeometry(0.24, 0.28, 0.11, 12), { color: col, wash: 0.9 }));
    const sm = makePaperSignMesh(lbl, { width: 0.88, height: 0.3, accent: col });
    sm.position.set(0, 0.28, 0.26);
    tg.add(sm);
    tg.position.set(tx, 0.9, -4.05);
    tagInteractable(tg, { kind: "action", actionId: aid, index: i, label: lbl });
    root.add(tg);
    tokens.push(tg);
    interactables.push(tg);
  }

  return wrapWithChoices("borrowed_hours", shared, root, interactables, (ctx) => {
    animateTownsfolk(nora, ctx.time, 0.2, ctx.reducedMotion);
    const minH = watch.getObjectByName("minuteHand");
    const rw = ctx.snapshot.audioHints?.rewindCount ?? 0;
    if (minH) minH.rotation.z = -(ctx.time * (rw > 0 ? -0.9 : 0.45));
    for (const tg of tokens) {
      setHoverRecursive(tg, isSameMeta(ctx.hoveredMeta, tg.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
      setBloomRecursive(tg, ctx.snapshot.chapterComplete ? 0.5 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 1.8, -5.2), targetHintWorldPos: new THREE.Vector3(-1.05, 1.4, -4.2) };
  });
};

/** 19. Local Gravity Garden — Rooftop clay lantern, 3 orbit rings, orbiting bodies & 3 diegetic pick bowls. */
const buildLocalGravityGarden: BuilderFn = (shared) => {
  const root = new THREE.Group();
  const interactables: THREE.Object3D[] = [];

  const centerLantern = makeLantern3D(shared, "#ffda7e", 1.85);
  centerLantern.position.set(0, 2.25, -6.0);
  root.add(centerLantern);

  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const r = 1.05 + i * 0.52;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(r, 0.036, 6, 42),
      new THREE.MeshBasicMaterial({ color: "#4e5660", transparent: true, opacity: 0.42 }),
    );
    ring.position.set(0, 2.25, -6.0);
    tagInteractable(ring, { kind: "action", actionId: "launch_stable", index: i, label: `Orbit ${i + 1}` });
    root.add(ring);
    rings.push(ring);
    interactables.push(ring);
  }

  // Orbiting stones, rain & thyme pool
  const orbitPool: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const b = makeSketchPart(shared, new THREE.SphereGeometry(0.18, 8, 6), {
      color: i % 3 === 0 ? "#82786e" : i % 3 === 1 ? "#7ea8c0" : "#6c9068",
      wash: 0.9,
    });
    b.visible = false;
    root.add(b);
    orbitPool.push(b);
  }

  // Diegetic Stone / Rain / Thyme launch bowls
  const pickSpecs: Array<[string, string, number, string]> = [
    ["pick_stone", "Stone", -1.9, "#82786e"],
    ["pick_rain", "Rain", 0, "#7ea8c0"],
    ["pick_seed", "Thyme", 1.9, "#6c9068"],
  ];
  const bowls: THREE.Group[] = [];
  for (let i = 0; i < pickSpecs.length; i++) {
    const [aid, lbl, px, col] = pickSpecs[i]!;
    const bg = new THREE.Group();
    bg.add(makeSketchPart(shared, new THREE.CylinderGeometry(0.38, 0.28, 0.22, 10), { color: col, wash: 0.9 }));
    const sm = makePaperSignMesh(lbl, { width: 1.0, height: 0.36, accent: col });
    sm.position.set(0, 0.52, 0);
    bg.add(sm);
    bg.position.set(px, 0.55, -3.5);
    tagInteractable(bg, { kind: "action", actionId: aid, index: 10 + i, label: lbl });
    root.add(bg);
    bowls.push(bg);
    interactables.push(bg);
  }

  return wrapWithChoices("local_gravity_garden", shared, root, interactables, (ctx) => {
    const orbits = ctx.snapshot.audioHints?.orbits ?? [];
    for (let i = 0; i < orbitPool.length; i++) {
      const ob = orbits[i];
      const m = orbitPool[i]!;
      if (ob) {
        m.visible = true;
        const rad = ob.radius * 6.4;
        m.position.set(Math.cos(ob.angle) * rad, 2.25 + Math.sin(ob.angle) * rad, -6.0);
      } else {
        m.visible = false;
      }
    }
    for (const b of bowls) {
      setHoverRecursive(b, isSameMeta(ctx.hoveredMeta, b.userData.sketchInteract as SketchObjectMeta) ? 1 : 0);
    }
    return { focusWorldPos: new THREE.Vector3(0, 2.25, -6.0), targetHintWorldPos: new THREE.Vector3(0, 3.8, -6.0) };
  });
};

export const CHAPTER_3D_BUILDERS: Readonly<Record<MechanicId, BuilderFn>> = {
  unquiet_bed: buildUnquietBed,
  crowded_table: buildCrowdedTable,
  dark_hall: buildDarkHall,
  storm_pane: buildStormPane,
  open_door: buildOpenDoor,
};

/** Retained v1 chapter builders. Quiet Hours v2 uses the night-house rooms above. */
export const LEGACY_CHAPTER_3D_BUILDERS = {
  buildBookedFloor,
  buildSplitShift,
  buildDriftingStop,
  buildChoirOfMachines,
  buildMisheardStreet,
  buildWrongLyricWeather,
  buildPeeledNumber,
  buildOneDigit,
  buildMissingStair,
  buildSwitchboardCity,
  buildYouAreTheSmell,
  buildInkGround,
  buildSymmetryThief,
  buildSaltAndSilence,
  buildEchoCartographer,
  buildTideLedger,
  buildUnreliableLighthouse,
  buildBorrowedHours,
  buildLocalGravityGarden,
};
