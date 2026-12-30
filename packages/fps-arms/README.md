# `@demos/fps-arms`

Shared first-person arms for D20 browser games.

The mesh is the CC0 Godot XR Tools / MakeHuman glove rig (five fingers, three joints each, opposing thumb). Games load `assets/fp-arms.glb` (or the LOD), seat both palms on grip sockets with two-bone IK, and keep the viewmodel in the lower-right so the centre of the screen stays clear.

- Weapon / viewmodel FOV default: 58
- Hip coverage target: 10–18% of the frame
- Centre 70% stays clear
- Aegis keeps a skinned sleeve that continues off the frame edge; other looks keep a short cuff
- Motion: small idle breath, gentle walk bob, recoil that settles quickly

Licence: CC0 1.0, see `LICENSE-CC0.md`.
