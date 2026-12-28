# Helios Drift: game brief

## Player promise

Live aboard your own ship: fly it by hand, walk its decks while it falls between worlds for days at a time, and step off its ramp onto eight planets that each try to kill you differently.

## Core loop contract

The player **scans, lands, extracts and trades** to **buy a better ship and reach further out**, while **distance** (fuel, life support, days in transit) and **what lives in the lanes** create risk. Success gives **credits, refined goods, upgrades and new hulls**. Failure costs **the cargo aboard and an insurance fee**: the ship is towed to the last station you docked at, and everything else stays.

1. **Look before you spend.** Scan a world from orbit. The scan paints deposits, hazards, flats and wrecks on the planet itself.
2. **Land and get out.** Fly down through the air, set her down on a flat, unstrap, cycle the airlock and walk down the ramp.
3. **Take it.** Cut ore by hand, with the rover or with the ship's own lasers. Rich veins are guarded. Forage edible plants on the surface with the cutter beam, or hunt wildlife with the cutter pulse or ship guns for organic resources and provisions — and to defend yourself.
4. **Haul or refine.** Sell raw at once, or refine for a margin at a foundry or aboard the Horizon.
5. **Cross the dark.** Choose a burn: slow and cheap, or fast and ruinous. Stay awake and keep the ship running, or sleep through it. Something may wake you.

## Encounter plan

First person throughout, 72 degree field of view, with a chase camera for flying and an over-the-shoulder one on foot.

- **First 30 seconds:** you are strapped into a Dart, 3 km off Harrow Freeport, with the moon Vitrea filling the canopy. One line of guidance says to scan it.
- **First ten minutes:** scan, land, cut cryo-isotope, sell it at the Freeport, buy an upgrade, plot a crossing.
- **Escalation:** the inner worlds pay better and burn hotter. The outer system needs fuel caches. Lanes between rich stations carry pirates.
- **Recovery:** stations are safe, a landed ship is home, and a cryo-pod turns ten minutes of transit into twenty seconds.

| World | Role | What makes it itself |
| --- | --- | --- |
| Vitrea, crystalline ice moon | Start | Low gravity, long jumps, glassy glaciers, old wrecks |
| Verdance, bioluminescent jungle | First real landing | Fog, canopy, lightning, samples worth more than ore |
| Cinder, volcanic forge | Heavy metal | The suit and the hull both cook. A foundry sits on the lava plain |
| Meridian, tidally locked | Timed sprints | Safe only in the dusk ring. The ore is not in the dusk ring |
| Carthage, radioactive wasteland | Military salvage | Ruins, craters, scrappers, pockets where the radar goes blind |
| The Shards, asteroid ring | Zero-g mining | Ship lasers, derelicts, drones and pirates in the rocks |
| Keraunos, gas-giant storm moon | Helium-3 | Crosswind on landing, lightning on a rhythm, spires that float |
| Nereid, frozen ocean | The far end | Whiteout, geysers, and ice that cracks under a heavy ship |

## Travel model

No FTL. A crossing is burn, coast, flip, burn, at accelerations a crew can stand, with Δv paid through the rocket equation against the ship's real loaded mass. Bodies move on their orbits, so waiting changes the price.

Time is compressed in transit and nowhere else: an hour a second on autopilot, twelve hours a second in cryosleep. Distances between worlds are real (tens to hundreds of millions of kilometres). The worlds themselves are built at roughly 1:100 so that a descent takes a minute.

## Art and audio direction

Working ships under hard sunlight. Physically based materials, ACES tone mapping, one sun, and practical light inside. Values are Munsell notations.

| Colour | Munsell | Meaning |
| --- | --- | --- |
| `#f2a33c`, `#8a5a1e` | 7.5YR 7/12, 7.5YR 4/7 | The ship speaking: instruments, consoles, ramp light |
| `#6fa8d6` | 5PB 6/8 | Friendly: stations, waypoints, caches, trade |
| `#8fc24a` | 5GY 7/10 | Resource: deposits, ore, cargo gained |
| `#e0473a` | 7.5R 5/14 | Hostile and damage |
| `#b58be0` | 5P 6/10 | Hazard zones and radiation |
| `#ece6da` | 5Y 9/1 | Text |

Ship paint, deck plate and rock stay at or below chroma 4 so those six carry. Each biome takes three neighbouring hues for ground, sky and haze plus one accent across the wheel from them:

| Biome | Ground | Sky and haze | Accent |
| --- | --- | --- | --- |
| Volcanic | 5YR 2/1 basalt | 2.5YR 4/6 ash | 5YR 7/14 magma |
| Crystal ice | 7.5B 8/2 | 5PB 3/4 | 2.5P 7/8 crystal |
| Jungle | 5G 3/3 | 7.5BG 4/4 | 2.5RP 6/12 spore glow |
| Shards | 10YR 4/1 | black | 5YR 6/6 sun on rock |
| Frozen ocean | 10B 9/1 | 5PB 7/3 whiteout | 5BG 5/6 deep water |
| Storm moon | 2.5Y 5/3 | 7.5YR 6/5 cloud band | 5PB 8/6 lightning |
| Twilight | 2.5YR 4/3 | 10R 5/8 dusk | 7.5B 7/6 night ice |
| Wasteland | 5Y 4/2 | 7.5Y 6/4 | 2.5GY 8/10 fallout |

- **Silhouettes:** Dart is a needle with two outboard engines, Mule a girder and a box, Vanguard a wedge with shoulders, Horizon a glass brow over a lander's legs.
- **Interiors:** every room is lit by something you can point at. Ceilings are low, except in the Mule's hold, which is the point of the Mule.
- **Audio:** the ship is always audible and its note follows the reactor. Vacuum is quiet: outside, you hear your suit. Music is a slow drone in open chords that gains a pulse under threat. Everything is synthesised.

## Non-goals

- No FTL, gates or jump drives.
- No walkable stations. A dock is a set of screens; the ship is the place you live.
- No crew, dialogue trees or story campaign.
- No multiplayer.
- No 1:1 planets, orbital decay or n-body physics.
- No touch controls. It needs a keyboard and mouse.

## Stack choices that differ from the D20 defaults

| D20 default | Used here | Why |
| --- | --- | --- |
| Rapier | Analytic terrain, boxes and spheres | Ground is a function that can be asked anywhere on a planet, and interiors are boxes. Both run in unit tests without WASM. |
| EZ-Tree | One generated canopy tree, instanced | Alien flora at thousands of copies |
| three.quarks | One instanced particle pool | A single draw call, and it shares the log depth buffer |
| Yuka | One small brain per enemy kind | Five kinds with three to four states each |
| Tone.js | Web Audio directly | Engine and reactor notes follow the simulation each frame |
