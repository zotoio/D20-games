# @demos/audio

Makes a game's soundtrack out of what the player does. The track keeps its own key, chords, tempo and rhythm, all from one seed. The engine is a part in it, actions are notes in it, and a good run of actions becomes a loop that winds up to a drop.

| Import | Holds |
| --- | --- |
| `@demos/audio` | The rules. No sound and no DOM, so game rules, bots and tests can use it |
| `@demos/audio/tone` | Tone.js instruments that play what the rules say. Load it lazily: browsers allow sound only after a press |
| `@demos/audio/web` | Shared Web Audio helpers: playback-latency contexts and a 120 ms lookahead scheduler |

## The parts

| Part | What it does |
| --- | --- |
| `musicSeed(seed, options)` | A `MusicSeed`: tempo, root, mode, chords, arpeggio, motif and synth character. The same seed is always the same track. `authored` fixes any part by hand |
| `EnginePart` | The engine as a line in the arrangement. Ask for each sixteenth and get a note or a rest |
| `MusicalActionBus` | Tunes racing and combat actions to the chord, and leans them into the grid by at most `late` ms, 45 at the very most |
| `ActionPhraseLooper` | Catches presses on a one- or two-bar grid of sixteenths, replays them, and says which steps are taken and which are open |
| `scoreLoop` | How good a loop is: tight, varied, on and off the beat, not crowded. Mashing makes everything else worth less |
| `BuildAndDrop` | `rest` → `build` → `peak` → `drop` |
| `ActionAdaptiveState` | Energy that fades, turned into answers, ducking, filter, syncopation and tension |
| `LiveSession` | One player on one track: all of the above in step. This is what most games want |
| `HarmonicEngine`, `LoopVoice`, `DropRig` | The instruments, in `/tone` |

## The engine is a part, not a noise

- **Notes only.** `EnginePart.at(step, state, room)` is called by the track's sequencer. Nothing sounds between its notes, and nothing glides.
- **In the chord.** Saw, pulse, sub and top layer all play notes of the bar's chord. No note rings on into the next bar, where the chord may change.
- **On the grid.** The revs change the pitch only on a beat. `press("accel")` and `press("brake")` are answered on the next sixteenth.
- **From the track.** The rhythm grows out of the seed's motif and the line follows its arpeggio. `HarmonicEngine` takes the envelope and distortion of the track's own bass, and plays into its bus and effects.
- **Room.** Tell it the bass note on the same step and whether the low end is free. The sub then doubles the bass on its root or fills its rests, and is silent in a drop.

The throttle decides how many notes there are, how loud and how bright.

## Use it in a game

```ts
import { COMBAT_ACTIONS, EnginePart, LiveSession, MusicalActionBus, musicSeed } from "@demos/audio";

const tune = musicSeed(world.seed, { key: "my-game" });
const session = new LiveSession(tune);
const engine = new EnginePart(tune);
const bus = new MusicalActionBus(tune, COMBAT_ACTIONS);

// In the fixed step. `beats` may be the game's own count, so a muted game plays the same.
for (const kind of session.update(dt, beats, { throttle, brake, drifting, engine: rpm, chain, gauge }))
  if (kind === "accel" || kind === "brake") engine.press(kind);

// When something happens.
session.act(COMBAT_ACTIONS.shot, 0.8);
const { delay, notes } = bus.plan("shot", beats); // seconds and MIDI numbers for your own sound

// When the boost is fired.
session.unleash();

// In the sequencer, once for each sixteenth.
const groove = session.at(step); // the loop, an answer, the snare roll, the ultra-bass, and room for bass and hats
const note = engine.at(step, state, { bass: bassNote, sub: groove.drop === 0, loud: groove.bass });
if (note) harmonicEngine.play(note, time, sixteenthSeconds);
```

`games/prism-overdrive` does all of this: `src/game/systems/looping.ts` for the rules, `src/audio/score.ts` for the arrangement and `src/audio/music.ts` for the instruments.

### Isle of Aegis and Helios Drift

Neither uses this package yet. Both would start with a `musicSeed` from the world's seed and a `LiveSession`.

| Game | Engine | Actions |
| --- | --- | --- |
| Isle of Aegis | `rpm` from the pace of the player or vehicle, `load` on a climb. `still: true` on foot, if nothing should play | `COMBAT_ACTIONS` |
| Helios Drift | Thrust as `throttle`, speed as `rpm`, the jump drive as `charge` | `COMBAT_ACTIONS`, and `warp`, `boost` and `smash` from `RACING_ACTIONS` |

Write a table of your own `ActionDef` rows when these do not fit. `notes` are steps of the scale above the chord's root, so 0, 2, 4, 7 and 9 always fit the chord.
