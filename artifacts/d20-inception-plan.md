# Beach Cows — inception plan

## First playable version
Build a single-player **first-person** 3D web game in `zotoio/D20-games` under `games/beach-cows` using Three.js and existing shared packages (`@demos/core`, `@demos/audio`, `@demos/showcase-ui`, `@demos/testkit`).

**Backstory / intro:** The player and neighbouring farmers are taking herds to the annual Seaside Fair for the Golden Bell. Start in the farmyard above the coast: pick up hay, feed a cow, then seagulls raid breakfast and the cows chase them through the open gate. Follow down a short coastal path (learn dash + seaweed), arrive at the beach where rival farmers announce the contest.

**Beach contest:** Feed cows 8 times (each of 3 cows ≥2) and beat rival score while protecting food from seagulls/tide and dodging telegraphed non-graphic shotgun blasts. When goals are met, the farm truck arrives and the marked north gate opens — lead cows there before high tide to win. Ending: Golden Bell win with a cow chasing a sneaky seagull. Lose if tide deadline hits, hearts run out, or too many cows wander off.

Include an adaptive soundtrack for intro and contest via `@demos/audio`. Keep the first version grounded, playful, and immediately fun.

## Sequence
1. Build a simple playable grey box (Stage 2) and stop so Andrew can try it.
2. Refine game feel, lighting, world art, VFX, and full adaptive audio polish (Stages 3–7) only after that playtest.
3. Playtest and produce the intro video on `zoto` with an adaptive soundtrack (Stage 8), per standing studio rules.

## Approval
Andrew approved this plan on 2026-12-28 ("Okay. Good to go."), added competing farmers with shotguns on the beach, and gave final direction: "Just make it fun." Follow-ups added the Seaside Fair / Golden Bell narrative with a playable intro and clear leave/win conditions, then first-person camera ("Let's change it to be first person.") instead of the overhead isometric mockup. Proceed with the playable grey box and stop for playtest.
