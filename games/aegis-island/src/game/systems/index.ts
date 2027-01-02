import type { Game } from "../game.ts";
import { Arsenal } from "./arsenal.ts";
import { Ballistics } from "./ballistics.ts";
import { Betrayal } from "./betrayal.ts";
import { Camera } from "./camera.ts";
import { Controls } from "./controls.ts";
import { Director } from "./director.ts";
import { Elements } from "./elements.ts";
import { Fauna } from "./fauna.ts";
import { Feedback } from "./feedback.ts";
import { Garage } from "./garage.ts";
import { Guide } from "./guide.ts";
import { Interaction } from "./interaction.ts";
import { Journal } from "./journal.ts";
import { Lamp } from "./lamp.ts";
import { Life } from "./life.ts";
import { Looting } from "./looting.ts";
import { Machines } from "./machines.ts";
import { Motion } from "./motion.ts";
import { Nexus } from "./nexus.ts";
import { Online } from "./online.ts";
import { Pack } from "./pack.ts";
import { Progress } from "./progress.ts";
import { Pursuit } from "./pursuit.ts";
import { Scenery } from "./scenery.ts";
import { Screen } from "./screen.ts";
import { Skirmish } from "./skirmish.ts";
import { Soundscape } from "./soundscape.ts";
import { Surroundings } from "./surroundings.ts";
import { Wildfire } from "./wildfire.ts";

/**
 * Every system, in the order it runs. To add one, write the class and give it a line here;
 * other code can then reach it as `game.sys.<name>`.
 *
 * Orders that matter:
 * - motion remembers positions before anything moves, and ballistics gathers targets before anyone aims.
 * - life moves the player before the garage, machines, bots and animals react to them.
 * - feedback and progress hear about a kill before looting drops anything.
 * - nexus runs before pursuit, which stands down while the shutdown is on.
 * - camera follows the input and models, and lamp, arsenal, screen and soundscape follow the camera.
 */
const REGISTRY = {
  motion: (g: Game) => new Motion(g),
  ballistics: (g: Game) => new Ballistics(g),
  elements: (g: Game) => new Elements(g),
  wildfire: (g: Game) => new Wildfire(g),
  controls: (g: Game) => new Controls(g),
  life: (g: Game) => new Life(g),
  garage: (g: Game) => new Garage(g),
  machines: (g: Game) => new Machines(g),
  skirmish: (g: Game) => new Skirmish(g),
  betrayal: (g: Game) => new Betrayal(g),
  scenery: (g: Game) => new Scenery(g),
  fauna: (g: Game) => new Fauna(g),
  online: (g: Game) => new Online(g),
  feedback: (g: Game) => new Feedback(g),
  progress: (g: Game) => new Progress(g),
  pack: (g: Game) => new Pack(g),
  looting: (g: Game) => new Looting(g),
  director: (g: Game) => new Director(g),
  nexus: (g: Game) => new Nexus(g),
  pursuit: (g: Game) => new Pursuit(g),
  surroundings: (g: Game) => new Surroundings(g),
  guide: (g: Game) => new Guide(g),
  journal: (g: Game) => new Journal(g),
  interaction: (g: Game) => new Interaction(g),
  camera: (g: Game) => new Camera(g),
  lamp: (g: Game) => new Lamp(g),
  arsenal: (g: Game) => new Arsenal(g),
  screen: (g: Game) => new Screen(g),
  soundscape: (g: Game) => new Soundscape(g),
};

export type Systems = { readonly [K in keyof typeof REGISTRY]: ReturnType<(typeof REGISTRY)[K]> };

export const createSystems = (g: Game): Systems => Object.fromEntries(Object.entries(REGISTRY).map(([name, make]) => [name, make(g)])) as unknown as Systems;
