import { GRUDGE } from "../content/betrayal.ts";

export type GrudgeStage = "calm" | "warn" | "threat" | "hostile";

export interface GrudgeState {
  hits: number;
  stage: GrudgeStage;
  lastHitAt: number;
  lastSplashAt: number;
  volleyUntil: number;
  volleyDamage: number;
}

export interface GrudgeHit {
  now: number;
  damage: number;
  splash: boolean;
}

export interface GrudgeResult {
  state: GrudgeState;
  counted: boolean;
  escalated: boolean;
  ignored: "splash" | "grace" | "volley" | null;
}

export const freshGrudge = (): GrudgeState => ({
  hits: 0,
  stage: "calm",
  lastHitAt: -1e9,
  lastSplashAt: -1e9,
  volleyUntil: -1e9,
  volleyDamage: 0,
});

export const decayGrudge = (state: GrudgeState, dt: number): GrudgeState => {
  if (state.stage === "hostile" || state.hits <= 0) return state;
  const hits = Math.max(0, state.hits - GRUDGE.decayPerSec * dt);
  const stage: GrudgeStage = hits + 0.05 >= GRUDGE.threatHits ? "threat" : hits + 0.05 >= GRUDGE.warnHits ? "warn" : "calm";
  return { ...state, hits, stage };
};

const stageFor = (hits: number, heavy: boolean): GrudgeStage => {
  if (heavy || hits + 0.05 >= GRUDGE.hostileHits) return "hostile";
  if (hits + 0.05 >= GRUDGE.threatHits) return "threat";
  if (hits + 0.05 >= GRUDGE.warnHits) return "warn";
  return "calm";
};

/** Apply one friendly-fire damage event. Pure so tests can lock the thresholds. */
export const applyFriendlyHit = (state: GrudgeState, hit: GrudgeHit): GrudgeResult => {
  if (state.stage === "hostile") return { state, counted: false, escalated: false, ignored: null };
  if (hit.splash && hit.damage <= GRUDGE.splashIgnoreBelow) {
    return { state, counted: false, escalated: false, ignored: "splash" };
  }
  if (hit.splash && hit.now - state.lastSplashAt < GRUDGE.splashGrace) {
    return { state, counted: false, escalated: false, ignored: "grace" };
  }

  const inVolley = hit.now <= state.volleyUntil;
  const volleyDamage = (inVolley ? state.volleyDamage : 0) + hit.damage;
  // One trigger pull is one hit. Extra pellets or automatic rounds inside the window do not stack into a heavy betrayal.
  const heavy = hit.damage >= GRUDGE.heavyDamage;
  if (inVolley && !heavy) {
    return {
      state: { ...state, volleyDamage, lastHitAt: hit.now, lastSplashAt: hit.splash ? hit.now : state.lastSplashAt },
      counted: false,
      escalated: false,
      ignored: "volley",
    };
  }

  const hits = inVolley ? state.hits : state.hits + 1;
  const stage = stageFor(hits, heavy);
  const next: GrudgeState = {
    hits: heavy ? Math.max(hits, GRUDGE.hostileHits) : hits,
    stage,
    lastHitAt: hit.now,
    lastSplashAt: hit.splash ? hit.now : state.lastSplashAt,
    volleyUntil: hit.now + GRUDGE.volleyWindow,
    volleyDamage,
  };
  return { state: next, counted: !inVolley || heavy, escalated: stage !== state.stage, ignored: null };
};
