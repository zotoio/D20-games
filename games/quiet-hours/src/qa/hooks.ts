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
  playFullBranch(branch?: string): void;
  completeCurrentStage(): void;
  captureAudio(seconds: number): Promise<string>;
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
    chapterComplete: boolean;
    objective: string;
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
    completeCurrentStage: () => {
      app.engine.session.scene.driveForStance("honest", () => {});
      app.stepSeconds(0.2, true);
    },
    captureAudio: (seconds) =>
      new Promise((resolve, reject) => {
        const stream = app.audio.getCaptureStream();
        if (!stream) {
          reject(new Error("audio capture stream unavailable"));
          return;
        }
        const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : "audio/webm";
        const rec = new MediaRecorder(stream, { mimeType: mime });
        const chunks: Blob[] = [];
        rec.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        rec.onerror = () => reject(new Error("MediaRecorder failed"));
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: mime });
          void blob.arrayBuffer().then((ab) => {
            const buf = new Uint8Array(ab);
            let binary = "";
            const step = 0x8000;
            for (let i = 0; i < buf.length; i += step) {
              binary += String.fromCharCode(...buf.subarray(i, i + step));
            }
            resolve(btoa(binary));
          }, () => reject(new Error("audio capture read failed")));
        };
        rec.start(250);
        window.setTimeout(() => rec.stop(), Math.max(1, seconds) * 1000);
      }),
    playFullBranch: () => {
      app.engine.startNewJourney();
      for (const id of SCENE_ORDER) {
        app.engine.session.scene.driveForStance("honest", () => {});
        app.engine.commitChoice(MECHANICS[id].effects[0]!.id, { allowEarly: true });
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
        chapterComplete: Boolean(snap.chapterComplete),
        objective: snap.statusLine,
      };
    },
  };
}
