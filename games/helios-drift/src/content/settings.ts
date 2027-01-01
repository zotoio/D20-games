interface Base {
  label: string;
  note?: string;
}
export interface RangeDef extends Base { kind: "range"; def: number; min: number; max: number; step: number; show: (v: number) => string }
export interface ToggleDef extends Base { kind: "toggle"; def: boolean }
export interface ChoiceDef<T extends string = string> extends Base { kind: "choice"; def: T; options: readonly (readonly [T, string])[] }
export type SettingDef = RangeDef | ToggleDef | ChoiceDef;

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** Every setting. The defaults, the validation and the settings page are all made from these rows. */
export const SETTINGS = {
  quality: { kind: "choice", label: "Detail", def: "auto", options: [["auto", "Auto"], ["mobile", "Mobile"], ["low", "Low"], ["medium", "Medium"], ["high", "High"], ["ultra", "Ultra"]], note: "Auto follows this device. A manual choice always wins." },
  fov: { kind: "range", label: "Field of view", def: 72, min: 55, max: 100, step: 1, show: (v) => `${v}°` },
  bloom: { kind: "range", label: "Glow", def: 1, min: 0, max: 1.6, step: 0.1, show: pct },
  shake: { kind: "range", label: "Camera shake", def: 1, min: 0, max: 1, step: 0.1, show: pct },
  flashes: { kind: "toggle", label: "Lightning flashes", def: true },
  sensitivity: { kind: "range", label: "Mouse speed", def: 1, min: 0.2, max: 3, step: 0.1, show: (v) => `x${v.toFixed(1)}` },
  invert: { kind: "toggle", label: "Invert pitch in flight", def: false },
  master: { kind: "range", label: "Volume", def: 0.8, min: 0, max: 1, step: 0.05, show: pct },
  music: { kind: "range", label: "Music", def: 0.6, min: 0, max: 1, step: 0.05, show: pct },
  intro: { kind: "toggle", label: "Intro film", def: true, note: "Plays before the menu." },
  hints: { kind: "toggle", label: "Guidance line", def: true, note: "One line at the top saying what to try next." },
  bloodWasm: { kind: "toggle", label: "Blood WASM acceleration (experimental)", def: false, note: "Pre-alpha. Off by default. Particle steps use Blood WebAssembly when it loads." },
} as const satisfies Record<string, SettingDef>;

export type SettingId = keyof typeof SETTINGS;
export const SETTING_IDS = Object.keys(SETTINGS) as SettingId[];

type ValueOf<D> = D extends { kind: "range" } ? number : D extends { kind: "toggle" } ? boolean : D extends { options: readonly (readonly [infer T, string])[] } ? T : never;
export type Settings = { [K in SettingId]: ValueOf<(typeof SETTINGS)[K]> };

export const DEFAULTS = Object.fromEntries(SETTING_IDS.map((k) => [k, SETTINGS[k].def])) as Settings;

export interface QualityDef {
  /** Largest device pixel ratio, terrain split distance, plants, shadow map size and multisampling. */
  ratio: number;
  split: number;
  scatter: number;
  shadow: number;
  samples: number;
  particles: number;
  lodBias: number;
  postLite: boolean;
}
export const QUALITY: Readonly<Record<"mobile" | "low" | "medium" | "high" | "ultra", QualityDef>> = {
  mobile: { ratio: 1.25, split: 1.05, scatter: 0.25, shadow: 0, samples: 0, particles: 200, lodBias: 0.4, postLite: true },
  low: { ratio: 1, split: 1.5, scatter: 0.4, shadow: 0, samples: 0, particles: 500, lodBias: 0.6, postLite: true },
  medium: { ratio: 1.5, split: 2, scatter: 0.8, shadow: 2048, samples: 2, particles: 1200, lodBias: 0.85, postLite: false },
  high: { ratio: 2, split: 2.6, scatter: 1.25, shadow: 3072, samples: 4, particles: 2000, lodBias: 1.0, postLite: false },
  ultra: { ratio: 2, split: 2.8, scatter: 1.35, shadow: 4096, samples: 4, particles: 2200, lodBias: 1.0, postLite: false },
};
