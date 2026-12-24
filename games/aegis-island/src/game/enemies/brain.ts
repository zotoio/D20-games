import type { Enemy } from "./enemy.ts";

/** Multiplayer sends a state as its index in this list, so new ones go at the end. */
export const AI_STATES = ["patrol", "suspicious", "search", "chase", "combat", "windup", "strike", "recover", "stunned"] as const;
export type AiState = (typeof AI_STATES)[number];

/** The whole behaviour, one small function per state. */
export const BRAIN: Record<AiState, (e: Enemy, dt: number) => void> = {
  patrol(e, dt) {
    if (e.target) e.enter(e.visible ? "combat" : "chase");
    else if (e.awareness > 0.35) e.enter("suspicious");
    else e.patrol(dt);
  },
  suspicious(e, dt) {
    if (e.target) {
      e.enter(e.visible ? "combat" : "chase");
      return;
    }
    if (e.memory) {
      e.face(e.memory.x, e.memory.z, dt);
      if (e.stateTime > 1.1 && e.dist(e.memory) > 5) e.drive(e.memory.x, e.memory.z, e.def.speed * 1.3, dt);
      else e.brake(dt);
      if (e.dist(e.memory) < 6 && e.stateTime > 2) e.enter("search");
    }
    if (e.awareness < 0.2 || e.stateTime > 14) e.enter(e.memory ? "search" : "patrol");
  },
  search(e, dt) {
    if (e.target && e.visible) {
      e.enter("combat");
      return;
    }
    e.search(dt);
    if (e.stateTime > (e.hunter ? 30 : 11)) {
      e.target = null;
      e.awareness = 0;
      e.memory = null;
      e.enter("patrol");
    }
  },
  chase(e, dt) {
    if (e.visible && e.target && e.dist(e.target) < e.def.band[1] * 1.35) {
      e.enter("combat");
      return;
    }
    if (e.hunter && e.target && e.sinceSeen > 2) e.memory = { x: e.target.x, y: e.target.y, z: e.target.z };
    if (!e.memory) {
      e.enter("search");
      return;
    }
    e.drive(e.memory.x, e.memory.z, e.def.run, dt);
    if (e.dist(e.memory) < 3.5 && !e.visible) e.enter("search");
    if (e.stateTime > 22 && !e.hunter) e.enter("search");
  },
  combat(e, dt) {
    if (!e.target) {
      e.enter("search");
      return;
    }
    if (e.sinceSeen > 1.6 || e.dist(e.target) > e.def.band[1] * 1.8) {
      e.enter("chase");
      return;
    }
    if (e.attack.rushes(e.dist(e.target))) e.drive(e.target.x, e.target.z, e.def.run, dt);
    else e.fight(dt);
    if (e.ready()) {
      e.enter("windup");
      e.windup(0);
    }
  },
  windup(e, dt) {
    if (!e.target) e.enter("search");
    else e.windup(dt);
  },
  strike(e, dt) {
    e.attack.strike(dt);
  },
  recover(e, dt) {
    if (e.target) e.fight(dt);
    else e.brake(dt);
    if (e.stateTime > e.recoverTime) e.enter(e.target ? "combat" : "search");
  },
  stunned(e, dt) {
    e.tickStun(dt);
    if (e.stunned <= 0) e.enter(e.target ? "combat" : "search");
  },
};
