import type { FacetfallApp } from "../app/index.ts";
import { audioBufferToWav, renderIntroMix } from "../audio/score.ts";
import { RULES, shardCells, TETROMINO_IDS } from "../content/index.ts";
import { emptyIntent } from "../game/input.ts";
import { createSim, edgeCross as crossEdge, hardDrop, rotateCube, setFocus, stepSim } from "../world/index.ts";

export function attachTestHooks(app: FacetfallApp): void {
  const hooks = {
    app,
    manual(on: boolean) {
      app.manual = on;
    },
    step(seconds: number, draw = true) {
      app.step(seconds, draw);
      return app.diagnostics();
    },
    start() {
      app.start();
      return app.diagnostics();
    },
    restart() {
      app.restart();
    },
    rotateCube(yaw: number) {
      rotateCube(app.sim, yaw, 0);
      app.flushSimEvents();
    },
    setFocus(face: "dawn" | "tide" | "grove" | "ember" | "dusk" | "void") {
      setFocus(app.sim, face);
    },
    hardDrop() {
      hardDrop(app.sim);
      app.flushSimEvents();
    },
    wellRect() {
      return app.wellRect();
    },
    cubeRect() {
      return app.cubeRect();
    },
    captureAudio() {
      return app.captureAudio();
    },
    audioState() {
      return app.audioState();
    },
    setFacePressure(faceId: "dawn" | "tide" | "grove" | "ember" | "dusk" | "void", fillRows: number) {
      const face = app.sim.faces[faceId];
      face.unlocked = true;
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) {
          const fill = y >= RULES.rows - fillRows && (x + y) % 5 !== 0;
          face.grid[y]![x] = fill ? { shardId: TETROMINO_IDS[(x + y) % TETROMINO_IDS.length]!, affinity: faceId } : null;
        }
      }
      face.pressure = Math.min(1, fillRows / RULES.rows);
      return { faceId, pressure: face.pressure, fillRows };
    },
    triggerGameOver(won = false) {
      app.sim.won = won;
      app.sim.over = !won;
      app.presentFinale();
      return app.audioState();
    },
    edgeCross(edge: "left" | "right" = "right") {
      const crossed = crossEdge(app.sim, edge);
      app.flushSimEvents();
      return crossed;
    },
    seatFlush(edge: "left" | "right" = "right") {
      const face = app.sim.faces[app.sim.focus];
      face.active = { id: "o", rot: 0, x: edge === "left" ? 0 : RULES.cols - 2, y: 2 };
      face.lockAcc = 0;
      return face.active;
    },
    fillAndClearFace(faceId: "dawn" | "tide" | "grove" | "ember" | "dusk" | "void") {
      setFocus(app.sim, faceId);
      return hooks.fillAndClear();
    },
    stageNearFullRow(gapCol = 4, activeId: "i" | "o" | "t" | "s" | "z" | "j" | "l" = "i", activeRot = 1, activeX = 2) {
      const face = app.sim.faces[app.sim.focus];
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) face.grid[y]![x] = null;
      }
      const row = RULES.rows - 1;
      for (let x = 0; x < RULES.cols; x++) {
        if (x === gapCol) continue;
        face.grid[row]![x] = { shardId: TETROMINO_IDS[x % TETROMINO_IDS.length]!, affinity: face.id };
      }
      face.active = { id: activeId, rot: activeRot, x: activeX, y: 0 };
      face.fallAcc = 0;
      face.lockAcc = 0;
      return { row, gapCol, active: { ...face.active } };
    },
    forceChapter(chapter: number) {
      app.input.queued = emptyIntent();
      app.input.keys.clear();
      app.sim = createSim(app.sim.seed, chapter);
    },
    setFilmCard(kind: "title" | "end" | null) {
      app.setFilmCard(kind);
    },
    paintWell() {
      for (const face of Object.values(app.sim.faces)) {
        if (!face.unlocked) continue;
        for (let y = Math.max(0, RULES.rows - 5); y < RULES.rows; y++) {
          for (let x = 0; x < RULES.cols; x++) {
            if ((x + y + face.id.length) % 4 === 0) continue;
            face.grid[y]![x] = { shardId: TETROMINO_IDS[(x + y) % TETROMINO_IDS.length]!, affinity: face.id };
          }
        }
      }
    },
    async renderIntroAudio(seconds = 36) {
      const rendered = await renderIntroMix(seconds);
      const raw = rendered.get() as AudioBuffer | undefined;
      if (!raw) throw new Error("intro mix produced no buffer");
      const wav = audioBufferToWav(raw);
      const bytes = new Uint8Array(wav);
      let bin = "";
      for (const b of bytes) bin += String.fromCharCode(b);
      return btoa(bin);
    },
    fillAndClear() {
      const face = app.sim.faces[app.sim.focus];
      for (let y = 0; y < RULES.rows; y++) {
        for (let x = 0; x < RULES.cols; x++) face.grid[y]![x] = null;
      }
      const row = RULES.rows - 1;
      for (let x = 0; x < RULES.cols; x++) face.grid[row]![x] = { shardId: "o", affinity: face.id };
      const cells = shardCells("i", 1);
      let maxY = 0;
      for (const [, y] of cells) maxY = Math.max(maxY, y);
      const landY = row - maxY;
      for (const [cx, cy] of cells) {
        if (landY + cy === row) face.grid[row]![2 + cx] = null;
      }
      face.active = { id: "i", rot: 1, x: 2, y: Math.max(0, landY - 2) };
      const before = app.sim.stats.lines;
      hardDrop(app.sim);
      app.flushSimEvents();
      return { cleared: app.sim.stats.lines > before, lines: app.sim.stats.lines };
    },
    forceFinale(won: boolean) {
      app.sim.won = won;
      app.sim.over = !won;
      app.presentFinale();
    },
    getDiagnostics() {
      return app.diagnostics();
    },
    lookGlass() {
      return app.diagnostics().glass;
    },
    look() {
      const canvas = app.canvas;
      const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
      if (!gl) return null;
      const w = Math.min(96, canvas.width);
      const h = Math.min(96, canvas.height);
      const x = Math.max(0, Math.floor(canvas.width / 2 - w / 2));
      const y = Math.max(0, Math.floor(canvas.height / 2 - h / 2));
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(x, y, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let sum = 0;
      let black = 0;
      let min = 255;
      let max = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const v = (pixels[i]! + pixels[i + 1]! + pixels[i + 2]!) / 3;
        sum += v;
        if (v < 8) black++;
        if (v < min) min = v;
        if (v > max) max = v;
      }
      const n = w * h;
      return { mean: sum / n, black: black / n, spread: max - min };
    },
  };
  (window as unknown as { __GAME_TEST_HOOKS__: typeof hooks }).__GAME_TEST_HOOKS__ = hooks;
  void stepSim;
}
