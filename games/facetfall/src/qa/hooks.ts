import type { FacetfallApp } from "../app/index.ts";
import { audioBufferToWav, renderIntroMix } from "../audio/score.ts";
import { emptyIntent } from "../game/input.ts";
import { shardCells } from "../content/index.ts";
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
    edgeCross(edge: "left" | "right" = "right") {
      const crossed = crossEdge(app.sim, edge);
      app.flushSimEvents();
      return crossed;
    },
    seatFlush(edge: "left" | "right" = "right") {
      const face = app.sim.faces[app.sim.focus];
      face.active = { id: "wedge", rot: 0, x: edge === "left" ? 0 : 6, y: 2 };
      face.lockAcc = 0;
      return face.active;
    },
    fillAndClearFace(faceId: "dawn" | "tide" | "grove" | "ember" | "dusk" | "void") {
      setFocus(app.sim, faceId);
      return hooks.fillAndClear();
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
      const shards = ["spark", "wedge", "chevron", "facet", "flame"] as const;
      for (const face of Object.values(app.sim.faces)) {
        if (!face.unlocked) continue;
        for (let y = 10; y < 16; y++) {
          for (let x = 0; x < 8; x++) {
            if ((x + y + face.id.length) % 3 === 0) continue;
            face.grid[y]![x] = { shardId: shards[(x + y) % shards.length]!, affinity: face.id };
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
      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 8; x++) face.grid[y]![x] = null;
      }
      for (let x = 0; x < 8; x++) face.grid[15]![x] = { shardId: "spark", affinity: face.id };
      const cells = shardCells("spark", 0);
      let maxY = 0;
      for (const [, y] of cells) maxY = Math.max(maxY, y);
      const landY = 15 - maxY;
      for (const [cx, cy] of cells) {
        if (landY + cy === 15) face.grid[15]![2 + cx] = null;
      }
      face.active = { id: "spark", rot: 0, x: 2, y: Math.max(0, landY - 2) };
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
