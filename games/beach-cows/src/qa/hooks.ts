import type { App } from "../app/app.ts";
import { bots } from "../game/bots.ts";

/** Drives Beach Cows from browser QA scripts. Loaded only in development or with `?qa=1`. */
export function installHooks(app: App): void {
  Object.assign(window, {
    __GAME_TEST_HOOKS__: {
      app,
      manual: (on: boolean) => {
        app.running = !on;
      },
      step: (seconds: number, render = true) => {
        const dt = 1 / 30;
        const steps = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < steps; i++) {
          app.frame(dt, render && i === steps - 1);
        }
      },
      skipToBeach: () => {
        app.skipToBeach();
      },
      brush: () => {
        app.setScriptInput({ brush: true });
        app.frame(1 / 30, true);
      },
      toggleLineage: () => {
        app.toggleLineage();
      },
      setCinematicCamera: (
        cam: {
          x: number;
          y: number;
          z: number;
          lookX: number;
          lookY: number;
          lookZ: number;
          fov?: number;
          hideHands?: boolean;
        } | null,
      ) => {
        app.stage.setCinematicCamera(cam);
      },
      setHudVisible: (visible: boolean) => {
        const ui = document.querySelector<HTMLElement>("#ui");
        if (ui) ui.style.opacity = visible ? "1" : "0";
      },
      lookAt: (x: number, z: number, pitch = -0.1) => {
        const dx = x - app.sim.player.x;
        const dz = z - app.sim.player.z;
        app.sim.player.yaw = Math.atan2(-dx, -dz);
        app.sim.player.pitch = pitch;
        app.stage.sync({
          elapsed: app.sim.elapsed,
          chapter: app.sim.chapter,
          gateOpen: app.sim.gateOpen,
          tideZ: app.sim.tideZ,
          tideRising: app.sim.tideRising,
          player: app.sim.player,
          cows: app.sim.cows,
          foods: app.sim.foods,
          seagulls: app.sim.seagulls,
          rivals: app.sim.rivals,
        });
        app.stage.render();
      },
      playBot: (botName: "idle" | "careful" | "greedy", seconds: number, render = true) => {
        const dt = 1 / 60;
        const steps = Math.max(1, Math.round(seconds / dt));
        for (let i = 0; i < steps; i++) {
          if (app.sim.over) break;
          app.setScriptInput(bots[botName](app.sim));
          app.frame(dt, false);
        }
        if (render) {
          app.stage.sync({
            elapsed: app.sim.elapsed,
            chapter: app.sim.chapter,
            gateOpen: app.sim.gateOpen,
            tideZ: app.sim.tideZ,
            tideRising: app.sim.tideRising,
            player: app.sim.player,
            cows: app.sim.cows,
            foods: app.sim.foods,
            seagulls: app.sim.seagulls,
            rivals: app.sim.rivals,
          });
          app.stage.render();
        }
      },
      getDiagnostics: () => {
        const { memory, render } = app.renderer.info;
        const { sim } = app;
        return {
          seed: sim.seed,
          chapter: sim.chapter,
          gateOpen: sim.gateOpen,
          elapsed: Number(sim.elapsed.toFixed(2)),
          timeLeft: Number(sim.timeLeft.toFixed(2)),
          score: sim.score,
          rivalScore: sim.rivalScore,
          herdValue: sim.herdValue,
          brushStrokes: sim.brushStrokes,
          calvesBorn: sim.calvesBorn,
          lineageCount: sim.lineage.length,
          lineageOpen: app.lineageOpen,
          maxCowGloss: Number(Math.max(...sim.cows.map((c) => c.gloss)).toFixed(2)),
          maxCowFriendship: Math.round(Math.max(...sim.cows.map((c) => c.friendship))),
          playerFeeds: sim.playerFeeds,
          rivalFeeds: sim.rivalFeeds,
          cowChases: sim.cowChases,
          gullSteals: sim.gullSteals,
          tideWashes: sim.tideWashes,
          hearts: sim.player.hearts,
          hits: sim.hits,
          cowsAlive: sim.cows.filter((c) => c.state !== "departed").length,
          foodsOnBeach: sim.foods.length,
          rivalsAiming: sim.rivals.filter((r) => r.state === "aim").length,
          over: sim.over,
          loseReason: sim.loseReason,
          playerX: Number(sim.player.x.toFixed(2)),
          playerZ: Number(sim.player.z.toFixed(2)),
          playerYaw: Number(sim.player.yaw.toFixed(2)),
          playerPitch: Number(sim.player.pitch.toFixed(2)),
          geometries: memory.geometries,
          textures: memory.textures,
          calls: render.calls,
          audioBpm: app.audio.score.tune.bpm,
          audioMuted: app.audio.isMuted,
          quality: app.stage.quality,
          qualityOverride: app.qualityOverride,
        };
      },
    },
  });
}
