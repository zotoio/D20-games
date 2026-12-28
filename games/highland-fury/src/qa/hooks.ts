import type { HighlandFuryApp } from "../app/app.ts";
import type { BrushKind, MutationKind, StageId } from "../content/weird.ts";
import type { BotName } from "../game/bots.ts";
import type { SimInput } from "../game/sim.ts";

export interface GameTestHooks {
  readonly app: HighlandFuryApp;
  manual(on: boolean): void;
  step(seconds: number, render?: boolean): void;
  setInput(input: SimInput | null): void;
  playBot(name: BotName, seconds: number, render?: boolean): void;
  skipToBeach(): void;
  startStage(stageId: StageId, seed?: number): void;
  selectBrush(kind: BrushKind): void;
  triggerMooShockwave(): boolean;
  grantMutation(cowIndex: number, mutation: MutationKind): boolean;
  unlockAllStages(): void;
  setShowLineage(on: boolean): void;
  triggerSlowMoPreview(x: number, z: number, heavy?: boolean, advanceSec?: number): void;
  waitForAssets(): Promise<void>;
  getDiagnostics(): Record<string, unknown>;
}

declare global {
  interface Window {
    __GAME_TEST_HOOKS__?: GameTestHooks;
  }
}

export function installTestHooks(app: HighlandFuryApp): void {
  window.__GAME_TEST_HOOKS__ = {
    app,
    manual: (on) => app.setManual(on),
    step: (seconds, render = true) => app.stepSeconds(seconds, render),
    setInput: (input) => app.setInputOverride(input),
    playBot: (name, seconds, render = true) => app.playBot(name, seconds, render),
    skipToBeach: () => app.skipToBeach(),
    startStage: (stageId, seed) => app.startStage(stageId, seed),
    selectBrush: (kind) => app.selectBrush(kind),
    triggerMooShockwave: () => app.triggerMooShockwave(),
    grantMutation: (cowIndex, mutation) => app.grantMutation(cowIndex, mutation),
    unlockAllStages: () => app.unlockAllStages(),
    setShowLineage: (on) => {
      app.showLineage = on;
      app.stepSeconds(0, true);
    },
    triggerSlowMoPreview: (x, z, heavy = true, advanceSec = 0.08) =>
      app.triggerSlowMoPreview(x, z, heavy, advanceSec),
    waitForAssets: () => app.waitForOptionalAssets(),
    getDiagnostics: () => app.getDiagnostics(),
  };
}
