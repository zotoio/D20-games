import type { App } from "../app/app.ts";

/** Lets a script drive the game. Loaded only in development or with `?qa=1`. */
export function installHooks(app: App): void {
  Object.assign(window, {
    __GAME_TEST_HOOKS__: {
      app,
      manual: (on: boolean) => {
        app.running = !on;
      },
      step: (seconds: number) => {
        for (let t = 0; t < seconds; t += 1 / 30) app.frame(1 / 30);
      },
      getDiagnostics: () => {
        const { memory, render } = app.renderer.info;
        const { scoring, collecting } = app.game.sys;
        return { score: scoring.score, left: scoring.left, taken: collecting.taken.size, over: app.game.over, geometries: memory.geometries, calls: render.calls };
      },
    },
  });
}
