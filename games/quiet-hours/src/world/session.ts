import { SeededRng } from "@demos/core";
import { DEFAULT_SEED, MECHANICS, type MechanicId, SCENE_ORDER } from "../content/index.ts";
import { MECHANIC_REGISTRY } from "./mechanics/index.ts";
import {
  type NarrativeState,
  applySceneChoice,
  createInitialNarrativeState,
  recordNpcRewind,
} from "./narrative.ts";
import type { FoleyCue, SceneInput, SceneSim, SceneSnapshot } from "./types.ts";

export interface RewindAwareSim extends SceneSim {
  setRewindHandler?: (fn: () => void) => void;
  getRewindsUsed?: () => number;
}

export class QuietHoursSession {
  state: NarrativeState;
  scene: RewindAwareSim;
  private rng: SeededRng;

  constructor(initial?: NarrativeState) {
    this.state = initial ? { ...initial } : createInitialNarrativeState(DEFAULT_SEED);
    this.rng = new SeededRng(this.state.seed);
    this.scene = this.spawnScene(this.state.currentSceneId);
  }

  private spawnScene(id: MechanicId): RewindAwareSim {
    const factory = MECHANIC_REGISTRY[id];
    const sim = factory(this.rng.fork(`${id}:${this.state.revisitCount}`), this.state) as RewindAwareSim;
    sim.setRewindHandler?.(() => {
      const count = (this.state.npcMemories.nora?.rewindsWitnessed ?? 0) + 1;
      this.state = recordNpcRewind(
        this.state,
        "nora",
        `Nora caught Mara rewinding the kitchen clock (pass ${count}).`,
      );
    });
    return sim;
  }

  step(dt: number, input: SceneInput, emitFoley: (cue: FoleyCue) => void): void {
    this.scene.step(dt, input, emitFoley);
  }

  invokeAction(actionId: string, emitFoley: (cue: FoleyCue) => void): void {
    this.scene.invokeAction(actionId, emitFoley);
  }

  snapshot(): SceneSnapshot {
    return this.scene.snapshot();
  }

  commitChoice(choiceId: string): NarrativeState {
    const rewindsUsed = this.scene.getRewindsUsed?.() ?? 0;
    const activeId = this.state.currentSceneId;
    this.state = applySceneChoice(this.state, activeId, choiceId, rewindsUsed);
    if (!this.state.activeEnding && this.state.currentSceneId !== activeId) {
      this.scene = this.spawnScene(this.state.currentSceneId);
    }
    return this.state;
  }

  jumpToScene(sceneId: MechanicId): void {
    this.state = {
      ...this.state,
      currentSceneId: sceneId,
      activeEnding: null,
      emotionalState: MECHANICS[sceneId].emotion,
      revisitCount: this.state.revisitCount + 1,
    };
    this.scene = this.spawnScene(sceneId);
  }

  reset(seed = DEFAULT_SEED): void {
    const unlockedEndings = [...this.state.unlockedEndings];
    this.state = {
      ...createInitialNarrativeState(seed),
      unlockedEndings,
    };
    this.rng = new SeededRng(seed);
    this.scene = this.spawnScene(SCENE_ORDER[0]!);
  }
}
