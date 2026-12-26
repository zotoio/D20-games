// Plays the rules without a picture: `pnpm --filter prism-overdrive bots [seeds]`.
// Three kinds of driver over many seeds. Idle must never win, careful must finish, and greedy must be quicker than careful.
import { CIRCUIT_IDS, CIRCUITS } from "../src/content/circuits.ts";
import { CRAFT_IDS } from "../src/content/crafts.ts";
import { loadPhysics } from "../src/game/chart.ts";
import { Race } from "../src/game/race.ts";
import { buildWorld } from "../src/world/world.ts";

const STEP = 1 / 60;
const LIMIT = 260;
const seeds = Number(process.argv[2] ?? 4);
/** Steers for the middle of the road and never drifts, boosts or leaves the ground on purpose. */
const careful = (c) => {
  Object.assign(c.controls, { throttle: 0.9, brake: 0, drift: false, overdrive: false });
  c.controls.steer = Math.max(-1, Math.min(1, -c.pose.x * 0.12 - c.pose.yaw * 3));
};
const BOTS = { idle: () => {}, careful, greedy: null };

await loadPhysics();
const rows = [];
let bad = 0;
for (const id of CIRCUIT_IDS)
  for (let n = 0; n < seeds; n++) {
    const world = buildWorld(id, n === 0 ? CIRCUITS[id].seed : 1000 + n * 77);
    const times = {};
    for (const [name, drive] of Object.entries(BOTS)) {
      const race = new Race(world, { craft: CRAFT_IDS[n % CRAFT_IDS.length], rivals: 6, autopilot: !drive });
      let walls = 0;
      race.bus.on("wall", (e) => (walls += e.craft.player && e.hard > 7 && e.craft.finished === null ? 1 : 0));
      while (race.player.finished === null && race.time < (name === "idle" ? 60 : LIMIT)) {
        drive?.(race.player);
        race.tick(STEP);
      }
      const { finished, place } = race.player;
      times[name] = finished ?? Number.POSITIVE_INFINITY;
      rows.push({ circuit: id, seed: world.seed, craft: race.player.id, bot: name, time: finished?.toFixed(1) ?? "-", place, "hard walls": walls });
      race.dispose();
    }
    if (Number.isFinite(times.idle) || !Number.isFinite(times.careful) || times.greedy >= times.careful) bad++;
  }
console.table(rows);
console.log(bad ? `${bad} worlds broke the rule idle < careful < greedy` : "every world: idle loses, careful finishes, greedy is quickest");
process.exitCode = bad ? 1 : 0;
