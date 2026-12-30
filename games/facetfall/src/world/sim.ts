import { SeededRng } from "@demos/core";
import {
  CHAPTERS,
  FACE_BY_ID,
  FACE_IDS,
  normalizeRot,
  RULES,
  SHARD_BY_ID,
  shardCells,
  srsKicks,
  TETROMINO_IDS,
  type EdgeId,
  type FaceId,
} from "../content/index.ts";
import {
  clearRows,
  emptyGrid,
  fits,
  fullRows,
  type ActiveShard,
  type Grid,
  lockShard,
  lowerOneRow,
  occupies,
  pressureOf,
} from "./board.ts";
import { BELTS, linkOf, mapAcross, neighborsOf } from "./cube.ts";

export interface FaceState {
  id: FaceId;
  unlocked: boolean;
  grid: Grid;
  active: ActiveShard | null;
  queued: ActiveShard | null;
  nextId: string;
  bag: string[];
  fallAcc: number;
  lockAcc: number;
  slowUntil: number;
  clears: number;
  pressure: number;
  topped: boolean;
  lastClearAt: number;
}

export interface SimEvent {
  readonly type: string;
  readonly face?: FaceId;
  readonly amount?: number;
  readonly cells?: readonly (readonly [number, number])[];
  readonly rows?: readonly number[];
}

export interface FacetfallStats {
  score: number;
  lines: number;
  ringClears: number;
  cubeClears: number;
  rescues: number;
  edgeCrosses: number;
  affinityGifts: number;
  rotates: number;
}

export interface ReplayFrame {
  t: number;
  focus: FaceId;
  grids: Record<FaceId, (string | null)[][]>;
}

export interface FacetfallSim {
  seed: number;
  rng: SeededRng;
  time: number;
  chapter: number;
  focus: FaceId;
  faces: Record<FaceId, FaceState>;
  stats: FacetfallStats;
  events: SimEvent[];
  over: boolean;
  won: boolean;
  paused: boolean;
  ringProgress: FaceId[];
  cubeProgress: FaceId[];
  replay: ReplayFrame[];
  replayAcc: number;
}

const FALL_DIRS: Record<string, readonly [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  down: [0, 1],
};

function emptyStats(): FacetfallStats {
  return { score: 0, lines: 0, ringClears: 0, cubeClears: 0, rescues: 0, edgeCrosses: 0, affinityGifts: 0, rotates: 0 };
}

/** Standard 7-bag shuffle: every bag contains all seven tetrominoes once. */
export function drawBag(rng: SeededRng): string[] {
  const bag = [...TETROMINO_IDS];
  for (let i = bag.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    const tmp = bag[i]!;
    bag[i] = bag[j]!;
    bag[j] = tmp;
  }
  return bag;
}

function spawnPos(id: string, rot: number): { x: number; y: number } {
  const cells = shardCells(id, rot);
  let minX = 99;
  let maxX = -99;
  let minY = 99;
  for (const [x, y] of cells) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
  }
  return {
    x: Math.floor((RULES.cols - (maxX - minX + 1)) / 2) - minX,
    y: -minY,
  };
}

function takeFromBag(face: FaceState, rng: SeededRng): string {
  if (face.bag.length === 0) face.bag = drawBag(rng);
  return face.bag.pop()!;
}

function spawnShard(face: FaceState, rng: SeededRng): boolean {
  const id = face.nextId;
  face.nextId = takeFromBag(face, rng);
  const { x, y } = spawnPos(id, 0);
  const shard: ActiveShard = { id, rot: 0, x, y };
  if (!fits(face.grid, shard)) {
    face.topped = true;
    face.active = null;
    return false;
  }
  face.active = shard;
  face.lockAcc = 0;
  return true;
}

function admitQueued(sim: FacetfallSim, face: FaceState): boolean {
  if (!face.queued) return false;
  const incoming = face.queued;
  face.queued = null;
  if (!fits(face.grid, incoming)) {
    face.topped = true;
    face.active = null;
    emit(sim, { type: "topout", face: face.id });
    sim.over = true;
    return false;
  }
  face.active = incoming;
  face.lockAcc = 0;
  emit(sim, { type: "spawn_queued", face: face.id });
  return true;
}

function spawnOrTopOut(sim: FacetfallSim, face: FaceState, rng: SeededRng): boolean {
  if (face.queued) return admitQueued(sim, face);
  if (spawnShard(face, rng)) return true;
  emit(sim, { type: "topout", face: face.id });
  sim.over = true;
  return false;
}

function makeFace(id: FaceId, unlocked: boolean, rng: SeededRng): FaceState {
  const face: FaceState = {
    id,
    unlocked,
    grid: emptyGrid(),
    active: null,
    queued: null,
    nextId: "i",
    bag: drawBag(rng.fork(id)),
    fallAcc: 0,
    lockAcc: 0,
    slowUntil: 0,
    clears: 0,
    pressure: 0,
    topped: false,
    lastClearAt: -999,
  };
  face.nextId = takeFromBag(face, rng.fork(`${id}-next`));
  if (unlocked) spawnShard(face, rng.fork(`${id}-spawn`));
  return face;
}

export function createSim(seed = 1977, chapter = 1): FacetfallSim {
  const rng = new SeededRng(seed);
  const faces = {} as Record<FaceId, FaceState>;
  const unlockedCount = CHAPTERS[Math.max(0, chapter - 1)]!.faces;
  for (let i = 0; i < FACE_IDS.length; i++) {
    const id = FACE_IDS[i]!;
    faces[id] = makeFace(id, i < unlockedCount, rng);
  }
  return {
    seed,
    rng,
    time: 0,
    chapter,
    focus: "dawn",
    faces,
    stats: emptyStats(),
    events: [],
    over: false,
    won: false,
    paused: false,
    ringProgress: [],
    cubeProgress: [],
    replay: [],
    replayAcc: 0,
  };
}

function emit(sim: FacetfallSim, event: SimEvent): void {
  sim.events.push(event);
}

function snapshotGrid(grid: Grid): (string | null)[][] {
  return grid.map((row) => row.map((cell) => cell?.shardId ?? null));
}

function recordReplay(sim: FacetfallSim): void {
  const grids = {} as Record<FaceId, (string | null)[][]>;
  for (const id of FACE_IDS) grids[id] = snapshotGrid(sim.faces[id].grid);
  sim.replay.push({ t: sim.time, focus: sim.focus, grids });
  if (sim.replay.length > 2400) sim.replay.shift();
}

function fallInterval(sim: FacetfallSim, face: FaceState): number {
  const speedup = Math.min(0.5, sim.stats.lines * 0.012);
  let interval = Math.max(RULES.minFallInterval, RULES.fallInterval - speedup);
  if (sim.time < face.slowUntil) interval /= RULES.affinitySlowFactor;
  return interval;
}

function tryMove(face: FaceState, dx: number, dy: number): boolean {
  if (!face.active) return false;
  const next = { ...face.active, x: face.active.x + dx, y: face.active.y + dy };
  if (!fits(face.grid, next)) return false;
  face.active = next;
  if (dy === 0) face.lockAcc = 0;
  return true;
}

function tryRotate(face: FaceState, dir: number): boolean {
  if (!face.active) return false;
  const fromRot = normalizeRot(face.active.rot);
  const toRot = normalizeRot(fromRot + (dir >= 0 ? 1 : -1));
  const kicks = srsKicks(face.active.id, fromRot, toRot);
  for (const [dx, dy] of kicks) {
    const next = { ...face.active, rot: toRot, x: face.active.x + dx, y: face.active.y + dy };
    if (fits(face.grid, next)) {
      face.active = next;
      face.lockAcc = 0;
      return true;
    }
  }
  return false;
}

/**
 * Vertical Beam gift aimed at the least-filled column. The origin is offset by the piece's local column,
 * so the occupied column (not the origin) is what lands on the target, including columns 0 and 1.
 */
export function giftLanding(grid: Grid): ActiveShard {
  const filledCounts: number[] = [];
  for (let x = 0; x < RULES.cols; x++) {
    let filled = 0;
    for (let y = 0; y < RULES.rows; y++) if (grid[y]![x]) filled++;
    filledCounts.push(filled);
  }
  let best = 0;
  for (let x = 1; x < RULES.cols; x++) if (filledCounts[x]! < filledCounts[best]!) best = x;
  const localCol = shardCells("i", 1)[0]![0];
  return { id: "i", rot: 1, x: best - localCol, y: 0 };
}

function giftHelpful(sim: FacetfallSim, face: FaceState): void {
  if (!face.active) return;
  const candidate = giftLanding(face.grid);
  if (fits(face.grid, candidate)) {
    face.active = candidate;
    sim.stats.affinityGifts++;
    emit(sim, { type: "gift", face: face.id });
  }
}

function applyAffinity(sim: FacetfallSim, source: FaceId, lines: number): void {
  if (sim.chapter < 4) return;
  for (const nid of neighborsOf(source)) {
    const neighbor = sim.faces[nid];
    if (!neighbor.unlocked || neighbor.topped) continue;
    neighbor.slowUntil = sim.time + RULES.affinitySlowSeconds;
    if (neighbor.pressure >= RULES.warnPressure) {
      if (lowerOneRow(neighbor.grid)) {
        sim.stats.rescues++;
        emit(sim, { type: "rescue", face: nid });
      }
    } else if (lines >= 2) {
      giftHelpful(sim, neighbor);
    }
    emit(sim, { type: "affinity", face: nid, amount: lines });
  }
}

function noteClear(sim: FacetfallSim, face: FaceId): void {
  sim.faces[face].lastClearAt = sim.time;
  if (!sim.ringProgress.includes(face)) sim.ringProgress.push(face);
  sim.ringProgress = sim.ringProgress.filter((id) => sim.time - sim.faces[id].lastClearAt <= RULES.ringWindowSeconds);
  for (const belt of BELTS) {
    if (belt.every((id) => sim.faces[id].unlocked && sim.ringProgress.includes(id))) {
      sim.stats.ringClears++;
      sim.stats.score += 1200;
      emit(sim, { type: "ring", face });
      sim.ringProgress = [];
      break;
    }
  }
  if (!sim.cubeProgress.includes(face)) sim.cubeProgress.push(face);
  sim.cubeProgress = sim.cubeProgress.filter((id) => sim.time - sim.faces[id].lastClearAt <= RULES.cubeWindowSeconds);
  const unlocked = FACE_IDS.filter((id) => sim.faces[id].unlocked);
  if (unlocked.length === 6 && unlocked.every((id) => sim.cubeProgress.includes(id))) {
    sim.stats.cubeClears++;
    sim.stats.score += 4000;
    emit(sim, { type: "cube" });
    sim.cubeProgress = [];
    if (sim.chapter >= 6) {
      sim.won = true;
      emit(sim, { type: "win" });
    }
  }
}

function lockActive(sim: FacetfallSim, face: FaceState): void {
  if (!face.active) return;
  const def = SHARD_BY_ID[face.active.id]!;
  const resonant = def.affinity === face.id;
  const cells = occupies(face.active).filter(([, y]) => y >= 0);
  lockShard(face.grid, face.active, face.id);
  face.active = null;
  emit(sim, { type: "lock", face: face.id, cells });
  const rows = fullRows(face.grid);
  if (rows.length > 0) {
    const cleared: [number, number][] = [];
    for (const y of rows) {
      for (let x = 0; x < face.grid[y]!.length; x++) cleared.push([x, y]);
    }
    const n = clearRows(face.grid, rows);
    face.clears += n;
    sim.stats.lines += n;
    sim.stats.score += n * 100 * n * (resonant ? 2 : 1);
    emit(sim, { type: "clear", face: face.id, amount: n, cells: cleared, rows: [...rows] });
    if (resonant) emit(sim, { type: "resonate", face: face.id });
    applyAffinity(sim, face.id, n);
    noteClear(sim, face.id);
  }
  face.pressure = pressureOf(face.grid);
  if (face.pressure >= RULES.warnPressure) emit(sim, { type: "warn", face: face.id });
  spawnOrTopOut(sim, face, sim.rng.fork(`${face.id}-${sim.time}`));
  maybeAdvanceChapter(sim);
}

function maybeAdvanceChapter(sim: FacetfallSim): void {
  const chapter = CHAPTERS[sim.chapter - 1];
  if (!chapter) return;
  if (sim.stats.lines < chapter.goalClears) return;
  if (sim.chapter >= 6) return;
  sim.chapter += 1;
  const next = CHAPTERS[sim.chapter - 1]!;
  let unlocked = 0;
  for (const id of FACE_IDS) {
    const face = sim.faces[id];
    const should = unlocked < next.faces;
    if (should && !face.unlocked) {
      face.unlocked = true;
      spawnOrTopOut(sim, face, sim.rng.fork(`${id}-unlock`));
      emit(sim, { type: "unlock", face: id });
    }
    if (face.unlocked) unlocked++;
  }
  emit(sim, { type: "chapter", amount: sim.chapter });
}

function stepFace(sim: FacetfallSim, face: FaceState, dt: number): void {
  if (!face.unlocked || face.topped || sim.over || sim.won) return;
  const scale = face.id === sim.focus ? 1 : RULES.stasisRate;
  const local = dt * scale;
  face.pressure = pressureOf(face.grid);
  if (!face.active) {
    spawnOrTopOut(sim, face, sim.rng.fork(`${face.id}-respawn-${sim.time}`));
    return;
  }
  face.fallAcc += local;
  const grounded = !fits(face.grid, { ...face.active, y: face.active.y + 1 });
  if (grounded) {
    face.lockAcc += local;
    if (face.lockAcc >= RULES.lockDelay) lockActive(sim, face);
    return;
  }
  face.lockAcc = 0;
  const interval = fallInterval(sim, face);
  while (face.fallAcc >= interval) {
    face.fallAcc -= interval;
    if (!tryMove(face, 0, 1)) break;
  }
}

export function stepSim(sim: FacetfallSim, dt: number): void {
  if (sim.paused || sim.over || sim.won) return;
  sim.time += dt;
  for (const id of FACE_IDS) stepFace(sim, sim.faces[id], dt);
  sim.replayAcc += dt;
  if (sim.replayAcc >= 0.25) {
    sim.replayAcc = 0;
    recordReplay(sim);
  }
}

export function moveFocus(sim: FacetfallSim, dir: "left" | "right" | "down" | "soft"): boolean {
  const face = sim.faces[sim.focus];
  if (dir === "soft" || dir === "down") return tryMove(face, 0, 1);
  const delta = FALL_DIRS[dir]!;
  if (tryMove(face, delta[0], 0)) {
    emit(sim, { type: "shift", face: sim.focus });
    return true;
  }
  return false;
}

export function rotateFocusShard(sim: FacetfallSim, dir: number): boolean {
  const ok = tryRotate(sim.faces[sim.focus], dir);
  if (ok) emit(sim, { type: "rotate_shard", face: sim.focus });
  return ok;
}

export function hardDrop(sim: FacetfallSim): void {
  const face = sim.faces[sim.focus];
  if (!face.active) return;
  while (tryMove(face, 0, 1)) sim.stats.score += 1;
  lockActive(sim, face);
  emit(sim, { type: "hard", face: sim.focus });
}

export function rotateCube(sim: FacetfallSim, yaw: number, pitch: number): FaceId {
  const orderYaw: FaceId[] = ["dawn", "tide", "grove", "ember"];
  let focus = sim.focus;
  if (yaw !== 0) {
    if (focus === "dusk" || focus === "void") focus = "dawn";
    const i = orderYaw.indexOf(focus);
    focus = orderYaw[(i + (yaw > 0 ? 1 : orderYaw.length - 1)) % orderYaw.length]!;
  }
  if (pitch !== 0) {
    if (pitch > 0) focus = focus === "void" ? "dawn" : "dusk";
    else focus = focus === "dusk" ? "dawn" : "void";
  }
  if (!sim.faces[focus].unlocked) {
    const fallback = FACE_IDS.find((id) => sim.faces[id].unlocked);
    if (fallback) focus = fallback;
  }
  if (focus !== sim.focus) {
    sim.focus = focus;
    sim.stats.rotates++;
    emit(sim, { type: "rotate_cube", face: focus });
  }
  return sim.focus;
}

export function setFocus(sim: FacetfallSim, face: FaceId): void {
  if (!sim.faces[face].unlocked) return;
  if (sim.focus === face) return;
  sim.focus = face;
  sim.stats.rotates++;
  emit(sim, { type: "rotate_cube", face });
}

function flushAgainst(face: FaceState, edge: EdgeId): boolean {
  if (!face.active) return false;
  const cells = occupies(face.active);
  if (edge === "left") return cells.some(([x]) => x <= 0);
  if (edge === "right") return cells.some(([x]) => x >= RULES.cols - 1);
  if (edge === "top") return cells.some(([, y]) => y <= 0);
  return cells.some(([, y]) => y >= RULES.rows - 1);
}

function buildIncoming(source: FaceId, edge: EdgeId, active: ActiveShard): ActiveShard {
  const rot = normalizeRot(active.rot);
  const mapped = occupies({ ...active, rot }).map(([x, y]) => mapAcross(source, edge, x, y));
  const local = occupies({ id: active.id, rot, x: 0, y: 0 });
  return {
    id: active.id,
    rot,
    x: Math.min(...mapped.map((c) => c.x)) - Math.min(...local.map((c) => c[0])),
    y: Math.min(...mapped.map((c) => c.y)) - Math.min(...local.map((c) => c[1])),
  };
}

export function edgeReady(sim: FacetfallSim, edge: EdgeId): boolean {
  if (sim.chapter < 3) return false;
  const face = sim.faces[sim.focus];
  if (!face.active || !flushAgainst(face, edge)) return false;
  const link = linkOf(sim.focus, edge);
  const dest = sim.faces[link.face];
  if (!dest.unlocked || dest.topped || dest.queued) return false;
  const incoming = buildIncoming(sim.focus, edge, face.active);
  return fits(dest.grid, incoming);
}

export function edgeCross(sim: FacetfallSim, edge: EdgeId): boolean {
  if (!edgeReady(sim, edge)) return false;
  const face = sim.faces[sim.focus];
  if (!face.active) return false;
  const link = linkOf(sim.focus, edge);
  const dest = sim.faces[link.face];
  if (!dest.unlocked || dest.topped) return false;
  const incoming = buildIncoming(sim.focus, edge, face.active);
  if (dest.queued) return false;
  if (!fits(dest.grid, incoming)) return false;
  if (dest.active) {
    dest.queued = incoming;
  } else {
    dest.active = incoming;
    dest.lockAcc = 0;
  }
  face.active = null;
  spawnOrTopOut(sim, face, sim.rng.fork(`${face.id}-after-cross`));
  sim.stats.edgeCrosses++;
  sim.focus = dest.id;
  emit(sim, { type: "edge", face: dest.id });
  return true;
}

export function ghostLanding(face: FaceState): ActiveShard | null {
  if (!face.active) return null;
  const ghost = { ...face.active };
  while (fits(face.grid, { ...ghost, y: ghost.y + 1 })) ghost.y += 1;
  return ghost;
}

export function windowLeft(sim: FacetfallSim, kind: "ring" | "cube"): number {
  const progress = kind === "ring" ? sim.ringProgress : sim.cubeProgress;
  const window = kind === "ring" ? RULES.ringWindowSeconds : RULES.cubeWindowSeconds;
  if (progress.length === 0) return window;
  let oldest = sim.time;
  for (const id of progress) oldest = Math.min(oldest, sim.faces[id].lastClearAt);
  return Math.max(0, window - (sim.time - oldest));
}

export function activePressure(sim: FacetfallSim): number {
  const unlocked = FACE_IDS.filter((id) => sim.faces[id].unlocked);
  if (unlocked.length === 0) return 0;
  return unlocked.reduce((sum, id) => sum + sim.faces[id].pressure, 0) / unlocked.length;
}

export function faceList(sim: FacetfallSim): FaceState[] {
  return FACE_IDS.map((id) => sim.faces[id]);
}

export function describeFace(id: FaceId): string {
  return FACE_BY_ID[id].name;
}
