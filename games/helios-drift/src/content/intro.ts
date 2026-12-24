/**
 * The cue sheet of the opening film. The music, the camera script, the edit and the title page all read it, so a cut
 * and the beat it falls on cannot drift apart. Everything is counted in frames at 60 a second.
 */
export const FPS = 60;
/** 128.6 beats a minute, a whole number of frames in the film at 30 a second as well. */
export const BEAT = 28;
export const BAR = BEAT * 4;
/** From the ramp to the seat every beat is shorter than the last, up to 180 a minute. */
export const SURGE = [27, 27, 26, 26, 25, 25, 24, 24, 23, 23, 22, 22, 21, 21, 20, 20] as const;

export type Section = "space" | "interior" | "landing" | "ramp" | "day" | "dread" | "sprint" | "surge";

interface Shot {
  id: string;
  /** Length in beats. */
  beats: number;
  /** What it shows, for whoever films it. */
  shows: string;
}

/** The story in order. */
export const STORY: readonly { section: Section; shots: readonly Shot[] }[] = [
  { section: "space", shots: [
    { id: "limb", beats: 8, shows: "The lit edge of a ringed giant. The ship comes over the camera and away towards it." },
    { id: "flyby", beats: 4, shows: "The ship passes within metres, drives burning, and the camera whips round after it." },
    { id: "bank", beats: 4, shows: "Behind and above as it rolls into a turn over the rings." },
    { id: "sweep", beats: 4, shows: "A half circle about the hull from drives to nose, the planet turning behind." },
    { id: "nose", beats: 4, shows: "In on the canopy until the pilot can be seen at the helm." },
  ] },
  { section: "interior", shots: [
    { id: "cabin", beats: 4, shows: "Following the pilot forward through the cabin, the window bright ahead." },
    { id: "door", beats: 4, shows: "Through the cockpit door behind them. A world drifts across the glass." },
    { id: "window", beats: 4, shows: "The pilot in profile at the side window, the planet sliding past outside." },
    { id: "helm", beats: 4, shows: "Over the shoulder in the seat, pushing in as the world ahead grows." },
  ] },
  { section: "landing", shots: [
    { id: "entry", beats: 4, shows: "Down from the edge of the air, the horizon still curved." },
    { id: "low", beats: 4, shows: "Chasing it fast and low between the spires." },
    { id: "over", beats: 4, shows: "From the ground, looking up as it comes over and brakes." },
    { id: "flare", beats: 4, shows: "From the cockpit, the landing place rising to meet it." },
    { id: "gear", beats: 4, shows: "Close under the hull. The legs come down and the dust goes out." },
    { id: "settle", beats: 4, shows: "Wide and low. The feet touch on the third beat and the hull sinks on its legs." },
  ] },
  { section: "ramp", shots: [
    { id: "ramp", beats: 4, shows: "The ramp falls open towards the camera, light behind it." },
    { id: "boots", beats: 4, shows: "The pilot comes down it and on to the ground." },
  ] },
  { section: "day", shots: [
    { id: "dawn", beats: 4, shows: "Walking away from the ship, long shadows, the sun just up." },
    { id: "morning", beats: 4, shows: "Alongside, the light lifting." },
    { id: "noon", beats: 8, shows: "Very wide. A small figure crosses while the sun goes over and every shadow swings." },
    { id: "evening", beats: 4, shows: "Low in front, the sun going down behind the pilot." },
    { id: "dusk", beats: 4, shows: "From behind, against the last of the light. The first stars." },
  ] },
  { section: "dread", shots: [
    { id: "still", beats: 4, shows: "Night. The pilot has stopped. The camera creeps in." },
    { id: "watchers", beats: 4, shows: "Shapes in the dark, and one red lamp after another." },
    { id: "turn", beats: 4, shows: "Close on the visor as the head turns." },
    { id: "wake", beats: 4, shows: "The nearest one stands up. Nothing moves on the last beat." },
  ] },
  { section: "sprint", shots: [
    { id: "bolt", beats: 4, shows: "The pilot turns and runs straight at the camera, lamps rising behind." },
    { id: "beside", beats: 2, shows: "Fast alongside at knee height." },
    { id: "hunter", beats: 2, shows: "From behind the nearest of them, the pilot ahead." },
    { id: "above", beats: 4, shows: "Straight down from high up, the pack closing." },
    { id: "lights", beats: 4, shows: "Over the shoulder. The lights of the ship ahead." },
    { id: "drive", beats: 4, shows: "Round the hull, under the engine." },
    { id: "tail", beats: 4, shows: "Swinging round the tail to face the open ramp." },
  ] },
  { section: "surge", shots: [
    { id: "climb", beats: 4, shows: "Up the ramp, from inside, towards the camera and past it." },
    { id: "bay", beats: 2, shows: "Through the locker bay, close behind." },
    { id: "through", beats: 2, shows: "Through the cabin, backing away in front." },
    { id: "scramble", beats: 4, shows: "Into the cockpit and round the seat." },
    { id: "seat", beats: 4, shows: "The pilot's own eyes, in the seat. The panel lights. Black by the last beat." },
  ] },
];

/** Frames from the start to a beat, counting through the surge. */
export function beatAt(beat: number): number {
  const steady = STORY.reduce((n, s) => n + (s.section === "surge" ? 0 : s.shots.reduce((m, x) => m + x.beats, 0)), 0);
  if (beat <= steady) return beat * BEAT;
  return steady * BEAT + SURGE.slice(0, beat - steady).reduce((a, b) => a + b, 0);
}

export interface Cut {
  id: string;
  section: Section;
  shows: string;
  beat: number;
  /** First frame, and how many. */
  at: number;
  frames: number;
}

export const CUTS: readonly Cut[] = (() => {
  let beat = 0;
  return STORY.flatMap(({ section, shots }) =>
    shots.map(({ id, beats, shows }) => {
      const at = beatAt(beat);
      const cut = { id, section, shows, beat, at, frames: beatAt(beat + beats) - at };
      beat += beats;
      return cut;
    }),
  );
})();

/** Where each part of the music begins. */
export const sectionAt = (s: Section): number => CUTS.find((c) => c.section === s)!.at;

const last = CUTS.at(-1)!;
const black = last.at + last.frames;
/** What happens after the last shot, while the picture is black and the music goes on. */
export const CUES = {
  /** The last shot goes dark from here to `black`. */
  fade: black - SURGE.at(-1)! * 2,
  black,
  title: black + BAR / 2,
  /** The title has gone and the eyes begin to open on the menu. */
  eyes: black + BAR / 2 + BAR * 2,
  end: black + BAR / 2 + BAR * 6,
} as const;

export const seconds = (frames: number): number => frames / FPS;

/** Waking, in seconds from `CUES.eyes`. 1 is wide open, and 1 is as blurred as eyes get. */
export const WAKING = {
  open: [[0, 0], [0.45, 0], [0.95, 0.12], [1.25, 0.03], [1.95, 0.34], [2.3, 0.15], [3.3, 0.82], [4.1, 1]],
  blur: [[0, 1], [1.95, 1], [2.9, 0.62], [3.4, 0.7], [4.9, 0]],
  menu: [[0, 0], [3.5, 0], [4.7, 1]],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;
/** After a skip the same thing happens this many times faster, from where the lids first move. */
export const HURRY = 2.8;

const at = (curve: readonly (readonly [number, number])[], t: number): number => {
  const i = curve.findIndex(([x]) => x > t);
  if (i === 0) return curve[0]![1];
  if (i < 0) return curve.at(-1)![1];
  const [a, from] = curve[i - 1]!;
  const [b, to] = curve[i]!;
  const x = (t - a) / (b - a);
  const s = x * x * (3 - 2 * x);
  return from * (1 - s) + to * s;
};
/** How the eyes and the menu stand, this many seconds after they begin to open. */
export const waking = (t: number): { open: number; blur: number; menu: number; done: boolean } => ({ open: at(WAKING.open, t), blur: at(WAKING.blur, t), menu: at(WAKING.menu, t), done: t >= WAKING.blur.at(-1)![0] });
