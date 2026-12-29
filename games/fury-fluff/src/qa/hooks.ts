import type { App } from "../app/app.ts";
import type { SimInput } from "../game/types.ts";

/** Drives Fury Fluff deterministically from QA scripts. Loaded only in DEV or with `?qa=1`. */
export function installHooks(app: App): void {
  Object.assign(window, {
    __GAME_TEST_HOOKS__: {
      app,
      manual: (on: boolean) => {
        app.running = !on;
      },
      start: () => app.startPlay(),
      restart: (seed?: number) => app.restart(seed),
      setInput: (input: Partial<SimInput> | null) => app.setInputOverride(input),
      step: (seconds: number, render = true) => {
        const dt = 1 / 30;
        const steps = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < steps; i++) {
          app.frame(dt, render && i === steps - 1);
        }
      },
      getDiagnostics: () => {
        const { memory, render } = app.renderer.info;
        const s = app.sim;
        return {
          screen: app.screen,
          phase: s.phase,
          over: s.over,
          loseReason: s.loseReason,
          time: Number(s.time.toFixed(2)),
          score: s.score,
          restored: s.restoredCount,
          goal: s.restoredGoal,
          gardenHp: Number(s.gardenHp.toFixed(1)),
          playerHp: s.player.hp,
          seeds: s.player.seeds,
          anger: Number(s.player.anger.toFixed(1)),
          x: Number(s.player.x.toFixed(2)),
          z: Number(s.player.z.toFixed(2)),
          mowers: s.mowers.length,
          rivals: s.rivals.length,
          mowersBonked: s.stats.mowersBonked,
          rivalCrashes: s.stats.rivalCrashes,
          tutorialStep: s.tutorialStep,
          band: app.band.snapshot(),
          geometries: memory.geometries,
          calls: render.calls,
          quality: app.stage.quality,
          qualityOverride: app.qualityOverride,
        };
      },
    },
  });
}
