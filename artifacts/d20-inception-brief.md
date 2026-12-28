# D20 Game Inception — captured brief

Template: `d20-game-inception`
Complexity tier: **complex**

## Fields

### Pitch (stage 1) (`pitch_sentence`)
You feed hungry cows on a beach while seagulls try to steal their food, defensive cows chase the seagulls away, and competing farmers with shotguns contest the food and cows on the sand.

### Player fantasy & hook (`player_fantasy`)
Feeding cows seaweed washed up by the tide as well as normal cow food such as hay and grass, watching defensive cows chase away food-stealing seagulls, and outsmarting rival beach farmers who compete for the herd and telegraph cartoonish shotgun blasts.

### 2D vs 3D / delivery target (`dimension`)
Web browser game, using 3D with Three.js in D20-games like the existing games.

### Grey box scope (stage 2) (`greybox_scope`)
First-person playable grey box with a short farmyard → coastal path → beach intro, then a Seaside Fair Golden Bell contest on one beach: collect seaweed and normal cow food (hay and grass), feed three cows (8 feeds, each cow ≥2, beat rivals), lead the herd through the marked exit gate before high tide, while defensive cows chase seagulls and rival farmers telegraph stylized non-graphic shotgun blasts.

### Fun check signal (stage 3) (`fun_success_criteria`)
Andrew plays the first build and wants to replay another round.

### Game feel priorities (stage 4) (`feel_priorities`)
A mix of calm and challenging moments. Simple responsive first-person controls (mouse look + WASD), clear visual telegraphs readable from FP, and an adaptive soundtrack for intro and contest.

### Production rigor tier (`rigor_tier`)
Standard tier. Build a simple playable version first and avoid going into detail until Andrew has tried it.

### Novelty / anti-clone constraints (`novelty_notes`)
Keep the first version grounded, playful, and simple: feeding cows on a beach. The inventive twist is that defensive cows chase seagulls while competing farmers with stylized, non-graphic shotguns fight over the shoreline harvest.

### Pitch stakes (follow-up) (`pitch_stakes`)
Avoid losing food to seagulls or rival farmers, cows getting too hungry and wandering off, the tide washing away food left near the water, and getting knocked back by competing farmers' telegraphed shotgun blasts. Defensive cows chase seagulls.

### Multiplayer fun signal (follow-up) (`fun_multiplayer_signal`)
Single-player for the first version (with computer-controlled competing farmers).

### Platform constraints (follow-up) (`dimension_constraints`)
Web only. No additional platform constraints specified.

### Monorepo layout (follow-up) (`monorepo_layout`)
`games/beach-cows` inside `zotoio/D20-games`, reusing shared `@demos/core`, `@demos/audio`, `@demos/showcase-ui`, and `@demos/testkit` workspace packages.

### Lighting and reflections plan (stage 5) (`lighting_plan`)
Deferred until after Andrew's Stage 2/3 grey-box playtest.

## Provenance
Andrew chose: cows on a beach; feeding them seaweed and normal cow food; defensive cows chase seagulls; avoid seagulls stealing food, hungry cows wandering off, and tide washing away food; competing farmers with shotguns on the beach (stylized, non-graphic, clear warning before firing); web; middle-of-the-range mood ("Just make it fun."); standard tier; don't go into detail before trying it; Seaside Fair / Golden Bell backstory with playable intro and clear leave/win conditions; first-person camera ("Let's change it to be first person.") instead of the overhead isometric mockup.
Assistant defaults: 3D with Three.js, one beach with three cows, two competing rival farmers with telegraphed non-graphic knockback shotguns, single-player, replay as the fun check, first-person mouse look + WASD with dodge-dash, basic adaptive soundtrack via `@demos/audio`.
