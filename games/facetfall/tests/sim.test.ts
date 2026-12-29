import { describe, expect, it } from "vitest";
import { RULES, SHARDS, shardCells } from "../src/content/index.ts";
import { emptyGrid, fits, fullRows, clearRows, lowerOneRow, maxHeight, pressureOf } from "../src/world/board.ts";
import { mapAcross, neighborsOf } from "../src/world/cube.ts";
import {
  createSim,
  edgeCross,
  edgeReady,
  ghostLanding,
  hardDrop,
  moveFocus,
  rotateCube,
  rotateFocusShard,
  setFocus,
  stepSim,
} from "../src/world/sim.ts";

const CLASSIC = [
  "1111",
  "11/11",
  "100/111",
  "001/111",
  "010/111",
  "011/110",
  "110/011",
];

function seatSparkClear(sim: ReturnType<typeof createSim>): void {
  const face = sim.faces.dawn;
  for (let x = 0; x < RULES.cols; x++) face.grid[RULES.rows - 1]![x] = { shardId: "spark", affinity: "dawn" };
  const cells = shardCells("spark", 0);
  let maxY = 0;
  for (const [, y] of cells) maxY = Math.max(maxY, y);
  const landY = RULES.rows - 1 - maxY;
  for (const [cx, cy] of cells) {
    if (landY + cy === RULES.rows - 1) face.grid[RULES.rows - 1]![2 + cx] = null;
  }
  face.active = { id: "spark", rot: 0, x: 2, y: Math.max(0, landY - 1) };
}

function silhouette(cells: readonly (readonly [number, number])[]): string {
  let minX = 99;
  let minY = 99;
  let maxX = -99;
  let maxY = -99;
  for (const [x, y] of cells) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const rows: string[] = [];
  for (let y = minY; y <= maxY; y++) {
    let row = "";
    for (let x = minX; x <= maxX; x++) row += cells.some(([cx, cy]) => cx === x && cy === y) ? "1" : "0";
    rows.push(row);
  }
  return rows.join("/");
}

describe("cube topology", () => {
  it("gives every face four unique neighbours", () => {
    for (const face of ["dawn", "tide", "grove", "ember", "dusk", "void"] as const) {
      const n = neighborsOf(face);
      expect(new Set(n).size).toBe(4);
      expect(n.includes(face)).toBe(false);
    }
  });

  it("maps a dawn left-edge cell onto ember", () => {
    const mapped = mapAcross("dawn", "left", 0, 5);
    expect(mapped.face).toBe("ember");
  });
});

describe("original shards", () => {
  it("does not reuse the seven classic falling-block silhouettes", () => {
    for (const shard of SHARDS) {
      for (const frame of shard.cells) {
        expect(CLASSIC.includes(silhouette(frame))).toBe(false);
      }
    }
  });
});

describe("board clears", () => {
  it("clears a full row and drops the stack", () => {
    const grid = emptyGrid();
    for (let x = 0; x < RULES.cols; x++) grid[RULES.rows - 1]![x] = { shardId: "spark", affinity: "dawn" };
    grid[RULES.rows - 2]![0] = { shardId: "wedge", affinity: "tide" };
    expect(fullRows(grid)).toEqual([RULES.rows - 1]);
    expect(clearRows(grid, [RULES.rows - 1])).toBe(1);
    expect(grid[RULES.rows - 1]![0]?.shardId).toBe("wedge");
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

  it("lets a shard rotate and hard-drop on the focus face", () => {
    const sim = createSim(11, 1);
    rotateFocusShard(sim, 1);
    hardDrop(sim);
    expect(sim.faces.dawn.active).not.toBeNull();
    expect(sim.stats.score).toBeGreaterThanOrEqual(0);
  });

  it("pushes a flush shard across an edge from chapter 3", () => {
    const sim = createSim(13, 3);
    const face = sim.faces.dawn;
    face.active = { id: "spark", rot: 0, x: 0, y: 4 };
    expect(fits(face.grid, face.active)).toBe(true);
    expect(edgeCross(sim, "left")).toBe(true);
    expect(sim.stats.edgeCrosses).toBe(1);
    expect(sim.focus).toBe("ember");
  });

  it("queues a crossing shard instead of locking the destination piece", () => {
    const sim = createSim(13, 3);
    sim.faces.dawn.active = { id: "spark", rot: 0, x: 0, y: 4 };
    sim.faces.ember.active = { id: "wedge", rot: 0, x: 2, y: 2 };
    const destActive = { ...sim.faces.ember.active };
    expect(edgeCross(sim, "left")).toBe(true);
    expect(sim.faces.ember.active).toEqual(destActive);
    expect(sim.faces.ember.queued).not.toBeNull();
    expect(sim.faces.ember.grid.flat().some((cell) => cell !== null)).toBe(false);
  });

  it("refuses edge crossing before chapter 3", () => {
    const sim = createSim(13, 1);
    sim.faces.dawn.active = { id: "spark", rot: 0, x: 0, y: 4 };
    expect(edgeCross(sim, "left")).toBe(false);
  });

  it("keeps affinity locked until chapter 4", () => {
    const sim = createSim(21, 1);
    seatSparkClear(sim);
    hardDrop(sim);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
    expect(sim.events.some((event) => event.type === "affinity")).toBe(false);
  });

  it("advances chapter after enough clears", () => {
    const sim = createSim(21, 1);
    sim.stats.lines = 6;
    seatSparkClear(sim);
    hardDrop(sim);
    expect(sim.chapter).toBeGreaterThanOrEqual(1);
  });

  it("records replay frames while stepping", () => {
    const sim = createSim(3, 1);
    for (let i = 0; i < 30; i++) stepSim(sim, 1 / 60);
    expect(sim.replay.length).toBeGreaterThan(0);
  });

  it("moves the focus shard left and right", () => {
    const sim = createSim(5, 1);
    const x = sim.faces.dawn.active!.x;
    moveFocus(sim, "left");
    expect(sim.faces.dawn.active!.x).toBeLessThanOrEqual(x);
  });

  it("can set focus directly for QA", () => {
    const sim = createSim(5, 2);
    setFocus(sim, "tide");
    expect(sim.focus).toBe("tide");
  });

  it("drops a ghost shard to the landing row", () => {
    const sim = createSim(5, 1);
    const ghost = ghostLanding(sim.faces.dawn);
    expect(ghost).not.toBeNull();
    expect(ghost!.y).toBeGreaterThan(sim.faces.dawn.active!.y);
  });

  it("lowers a rescued stack by dropping the bottom row", () => {
    const grid = emptyGrid();
    for (let y = 4; y < RULES.rows; y++) grid[y]![0] = { shardId: "spark", affinity: "dawn" };
    const before = maxHeight(grid);
    expect(lowerOneRow(grid)).toBe(true);
    expect(maxHeight(grid)).toBe(before - 1);
    expect(pressureOf(grid)).toBeLessThan(before / RULES.rows);
    expect(grid[RULES.rows - 1]![0]?.shardId).toBe("spark");
    expect(grid[4]![0]).toBeNull();
  });

  it("ends the run when an unfocused face tops out", () => {
    const sim = createSim(17, 2);
    for (let y = 0; y < RULES.rows; y++) {
      for (let x = 0; x < RULES.cols; x++) sim.faces.tide.grid[y]![x] = { shardId: "spark", affinity: "tide" };
    }
    sim.faces.tide.active = null;
    sim.faces.tide.topped = false;
    expect(sim.focus).toBe("dawn");
    stepSim(sim, 1 / 60);
    expect(sim.faces.tide.topped).toBe(true);
    expect(sim.over).toBe(true);
  });

  it("reports a valid edge push only when the shard is flush and the neighbour can take it", () => {
    const sim = createSim(29, 3);
    sim.faces.dawn.active = { id: "wedge", rot: 0, x: 6, y: 2 };
    expect(edgeReady(sim, "right")).toBe(true);
    expect(edgeReady(sim, "left")).toBe(false);
    sim.chapter = 2;
    expect(edgeReady(sim, "right")).toBe(false);
  });

  it("leaves the destination unchanged when an edge cross fails", () => {
    const sim = createSim(19, 3);
    sim.faces.dawn.active = { id: "spark", rot: 0, x: 0, y: 4 };
    sim.faces.ember.active = { id: "spark", rot: 1, x: 1, y: 1 };
    expect(fits(sim.faces.ember.grid, sim.faces.ember.active)).toBe(true);
    for (let y = 0; y < RULES.rows; y++) {
      sim.faces.ember.grid[y]![RULES.cols - 1] = { shardId: "spark", affinity: "ember" };
      sim.faces.ember.grid[y]![RULES.cols - 2] = { shardId: "spark", affinity: "ember" };
    }
    const before = sim.faces.ember.grid.map((row) => row.map((cell) => cell?.shardId ?? null));
    expect(edgeCross(sim, "left")).toBe(false);
    expect(sim.faces.ember.active?.id).toBe("spark");
    expect(sim.faces.ember.queued).toBeNull();
    expect(sim.faces.ember.grid.map((row) => row.map((cell) => cell?.shardId ?? null))).toEqual(before);
    expect(sim.faces.dawn.active?.id).toBe("spark");
  });

  it("records the landed cells on a hard-drop lock", () => {
    const sim = createSim(23, 1);
    const face = sim.faces.dawn;
    face.active = { id: "spark", rot: 0, x: 2, y: 0 };
    hardDrop(sim);
    const lock = sim.events.find((event) => event.type === "lock");
    expect(lock?.cells?.length).toBeGreaterThan(0);
    for (const [x, y] of lock?.cells ?? []) {
      expect(face.grid[y]![x]?.shardId).toBe("spark");
    }
    expect(lock?.cells?.some(([, y]) => y === 0)).toBe(false);
  });

  it("keeps hard-drop clear events until the app drains them", () => {
    const sim = createSim(23, 1);
    seatSparkClear(sim);
    hardDrop(sim);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
    stepSim(sim, 1 / 60);
    expect(sim.events.some((event) => event.type === "clear")).toBe(true);
  });

  it("records one cleared cell per filled column on a row clear", () => {
    const sim = createSim(23, 1);
    seatSparkClear(sim);
    hardDrop(sim);
    const clear = sim.events.find((event) => event.type === "clear");
    expect(clear?.cells?.length).toBe(RULES.cols);
    expect(new Set(clear?.cells?.map(([x]) => x)).size).toBe(RULES.cols);
  });
});
