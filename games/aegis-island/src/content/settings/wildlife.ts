import { choice, metres, orOff, pct, put, range, times, toggle, whole } from "./kinds.ts";

export const WILDLIFE = {
  ...put("wildlife", "Population", {
    creatures: range("Creature numbers", 1, 0, 2.5, 0.1, orOff(pct)),
    variants: range("Variants per species", 6, 1, 12, 1, whole, "Each island breeds its own. New arrivals use the new number"),
    mutation: range("Variant strength", 1, 0, 1.6, 0.05, pct, "How far variants stray from their species"),
    creatureSize: range("Creature size", 1, 0.5, 2, 0.05, times),
    bodyClock: toggle("Day and night species", true, "Off lets every species out at any hour"),
  }),
  ...put("wildlife", "Behaviour", {
    temper: choice("Temper", "natural", [["tame", "Tame"], ["defensive", "Only if hurt"], ["natural", "Natural"], ["savage", "Savage"]]),
    wariness: range("Wariness", 1, 0, 2, 0.1, orOff(times), "How far away they notice you"),
    creatureHealth: range("Creature health", 1, 0.3, 3, 0.1, times),
    creatureDamage: range("Creature damage", 1, 0, 3, 0.1, orOff(times)),
    foodChain: toggle("Predators hunt other creatures", true),
    creatureDrops: toggle("Creatures drop supplies", true, "Some carry shards they have swallowed"),
  }),
  ...put("wildlife", "Look and field guide", {
    creatureGlow: range("Glowing markings", 1, 0, 2.5, 0.1, orOff(pct)),
    creatureNames: toggle("Name the creature you look at", true),
    guideRange: range("Recording distance", 32, 10, 80, 2, metres, "How close you must be to add one to the field guide"),
  }),
};
