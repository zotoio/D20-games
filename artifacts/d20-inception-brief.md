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
One playable round on a single beach: collect seaweed and normal cow food (hay and grass), feed three cows, while defensive cows chase food-stealing seagulls, hungry cows wander off, the tide washes away food near the water, and computer-controlled competing farmers carrying shotguns compete for food and cows with clear stylized, non-graphic warning telegraphs before firing.

### Fun check signal (stage 3) (`fun_success_criteria`)
Andrew plays the first build and wants to replay another round.

### Game feel priorities (stage 4) (`feel_priorities`)
A mix of calm and challenging moments. Simple responsive controls, clear visual telegraphs, a clear camera, and an adaptive soundtrack.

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
Andrew chose: cows on a beach; feeding them seaweed and normal cow food; defensive cows chase seagulls; avoid seagulls stealing food, hungry cows wandering off, and tide washing away food; competing farmers with shotguns on the beach (stylized, non-graphic, clear warning before firing); web; middle-of-the-range mood ("Just make it fun."); standard tier; don't go into detail before trying it.
Assistant defaults: 3D with Three.js, one beach with three cows, two competing rival farmers with telegraphed non-graphic knockback shotguns, single-player, replay as the fun check, simple controls with dodge-dash, basic adaptive soundtrack via `@demos/audio`.
