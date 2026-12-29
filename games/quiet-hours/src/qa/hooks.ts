import type { QuietHoursApp } from "../app/index.ts";
import { type EmotionalState, MECHANICS, type MechanicId, SCENE_ORDER } from "../content/index.ts";

export interface QuietHoursTestHooks {
  readonly app: QuietHoursApp;
  manual(on: boolean): void;
  step(seconds: number, draw?: boolean): void;
  setDrawProgress(value: number | null): void;
  jumpToScene(id: MechanicId, emotion?: EmotionalState): void;
  invokeAction(actionId: string): void;
  commitChoice(choiceId: string): void;
  playFullBranch(branch: "shared_harbour" | "honest_morning" | "borrowed_loop" | "quiet_fracture"): void;
  recreateRenderer(): void;
  look(): { mean: number; spread: number; colour: number; black: number; white: number } | null;
  getDiagnostics(): {
    page: string;
    modal: string;
    sceneId: MechanicId;
    emotion: EmotionalState;
    graphicsQuality: string;
    guidance: ReturnType<QuietHoursApp["renderer"]["getGuidanceDebugState"]>;
    helpIntroActive: boolean;
    helpIntroReason: string | null;
    seenHelpChapters: string[];
    truthsSpoken: number;
    debtsSettled: number;
    halvesReunited: boolean;
    hoursBorrowed: number;
    roomsRemembered: string[];
    noraRewinds: number;
    activeEnding: string | null;
    unlockedEndings: string[];
    gpu: ReturnType<QuietHoursApp["renderer"]["getGpuStats"]>;
    audioRunning: boolean;
    ambientIntensity: number;
    audio: ReturnType<QuietHoursApp["audio"]["getStateSummary"]>;
    reducedMotion: boolean;
    highContrastInk: boolean;
    dyslexiaFont: boolean;
  };
}

declare global {
  interface Window {
    __GAME_TEST_HOOKS__?: QuietHoursTestHooks;
  }
}

export function attachTestHooks(app: QuietHoursApp): void {
  window.__GAME_TEST_HOOKS__ = {
    app,
    manual: (on) => app.setManual(on),
    step: (seconds, draw = true) => app.stepSeconds(seconds, draw),
    setDrawProgress: (value) => app.renderer.setDrawProgressLock(value),
    jumpToScene: (id, emotion) => app.setSceneAndSnapEmotion(id, emotion),
    invokeAction: (actionId) => app.engine.invokeSceneAction(actionId),
    commitChoice: (choiceId) => app.engine.commitChoice(choiceId, { allowEarly: true }),
    recreateRenderer: () => app.recreateRenderer(),
    look: () => app.renderer.sampleFrame(),
    playFullBranch: (branch) => {
      app.engine.startNewJourney();
      for (const id of SCENE_ORDER) {
        const meta = MECHANICS[id];
        const stance = branch === "shared_harbour" || branch === "honest_morning" ? "honest" : "avoidant";
        if (branch === "quiet_fracture" && id === "borrowed_hours") {
          app.engine.invokeSceneAction("answer_guarded");
          app.engine.invokeSceneAction("answer_guarded");
          app.engine.invokeSceneAction("answer_guarded");
        } else {
          app.engine.session.scene.driveForStance(stance, () => {});
        }
        let choice = meta.effects[0]!.id;
        if (branch === "honest_morning") {
          // Honest & reunited without clearing every room/account (yields Honest Morning)
          choice =
            id === "booked_floor" ||
            id === "split_shift" ||
            id === "drifting_stop" ||
            id === "choir_of_machines" ||
            id === "misheard_street" ||
            id === "borrowed_hours" ||
            id === "local_gravity_garden"
              ? meta.effects[0]!.id
              : (meta.effects[1]?.id ?? meta.effects[0]!.id);
          if (id === "peeled_number" || id === "salt_and_silence" || id === "tide_ledger" || id === "unreliable_lighthouse") {
            choice = meta.effects[0]!.id;
          }
          if (id === "wrong_lyric_weather") choice = "clear_the_squall";
          if (id === "missing_stair") choice = "only_strangers_fall";
          if (id === "you_are_the_smell") choice = "fade_in_rain";
          if (id === "ink_ground") choice = "erase_around_it";
          if (id === "symmetry_thief") choice = "protect_the_mirror";
        } else if (branch === "borrowed_loop") {
          if (id === "borrowed_hours") {
            app.engine.invokeSceneAction("rewind_15m");
            app.engine.invokeSceneAction("rewind_15m");
            app.engine.invokeSceneAction("rewind_15m");
            choice = "rewind_until_safe";
          } else {
            choice = meta.effects[1]?.id ?? meta.effects[0]!.id;
          }
        } else if (branch === "quiet_fracture") {
          if (id === "split_shift") choice = "keep_split";
          else if (id === "borrowed_hours") choice = "leave_words_unfinished";
          else if (id === "booked_floor" || id === "drifting_stop" || id === "peeled_number" || id === "salt_and_silence" || id === "tide_ledger" || id === "unreliable_lighthouse") {
            choice = meta.effects[0]!.id;
          } else {
            choice = meta.effects[1]?.id ?? meta.effects[0]!.id;
          }
        }
        app.engine.commitChoice(choice);
      }
      app.stepSeconds(0.25, true);
    },
    getDiagnostics: () => {
      const s = app.engine.state;
      const snap = app.engine.snapshot();
      return {
        page: app.engine.page,
        modal: app.engine.modal,
        sceneId: s.currentSceneId,
        emotion: snap.liveEmotion,
        graphicsQuality: app.engine.settings.graphicsQuality,
        guidance: app.renderer.getGuidanceDebugState(),
        helpIntroActive: app.engine.helpIntroActive,
        helpIntroReason: app.engine.helpIntroReason,
        seenHelpChapters: [...app.engine.seenHelpChapters],
        truthsSpoken: s.truthsSpoken,
        debtsSettled: s.debtsSettled,
        halvesReunited: s.halvesReunited,
        hoursBorrowed: s.hoursBorrowed,
        roomsRemembered: [...s.roomsRemembered],
        noraRewinds: s.npcMemories.nora?.rewindsWitnessed ?? 0,
        activeEnding: s.activeEnding,
        unlockedEndings: [...s.unlockedEndings],
        gpu: app.renderer.getGpuStats(),
        audioRunning: app.audio.running,
        ambientIntensity: app.engine.settings.ambientIntensity,
        audio: app.audio.getStateSummary(),
        reducedMotion: app.engine.settings.reducedMotion,
        highContrastInk: app.engine.settings.highContrastInk,
        dyslexiaFont: app.engine.settings.dyslexiaFont,
      };
    },
  };
}
