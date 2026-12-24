# Isle of Aegis: progress

**Intent:** a complete first playable of the flagship, publishable from the repo root.
**State:** all systems in the brief are playable from landing to the ending.

## Verified

- `pnpm typecheck`, `pnpm test` and `pnpm build` pass.
- `pnpm qa` plays the production build in Chrome. Results are in `evidence.json`, frames in `qa/`.
- Scripted drives: the rover and the skiff each lap the ring road, and both climb from the Slag Gate to the nexus.
- Ten simulated minutes of skirmish with eight Chaos Bots, without an error.
- The full story ending: three relays, the nexus breach and the hold.

## Decisions

- Time of day starts in the morning. A day lasts 15 minutes and a night 5.5. Online, the clock comes from wall time so everyone sees the same sky.
- The first player in a room picks the seed and rules, and the longest-connected player runs the bots.
- Each client simulates the garrisons it woke and mirrors the rest.
- First visits on a software renderer start on Low.
- Changing graphics quality rebuilds the island in place and keeps the run.

## Known limits

- Frame rate on a real GPU is unmeasured. All QA ran on a software renderer. Resolution drops automatically when frames run long.
- High draws up to 5 million triangles in the rainforest. Medium is the default.
- Clients report their own hits. The hub caps damage, rate and range, but does not replay shots.
- Rooms live in one process. See the README.

## Next

- Profile on real hardware and tune the Medium and High budgets.
- Touch and gamepad controls.
