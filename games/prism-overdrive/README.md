# Prism Overdrive

A hover racer in which the music, the road and the lens all answer to how you drive. Drift to charge, let go to boost, and spend what you have saved on Prism Overdrive.

<video src="media/prism-overdrive-intro.mp4" poster="media/prism-overdrive-poster.png" controls playsinline width="100%"></video>

[![Watch the Prism Overdrive intro video](media/prism-overdrive-poster.png)](media/prism-overdrive-intro.mp4)

[Watch MP4](media/prism-overdrive-intro.mp4)

77 seconds, 1080p at 60 fps, with the game's own live adaptive Tone.js soundtrack and foley: the starting grid reveal and countdown on Chromatic Canyon (132 BPM), four-tier canyon drifts and warp rings, water-skimming over Liquid Mirage (124 BPM), the inverted corkscrew, glass shortcut shatter and full Prism Overdrive kaleidoscope climax on Astral Mobius (140 BPM), and the finish-line sprint into the title drop. *(Pre-upgrade footage; run `pnpm --filter prism-overdrive film` to re-record with the fractal rift, kaleidoscope split, combat and tour features.)*

![Through a warp ring on Chromatic Canyon](artifacts/media/canyon-warp.png)

It was made from this request, word for word:

> Generate a game using the updated plugin that is a psychedelic racing game that takes advantage of all effects and techniques.

The plugin is Open Game Studio, [zotoio/D20](https://github.com/zotoio/D20) v1.1.0.

> **Photosensitivity.** The game has bright moving colour. It starts on Balanced. Low Flash takes out pulsing light, camera shake and most of the lens, and is the starting choice for anyone whose system asks for reduced motion.

## Run it

Needs Node 22.18 or later and pnpm 10. Run from the root of the repo.

```bash
pnpm install
pnpm --filter prism-overdrive dev                                 # http://127.0.0.1:5204
pnpm --filter prism-overdrive build && pnpm --filter prism-overdrive start   # the build, on http://127.0.0.1:5205
```

| Script | What it does |
| --- | --- |
| `test` | Unit tests: road and clearance, wave function collapse, physics, drift and Overdrive, rivals, score and spectrum, comfort limits, storage, layers |
| `bots [seeds]` | Races three kinds of driver without a picture and checks that standing still loses and that drifting pays |
| `qa` | Plays the build in a real browser and writes `artifacts/evidence.json` and `artifacts/qa/`. Run `build` first |
| `listen` | Renders each circuit's music without a speaker and measures it: engine on the grid and in tune, no clipping, weight in the drop. Writes `artifacts/listen.json` |
| `film` | Films the 1080p60 intro video and renders its adaptive Tone.js soundtrack and poster into `media/`. Run `build` first (`QA_GPU=1` for hardware WebGL, `FILM_DRAFT=1` for a fast preview) |
| `stills` | Takes the still pictures on this page into `artifacts/media/`. Run `build` first |

`qa` and `film` use Playwright's Chromium (`pnpm --filter prism-overdrive exec playwright install chromium`), or the Chrome that `CHROME_PATH` points at.

## Controls

| Action | Keyboard | Gamepad | Hand, if you turn it on |
| --- | --- | --- | --- |
| Accelerate | W or Up | Right trigger | By itself |
| Brake, nose up in the air | S or Down | Left trigger | |
| Steer, roll in the air | A D or Left Right | Left stick or D-pad | Tilt one hand, or hold two like a wheel |
| Drift, let go to boost. Nose down in the air | Space | A or right bumper | Pinch |
| Prism Overdrive (tears open Fractal Rift) | Shift | X | Make a fist |
| Fire kinetic gun (defend against darts & angry rivals) | F | Left bumper | |
| Psychic push (hurl rival off-track / into cliffs) | Q | D-pad down | |
| Portal missile (cast rival into themed portal) | E | D-pad up | |
| Change camera: chase, hood, cinematic | C | Y | |
| Back to the road | R | B | |
| Mute | M | | |
| Effects Lab | L | Select | |
| Pause | Esc or P | Start | |

**Drifts** charge through Cyan, Magenta, Solar Gold and Prismatic. The longer you hold one, the bigger the boost and the more it adds to the gauge. **The gauge** also fills from slipstreaming, crystals, boost barriers, warp rings, boost pads and clean landings, with extra for a full roll, and from a good loop. From about a third full, it can be spent.

**Your loop.** Each time you accelerate, brake, drift, boost, shoot or break something, it lands in a two-bar loop that the music plays back and works round. The meter at the bottom left shows it. Playing close to the beat with a mix of moves fills the gauge, and mashing does not. A good loop and a full gauge wind the track up, and Overdrive lets the bass drop.

**Fractal rifts & kaleidoscope split.** Sustained Overdrive tears open a continuous fractal zoom ahead of the craft, procedurally generating fresh twisting track geometry, hexagonal gates, boost pads, crystals, pillars and dimension veils on the fly. Threading gates and pads extends Overdrive deeper across dimensions (`Fern`, `Helix Deep`, `Ember Mandala`, `Tidal Mind`, `Coral Infinity`, `Amber Lattice`). Deep in a rift or on a drop, your craft splits into a capped kaleidoscopic wing formation that leans with steering, opens on throttle, closes on brake, fires alongside you and sweeps extra crystals while your main craft stays centered and readable.

**Psychic offence, portals & kinetic defence.** Spend Mind energy with **Q** to hurl a rival off the track or into a cliff, or **E** to fire a Portal Missile that opens a Wormhole, Black Hole or Other Dimension ahead of them. Steer into the open portal to follow them through a large mechanical shift (`Inside the tube`, `Free flight`, `Gravity well`, or `Mirror`). Wronged rivals can return enraged and stronger, telegraphing their strike with a readable warning before launching darts; psychic powers cannot stop them, so hold **F** to shoot down incoming darts or calm the attacker with kinetic fire or a boosted ram.

**Tour & Shop.** Start a **Tour** from the title screen to race multi-stage phases (`Opening`, `Hunt`, `Crown`). Winning a stage continues seamlessly into the next stage with no loading screen and continuous music. Points and bonus stars persist across reloads and unlock Ship upgrades (Engine, Magnets, Overdrive coil, Pulse cannon, Plating) and Psychic abilities (Mind push, Portal missile, Focus, Anchor) in the between-phase Shop.

**Hand steering** is off until you press its button, and is asked for on every visit. The pictures go to a model inside the page. The page's own security policy stops it from talking to any other machine. Without a camera it says so, and the keys still work.

## Circuits

Any number or word in the Seed box makes another road, land and set of buildings in the same style. The same seed always gives the same circuit. Every one has jumps, boost pads, warp rings, crystals to drive through, and a shortcut inside a bend, behind a pane of glass that has to be broken at speed.

| Circuit | Seed | BPM | What it is |
| --- | --- | --- | --- |
| **Chromatic Canyon** | 1968 | 132 | Banked ribbons between banded mesas, under crystal arches |
| **Liquid Mirage** | 1973 | 124 | Causeways over a mercury sea, with lotus crystals riding the waves |
| **Astral Mobius** | 2001 | 140 | A knot in space that passes over itself and rolls all the way round twice a lap |

![A warp ring over Liquid Mirage](artifacts/media/mirage-ring.png)

![A bend on Astral Mobius](artifacts/media/astral-loop.png)

## Craft

| Craft | Top speed | Character |
| --- | --- | --- |
| **Halcyon** | 302 km/h | Even-handed. Three hulls, three thrusters |
| **Morpho** | 288 km/h | All wing. Turns hardest in a drift and charges a third faster |
| **Monolith** | 310 km/h | Heavy, with the most grip and the longest Overdrive. Slow to pull away and slow to charge |
| **Quicksilver** | 328 km/h | A needle through a ring. Fastest on the straight, least willing to turn |

Boosts, slipstreams and Overdrive go on top of those speeds. Each craft shows its speed, drift and gauge on a hologram over its tail, so the numbers are where you are looking.

Six rivals race you: Vesper, Ochre, Lumen, Mantis, Coral and Tarn. They differ in skill, nerve, favourite side of the road and taste for drifting, and they drive by the same rules as you.

## Comfort and the Effects Lab

| Preset | Starts at | Holds back |
| --- | --- | --- |
| Full Kaleidoscope | Everything on | Nothing |
| Balanced | Strong colour, steady centre | 60% of beat and burst light, about half the shake |
| Low Flash | Slow colour | No beat or burst light, no shake, and a low ceiling on bloom, lens, hue speed and speed lines |

The Effects Lab has 16 sliders that act at once on the picture behind them: bloom, chromatic aberration, kaleidoscope, hue shift speed, warp vignette, exposure, audio reactivity, water waves, foliage, aurora, reflections, particles, drift trails, speed lines, field of view and speed zoom. A preset also limits how far each slider goes.

In every preset the middle of the view is left as it was. The QA run compares the picture with the lens at zero and at full, and finds no change there.

## Skills and techniques from D20 v1.1.0

Every skill in the plugin reference that this game was built from, and what came of it. The plugin has others, such as characters and packaging, that were not in the reference and have no part in this game.

| Skill | Used for | Where |
| --- | --- | --- |
| `game-director` | The brief, stack choice, order of work, security rules and evidence. The stops where a person should look were not held, see [progress](artifacts/game-progress.md) | `design/`, `artifacts/` |
| `greybox-and-feel` | Rules that know nothing of the picture, a fixed 1/60 s step, one file of tuning numbers, seeded worlds, bots, a switch for shake, reduced motion | `src/game`, `src/content/tuning.ts`, `scripts/bots.mjs` |
| `engine-3d-threejs` | Three.js with physical materials, instancing in groups that can be skipped, one owner for everything on the graphics card, trees from EZ-Tree, a stepped clock for captures | `src/render`, `src/view`, `src/qa` |
| `worlds-and-atmosphere` | One sun, sky and colour plan for each zone, live PMREM reflections, bloom and lens chain, water, grass, terrain | `src/render`, `src/content/palette.ts` |
| `vfx-and-particles` | Pooled three.quarks bursts, ribbons, shockwaves, stardust, speed lines, bloom input guarded against NaN | `src/render/fx`, `src/view/showing.ts` |
| `physics-and-destruction` | Rapier bodies with simple colliders, jump impulses, capped shards that inherit the speed of what broke them | `src/game/chart.ts`, `src/game/systems/breaking.ts` |
| `procedural-levels` | A wave function collapse solver, pacing rules laid over it, many seeds tested | `src/world` |
| `game-ai-yuka` | Rivals with path following, separation and obstacle avoidance | `src/game/systems/pilots.ts` |
| `audio-and-music` | A Tone.js band that plays to the race, and every other sound made on the spot | `src/audio` |
| `gesture-controls` | Hand steering with its privacy rules, dead zone, two-limit pinch, lost-hand pause and outline | `src/app/hand.ts`, `src/app/gesture.ts` |

### Effects

| Technique | How it is done |
| --- | --- |
| Bloom | Mipmap bloom over a brightness threshold. Its input is stripped of NaN and held at 9, so no pixel can white out the frame |
| Prism and kaleidoscope | One pass: cut-glass refraction, six mirrors, thin-film seams, hue turning and a ripple on the beat. All of it fades to nothing towards the centre of the road |
| Chromatic aberration, vignette | Five taps along the radius, wider with speed and boost |
| Tone mapping, smoothing | ACES Filmic, then SMAA. FXAA takes over when the graphics card struggles |
| Reflections | The sky is baked to a PMREM map about once a second, so chrome turns with the zones |
| Colour | Palettes written as Munsell notations, four zones a circuit, blended round the hue wheel. Each lap turns the whole wheel |
| Sky | Rayleigh and Mie scattering, halo and rainbow, flowing veils, stars |
| Terrain | Fractal heights cut through for the road, rock banded by height and read from three sides, contour lines that carry the beat outwards |
| Water | Gerstner waves, Fresnel, a thin film, foam and shimmer at the shore |
| Plants | EZ-Tree trees with light in their leaves, and grass that bends with wind, bass and passing craft |
| Architecture | Arches, equalizer towers, monoliths, crystals and floating slabs from wave function collapse, kept out of a tube along the road |
| Landmarks | Fractured moons that open on the bass, aurora curtains and tunnels, lotus crystals, floating islands |
| Craft | Physical materials with iridescence and clearcoat, hot thruster cores, a hologram gauge |
| Trails and bursts | Two ribbons a craft in the colour of the drift, plumes, embers, shockwaves and refracting shards |
| Music | An acid line whose filter opens with speed and drift, an arpeggio, pads, drums, and a broken beat for Overdrive. Chords, scale and rhythm belong to the circuit, and the acid line changes with the seed and each lap |
| Engine | A bass part in the track: sub, detuned saw and pulse, and a top layer, playing notes of the chord on the sixteenths. The throttle sets how many, how loud and how bright |
| Live looper | Driving is caught on a grid of sixteenths and scored. The bass, hats and arpeggio leave room for it and answer it, then a riser and a snare roll lead to the drop |
| Hearing | An FFT folded into 16 levelled bands drives rails, towers, contours, grass, moons and aurora. With no sound available, the score and the clock stand in |

### The 32 libraries in the catalog

"All techniques" was read as every one with a place in a racing game that runs in a browser tab.

| Library | Here | Why |
| --- | --- | --- |
| `three` | Yes, 0.187 | 0.188 is newer than `postprocessing` accepts |
| `postprocessing` | Yes | The whole lens |
| `ez-tree` | Yes | Trees |
| `rapier` | Yes | Collisions, jumps, shards |
| `three-quarks` | Yes | Bursts and embers |
| `yuka` | Yes | Rivals |
| `tone` | Yes | Music, engine and effects, through `@demos/audio` |
| `mediapipe` | Yes | Hand steering |
| `wave-function-collapse` | Technique | The original is a .NET command-line tool. This is a small 3D solver of our own that runs as the world loads |
| `three-geospatial` | Technique | It models Earth's sky. This one had to follow a palette, be cheap enough to reflect, and work with no ground |
| `ultra-water` | Technique | Its own final image step clashes with `postprocessing` |
| `weedsjs` | Technique | Not published on npm. Our blades also had to hear the music |
| `procedural-terrains` | Technique | Accepts only three 0.185, and ignores the scene's lights |
| `claude-code-game-studios`, `threejs-game-skills` | Through the plugin | Already part of its skills and scorecard |
| `jolt` | No | Rapier does the same job |
| `mesh2motion`, `three-vrm`, `kimodo`, `unirig` | No | For characters. Nobody is on foot |
| `img2threejs`, `mcp-for-blender` | No | Every model is made in code, and there was no picture to follow |
| `pixelfx`, `pixelorama`, `tiled`, `phaser` | No | For 2D and pixel art |
| `godogen` | No | For Godot and Bevy |
| `ace-step` | No | A recorded track cannot answer to the race |
| `colyseus` | No | One player |
| `tauri`, `capacitor`, `butler` | No | For shipping outside the browser, which was not asked for |

## Privacy

Nothing is sent anywhere: no accounts, analytics or outside requests. Settings and best laps, with their ghosts, stay in the browser's `localStorage`, and are checked when read.

## Third-party work

Three.js, EZ-Tree, postprocessing, three.quarks, Yuka, Tone.js, Zod, Rapier, MediaPipe with its hand model, Unbounded and Barlow Condensed (SIL OFL). All models, textures, music and sounds are made in code, apart from the bark and leaf textures that come with EZ-Tree.

Licences: MIT, except postprocessing (Zlib), Rapier and MediaPipe (Apache 2.0) and the fonts.

[ARCHITECTURE.md](ARCHITECTURE.md) says where things go and how to add to them.
