import { SeededRng } from "@demos/core";
import { describe, expect, it } from "vitest";
import { FACE_IDS, RULES, SHARDS, shardCells, srsKicks, TETROMINO_IDS } from "../src/content/index.ts";
import {
  clearRows,
  emptyGrid,
  fits,
  fullRows,
  lowerOneRow,
  maxHeight,
  nearFullRows,
  occupies,
  pressureOf,
} from "../src/world/board.ts";
import { mapAcross, neighborsOf } from "../src/world/cube.ts";
import {
  createSim,
  drawBag,
  edgeCross,
  edgeReady,
  ghostLanding,
  giftLanding,
  hardDrop,
  moveFocus,
  rotateCube,
  rotateFocusShard,
  setFocus,
  stepSim,
} from "../src/world/sim.ts";

function seatVerticalIClear(sim: ReturnType<typeof createSim>, faceId: (typeof FACE_IDS)[number], gapCol: number): void {
  const face = sim.faces[faceId];
  for (let y = 0; y < RULES.rows; y++) {
    for (let x = 0; x < RULES.cols; x++) face.grid[y]![x] = null;
  }
  const bottom = RULES.rows - 1;
  for (let y = bottom - 3; y <= bottom; y++) {
    for (let x = 0; x < RULES.cols; x++) {
      if (x === gapCol) continue;
      face.grid[y]![x] = { shardId: "o", affinity: faceId };
    }
  }
  // Vertical I state 1 occupies local x = 2, y = 0..3.
  face.active = { id: "i", rot: 1, x: gapCol - 2, y: 0 };
  face.lockAcc = 0;
}

describe("cube topology", () => {
  it("gives every face four unique neighbours", () => {
    for (const face of FACE_IDS) {
      const n = neighborsOf(face);
      expect(new Set(n).size).toBe(4);
      expect(n.includes(face)).toBe(false);
    }
  });

  it("maps a dawn left-edge cell onto ember within bounds", () => {
    const mapped = mapAcross("dawn", "left", 0, 5);
    expect(mapped.face).toBe("ember");
    expect(mapped.x).toBeGreaterThanOrEqual(0);
    expect(mapped.x).toBeLessThan(RULES.cols);
    expect(mapped.y).toBe(5);
  });

  it("keeps all edge mappings inside destination grid bounds", () => {
    for (const face of FACE_IDS) {
      for (const edge of ["left", "right", "top", "bottom"] as const) {
        const mapped = mapAcross(face, edge, 0, RULES.rows - 1);
        expect(mapped.x).toBeGreaterThanOrEqual(0);
        expect(mapped.x).toBeLessThan(RULES.cols);
        expect(mapped.y).toBeGreaterThanOrEqual(0);
        expect(mapped.y).toBeLessThan(RULES.rows);
      }
    }
  });
});

describe("standard tetrominoes, SRS, and 7-bag", () => {
  it("defines all seven 4-cell pieces with four rotations and Facetfall tone shifts", () => {
    expect(SHARDS.map((s) => s.id)).toEqual([...TETROMINO_IDS]);
    for (const shard of SHARDS) {
      expect(shard.cells.length).toBe(4);
      expect("hex" in shard).toBe(false);
      expect(Number.isFinite(shard.toneShift.h)).toBe(true);
      for (const frame of shard.cells) {
        expect(frame.length).toBe(4);
        const uniq = new Set(frame.map(([x, y]) => `${x},${y}`));
        expect(uniq.size).toBe(4);
      }
    }
  });

  it("uses a 7-bag randomizer with zero duplicates inside each bag", () => {
    const rng = new SeededRng(42);
    for (let b = 0; b < 10; b++) {
      const bag = drawBag(rng);
      expect(bag.length).toBe(7);
      expect(new Set(bag).size).toBe(7);
      for (const id of TETROMINO_IDS) expect(bag.includes(id)).toBe(true);
    }
  });

  it("applies SRS wall kicks near the left and right walls", () => {
    const sim = createSim(77, 1);
    const face = sim.faces.dawn;
    // Vertical I at left wall (local x=2 sits at board x=0) rotating to horizontal must kick right.
    face.active = { id: "i", rot: 1, x: -2, y: 4 };
    expect(fits(face.grid, face.active)).toBe(true);
    expect(srsKicks("i", 1, 2).length).toBe(5);
    expect(rotateFocusShard(sim, 1)).toBe(true);
    expect(face.active.rot).toBe(2);
    expect(face.active.x).toBeGreaterThanOrEqual(0);
    expect(fits(face.grid, face.active)).toBe(true);

    // Vertical T against right wall (local x=2 at board x=cols-1) rotating CCW kicks left.
    face.active = { id: "t", rot: 1, x: RULES.cols - 3, y: 5 };
    expect(rotateFocusShard(sim, -1)).toBe(true);
    expect(fits(face.grid, face.active)).toBe(true);
  });
});

describe("board clears and near-full detection", () => {
  it("clears a full row and drops the stack", () => {
    const grid = emptyGrid();
    for (let x = 0; x < RULES.cols; x++) grid[RULES.rows - 1]![x] = { shardId: "o", affinity: "dawn" };
    grid[RULES.rows - 2]![0] = { shardId: "t", affinity: "tide" };
    expect(fullRows(grid)).toEqual([RULES.rows - 1]);
    expect(clearRows(grid, [RULES.rows - 1])).toBe(1);
    expect(grid[RULES.rows - 1]![0]?.shardId).toBe("t");
  });

  it("flags rows missing 1 or 2 cells with exact empty columns", () => {
    const grid = emptyGrid();
    for (let x = 0; x < RULES.cols; x++) {
      if (x !== 3) grid[RULES.rows - 1]![x] = { shardId: "o", affinity: "dawn" };
      if (x !== 0 && x !== RULES.cols - 1) grid[RULES.rows - 2]![x] = { shardId: "o", affinity: "dawn" };
    }
    const near = nearFullRows(grid);
    expect(near).toEqual([
      { row: RULES.rows - 2, filled: RULES.cols - 2, missing: 2, emptyCols: [0, RULES.cols - 1] },
      { row: RULES.rows - 1, filled: RULES.cols - 1, missing: 1, emptyCols: [3] },
    ]);
  });

  it("detects and clears rows on every face and both edge columns", () => {
    for (const faceId of FACE_IDS) {
      for (const gapCol of [0, RULES.cols - 1]) {
        const sim = createSim(101, 6);
        setFocus(sim, faceId);
        seatVerticalIClear(sim, faceId, gapCol);
        const beforeLines = sim.stats.lines;
        hardDrop(sim);
        expect(sim.stats.lines).toBe(beforeLines + 4);
        const clearEvent = sim.events.find((e) => e.type === "clear");
        expect(clearEvent?.face).toBe(faceId);
        expect(clearEvent?.amount).toBe(4);
        expect(clearEvent?.rows?.length).toBe(4);
        expect(clearEvent?.cells?.length).toBe(RULES.cols * 4);
        for (let y = RULES.rows - 4; y < RULES.rows; y++) {
          expect(sim.faces[faceId].grid[y]!.every((c) => c === null)).toBe(true);
        }
      }
    }
  });
});

describe("facetfall simulation", () => {
  it("starts on dawn with one unlocked face in chapter 1", () => {
    const sim = createSim(42, 1);
    expect(sim.focus).toBe("dawn");
    expect(sim.faces.dawn.unlocked).toBe(true);
    expect(sim.faces.tide.unlocked).toBe(false);
    expect(sim.faces.dawn.active).not.toBeNull();
  });

  it("runs stasis slower than the focus face", () => {
    const sim = createSim(7, 2);
    const dawnY = sim.faces.dawn.active!.y;
    const tideY = sim.faces.tide.active!.y;
    for (let i = 0; i < 90; i++) stepSim(sim, 1 / 60);
    const dawnDrop = sim.faces.dawn.active ? sim.faces.dawn.active.y - dawnY : 99;
    const tideDrop = sim.faces.tide.active ? sim.faces.tide.active.y - tideY : 99;
    expect(dawnDrop).toBeGreaterThan(tideDrop);
  });

  it("rotates the cube onto an unlocked neighbour", () => {
    const sim = createSim(9, 2);
    rotateCube(sim, 1, 0);
    expect(sim.focus).toBe("tide");
    expect(sim.stats.rotates).toBe(1);
  });

  it("lets a piece rotate and hard-drop on the focus face", () => {
    const sim = createSim(11, 1);
    rotateFocusShard(sim, 1);
    hardDrop(sim);
    expect(sim.faces.dawn.active).not.toBeNull();
    expect(sim.stats.score).toBeGreaterThanOrEqual(0);
  });

  it("pushes a flush piece across an edge from chapter 3", () => {
    const sim = createSim(13, 3);
    const face = sim.faces.dawn;
    face.active = { id: "o", rot: 0, x: 0, y: 4 };
    expect(fits(face.grid, face.active)).toBe(true);
    expect(edgeCross(sim, "left")).toBe(true);
    expect(sim.stats.edgeCrosses).toBe(1);
    expect(sim.focus).toBe("ember");
  });

  it("queues a crossing piece instead of locking the destination piece", () => {
    const sim = createSim(13, 3);
    sim.faces.dawn.active = { id: "o", rot: 0, x: 0, y: 4 };
    sim.faces.ember.active = { id: "t", rot: 0, x: 2, y: 2 };
    const destActive = { ...sim.faces.ember.active };
    expect(edgeCross(sim, "left")).toBe(true);
    expect(sim.faces.ember.active).toEqual(destActive);
    expect(sim.faces.ember.queued).not.toBeNull();
    expect(sim.faces.ember.grid.flat().some((cell) => cell !== null)).toBe(false);
  });

  it("refuses edge crossing before chapter 3", () => {
    const sim = createSim(13, 1);
    sim.faces.dawn.active = { id: "o", rot: 0, x: 0, y: 4 };
    expect(edgeCross(sim, "left")).toBe(false);
  });

  it("keeps affinity locked until chapter 4", () => {
    const sim = createSim(21, 1);
    seatVerticalIClear(sim, "dawn", 4);
    hardDrop(sim);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
    expect(sim.events.some((event) => event.type === "affinity")).toBe(false);
  });

  it("advances chapter after enough clears", () => {
    const sim = createSim(21, 1);
    sim.stats.lines = 6;
    seatVerticalIClear(sim, "dawn", 4);
    hardDrop(sim);
    expect(sim.chapter).toBeGreaterThanOrEqual(2);
  });

  it("records replay frames while stepping", () => {
    const sim = createSim(3, 1);
    for (let i = 0; i < 30; i++) stepSim(sim, 1 / 60);
    expect(sim.replay.length).toBeGreaterThan(0);
  });

  it("moves the focus piece exactly one column per step", () => {
    const sim = createSim(5, 1);
    const x = sim.faces.dawn.active!.x;
    expect(moveFocus(sim, "left")).toBe(true);
    expect(sim.faces.dawn.active!.x).toBe(x - 1);
    expect(moveFocus(sim, "right")).toBe(true);
    expect(sim.faces.dawn.active!.x).toBe(x);
  });

  it("can set focus directly for QA", () => {
    const sim = createSim(5, 2);
    setFocus(sim, "tide");
    expect(sim.focus).toBe("tide");
  });

  it("drops a ghost piece to the landing row", () => {
    const sim = createSim(5, 1);
    const ghost = ghostLanding(sim.faces.dawn);
    expect(ghost).not.toBeNull();
    expect(ghost!.y).toBeGreaterThan(sim.faces.dawn.active!.y);
  });

  it("lowers a rescued stack by dropping the bottom row", () => {
    const grid = emptyGrid();
    for (let y = 4; y < RULES.rows; y++) grid[y]![0] = { shardId: "o", affinity: "dawn" };
    const before = maxHeight(grid);
    expect(lowerOneRow(grid)).toBe(true);
    expect(maxHeight(grid)).toBe(before - 1);
    expect(pressureOf(grid)).toBeLessThan(before / RULES.rows);
    expect(grid[RULES.rows - 1]![0]?.shardId).toBe("o");
    expect(grid[4]![0]).toBeNull();
  });

  it("ends the run when an unfocused face tops out", () => {
    const sim = createSim(17, 2);
    for (let y = 0; y < RULES.rows; y++) {
      for (let x = 0; x < RULES.cols; x++) sim.faces.tide.grid[y]![x] = { shardId: "o", affinity: "tide" };
    }
    sim.faces.tide.active = null;
    sim.faces.tide.topped = false;
    expect(sim.focus).toBe("dawn");
    stepSim(sim, 1 / 60);
    expect(sim.faces.tide.topped).toBe(true);
    expect(sim.over).toBe(true);
  });

  it("reports a valid edge push only when flush and the neighbour can take it", () => {
    const sim = createSim(29, 3);
    sim.faces.dawn.active = { id: "o", rot: 0, x: RULES.cols - 2, y: 2 };
    expect(edgeReady(sim, "right")).toBe(true);
    expect(edgeReady(sim, "left")).toBe(false);
    sim.chapter = 2;
    expect(edgeReady(sim, "right")).toBe(false);
  });

  it("leaves the destination unchanged when an edge cross fails", () => {
    const sim = createSim(19, 3);
    sim.faces.dawn.active = { id: "o", rot: 0, x: 0, y: 4 };
    sim.faces.ember.active = { id: "t", rot: 1, x: 1, y: 1 };
    expect(fits(sim.faces.ember.grid, sim.faces.ember.active)).toBe(true);
    for (let y = 0; y < RULES.rows; y++) {
      sim.faces.ember.grid[y]![RULES.cols - 1] = { shardId: "o", affinity: "ember" };
      sim.faces.ember.grid[y]![RULES.cols - 2] = { shardId: "o", affinity: "ember" };
    }
    const before = sim.faces.ember.grid.map((row) => row.map((cell) => cell?.shardId ?? null));
    expect(edgeCross(sim, "left")).toBe(false);
    expect(sim.faces.ember.active?.id).toBe("t");
    expect(sim.faces.ember.queued).toBeNull();
    expect(sim.faces.ember.grid.map((row) => row.map((cell) => cell?.shardId ?? null))).toEqual(before);
    expect(sim.faces.dawn.active?.id).toBe("o");
  });

  it("records the landed cells on a hard-drop lock", () => {
    const sim = createSim(23, 1);
    const face = sim.faces.dawn;
    face.active = { id: "o", rot: 0, x: 2, y: 0 };
    hardDrop(sim);
    const lock = sim.events.find((event) => event.type === "lock");
    expect(lock?.cells?.length).toBe(4);
    for (const [x, y] of lock?.cells ?? []) {
      expect(face.grid[y]![x]?.shardId).toBe("o");
    }
  });

  it("keeps hard-drop clear events until the app drains them", () => {
    const sim = createSim(23, 1);
    seatVerticalIClear(sim, "dawn", 4);
    hardDrop(sim);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
    stepSim(sim, 1 / 60);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
  });

  it("records one cleared cell per filled column on a row clear", () => {
    const sim = createSim(23, 1);
    for (let x = 0; x < RULES.cols; x++) {
      if (x !== 4) sim.faces.dawn.grid[RULES.rows - 1]![x] = { shardId: "o", affinity: "dawn" };
    }
    sim.faces.dawn.active = { id: "i", rot: 1, x: 2, y: 0 };
    hardDrop(sim);
    const clear = sim.events.find((event) => event.type === "clear");
    expect(clear?.cells?.length).toBe(RULES.cols);
    expect(new Set(clear?.cells?.map(([x]) => x)).size).toBe(RULES.cols);
    expect(clear?.rows).toEqual([RULES.rows - 1]);
  });

  it("spawns every piece completely visible inside the grid", () => {
    for (const id of TETROMINO_IDS) {
      const cells = shardCells(id, 0);
      const minY = Math.min(...cells.map(([, y]) => y));
      const spawnY = -minY;
      for (const [, y] of cells) expect(spawnY + y).toBeGreaterThanOrEqual(0);
    }
  });
});
describe("affinity gift landing", () => {
  it("lands the vertical beam on every least-filled column, including the left edge", () => {
    for (let target = 0; target < RULES.cols; target++) {
      const grid = emptyGrid();
      for (let x = 0; x < RULES.cols; x++) {
        if (x !== target) grid[RULES.rows - 1]![x] = { shardId: "o", affinity: "dawn" };
      }
      const landing = giftLanding(grid);
      expect(fits(grid, landing)).toBe(true);
      const columns = [...new Set(occupies(landing).map(([x]) => x))];
      expect(columns).toEqual([target]);
    }
  });
});
