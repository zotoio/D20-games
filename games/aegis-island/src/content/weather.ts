import { idsOf, table, type Table } from "@demos/core";

/** Every value runs 0..1 except wind, which multiplies the normal breeze. */
export interface Weather {
  cloud: number;
  rain: number;
  fog: number;
  ash: number;
  bolt: number;
  wind: number;
}
export const WEATHER_FIELDS = ["cloud", "rain", "fog", "ash", "bolt", "wind"] as const satisfies readonly (keyof Weather)[];

export interface WeatherDef {
  name: string;
  sky: Weather;
  /** Chance of this kind in one spell. `foul` is scaled by the roughness setting. */
  chance: { fair: number; foul: number };
}

const ROWS = {
  clear: { name: "Clear", sky: { cloud: 0.12, rain: 0, fog: 0, ash: 0, bolt: 0, wind: 0.7 }, chance: { fair: 30, foul: 0 } },
  cloudy: { name: "Cloudy", sky: { cloud: 0.45, rain: 0, fog: 0.02, ash: 0, bolt: 0, wind: 1 }, chance: { fair: 30, foul: 0 } },
  overcast: { name: "Overcast", sky: { cloud: 0.9, rain: 0, fog: 0.1, ash: 0, bolt: 0, wind: 1.2 }, chance: { fair: 8, foul: 6 } },
  rain: { name: "Rain", sky: { cloud: 0.96, rain: 0.6, fog: 0.16, ash: 0, bolt: 0, wind: 1.5 }, chance: { fair: 0, foul: 17 } },
  storm: { name: "Storm", sky: { cloud: 1, rain: 1, fog: 0.22, ash: 0, bolt: 1, wind: 2.8 }, chance: { fair: 0, foul: 9 } },
  fog: { name: "Fog", sky: { cloud: 0.7, rain: 0, fog: 1, ash: 0, bolt: 0, wind: 0.35 }, chance: { fair: 0, foul: 7 } },
  ash: { name: "Ashfall", sky: { cloud: 0.94, rain: 0, fog: 0.42, ash: 1, bolt: 0, wind: 0.8 }, chance: { fair: 0, foul: 4 } },
} satisfies Record<string, WeatherDef>;

export type WeatherKind = keyof typeof ROWS;
export const WEATHERS: Table<WeatherKind, WeatherDef> = table<WeatherKind, WeatherDef>(ROWS);
export const WEATHER_KINDS = idsOf(WEATHERS);

/** What to call a sky, which may be halfway between two kinds. The first match wins, so the most striking come first. */
export const LOOKS: readonly { kind: WeatherKind; when: (w: Weather) => boolean }[] = [
  { kind: "storm", when: (w) => w.bolt > 0.35 },
  { kind: "ash", when: (w) => w.ash > 0.3 && w.ash > w.rain },
  { kind: "rain", when: (w) => w.rain > 0.12 },
  { kind: "fog", when: (w) => w.fog > 0.45 },
  { kind: "overcast", when: (w) => w.cloud > 0.72 },
  { kind: "cloudy", when: (w) => w.cloud > 0.3 },
  { kind: "clear", when: () => true },
];

/** Every island opens with this, so nobody's first view is a wall of fog. */
export const FIRST_WEATHER: WeatherKind = "cloudy";

export const PHASES = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"] as const;
