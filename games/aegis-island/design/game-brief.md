# Isle of Aegis: game brief

## Player promise

Land on a volcanic island run by a defence AI, get around it any way you like, and follow a resistance job to cut the relays while the island's records start to disagree.

## Core loop contract

The player **scouts, drives and fights** across four regions to **sever AEGIS relays**, while **an alert level that rises with every success** creates risk. Success gives **weapons, tuning shards and a quieter region**. Failure costs **position and momentum**: the nearest ally drags you home, and progress stays.

1. Pick a relay on the map, in any order.
2. Cross the island on foot, by Mule Rover or by Heron Skiff.
3. Get in: fight, sneak, or stun the guards with an EMP.
4. Breach the relay, then get clear of the pursuit it calls.
5. Spend what you found and choose the next one. Three relays open the nexus in the crater, which must be held for 90 seconds.

## Level and encounter plan

First person, 78 degree field of view. Chase or cockpit camera in vehicles.

| Region | Role | Sightlines | Garrison | Twist |
| --- | --- | --- | --- | --- |
| Landfall Coast | Safe start, briefing, crates, both vehicles | Long, to every landmark | None | The view shows all three goals at once |
| Citadel District | Combat school | Streets and corners | Mechs, drones, stalkers | Relay plaza open on four sides |
| Drowned Canopy | Stealth and ambush | Short, broken by trees | Stalkers and a mech | Machines hunt by sound |
| Kestrel Caverns | Tension | Tunnels into chambers | Stalkers and drones | Dark, and the relay cage needs Wick's keycard |
| Ashfall Slopes and nexus | Finale | Open, uphill | Everything | Lava, a causeway and a timed hold |

- **First 30 seconds:** Okafor calls, the camp is in view, and a rover is parked next to the road.
- **Escalation:** alert runs 0 to 5. From 1 it sends pursuit squads. Each band makes them larger and closer together.
- **Recovery:** the camp is never raided, shields refill after five quiet seconds, and alert drains when nobody sees you.

## Living island

- **Clock:** 15 minutes of day, 6 of night. Night costs sight for everyone and changes which species are out.
- **Weather:** seven kinds, weighted by region. Each one trades something: rain covers noise but costs grip, fog hides both sides.
- **Wildlife:** at least five species per region, each with a job there. Every region has harmless prey and something that fights back, and every region but the coast has a hunter. Creatures never block the story.
- **Variants:** bred from the island seed, so two islands never have the same animals, and the same seed always does.
- **Field guide:** the reason to look closely. A new species pays one data shard.
- **Settings:** anything a player may reasonably want to change is a row in one table. Defaults are the designed game, and shared rooms use them.

## Art and audio direction

Photoreal materials under a filmic tone curve, with a strict colour code so the player can read any scene at a glance. Values are Munsell notations.

| Colour | Munsell | Meaning |
| --- | --- | --- |
| `#ff4b2b`, `#9c2f1c` | 10R 6/14, 10R 4/10 | AEGIS: relays, eyes, city conduits |
| `#ff7f33` | 5YR 7/14 | Heat: lava, muzzle flash |
| `#3fd0c0`, `#2c6f6a` | 5BG 8/8, 5BG 4/6 | People: allies, shield, interface |
| `#f0c35a` | 5Y 8/8 | Loot and waypoints |
| `#9a7bff` | 7.5PB 6/12 | Crystals, in the caves only |
| Bone, steel, slate, graphite, olive | chroma 0 to 2 | Everything else |

AEGIS red and human teal are complementary, so the two sides never blur. Terrain, concrete and foliage stay below chroma 4 so the coded colours carry.

- **Silhouettes:** the split Citadel tower, the crater glow and the relay rings are visible across the island.
- **Interface:** Barlow Condensed for words, IBM Plex Mono for numbers. Ammunition, health and compass sit at the edges, and prompts appear next to what they act on.
- **Audio:** a bed for each region that crossfades on the move, a pad score that gains percussion and bass as pressure rises, and synthesised sound for every weapon, surface and engine. No samples.

## Non-goals

- No crafting, building or survival meters.
- No loot rarity tiers and no currency beyond data shards.
- No cutscenes that take control away.
- No accounts, chat or matchmaking. A room code is the whole lobby.
- No touch controls in this version. It needs a keyboard and mouse.

## Stack choices that differ from the D20 defaults

| D20 default | Used here | Why |
| --- | --- | --- |
| Rapier | Custom kinematic collision | The island is one heightfield plus boxes and an analytic cave query. Exact queries are cheaper than a trimesh, need no WASM download, and run in unit tests. |
| three.quarks | One instanced particle pool | A single draw call with soft, lit particles, on a material shared with the fog. |
| Yuka | A state table per machine | Nine states with sight, hearing and memory, plus attack tokens so machines take turns. Pathing is local steering, so a navmesh was not needed. |
| Tone.js | Web Audio directly | Every sound is a small recipe, and the engine note has to follow physics each frame. |
| Colyseus | `ws` with Zod schemas | The hub attaches to the app's own server and deploys as one function. Its state is small enough to send whole. |
