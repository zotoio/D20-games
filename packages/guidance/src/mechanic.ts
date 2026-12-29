import type { MechanicDef } from "./types.ts";

/**
 * Defines a typed, immutable mechanic descriptor for `@demos/guidance`.
 * Throws early on missing required fields or empty step lists.
 */
export function defineMechanic<Ctx = unknown>(def: MechanicDef<Ctx>): MechanicDef<Ctx> {
  const id = def.id.trim();
  if (!id) throw new Error("defineMechanic: `id` must be a non-empty string");
  if (!def.title.trim()) throw new Error(`defineMechanic(${id}): \`title\` must be non-empty`);
  if (!def.verb.trim()) throw new Error(`defineMechanic(${id}): \`verb\` must be non-empty`);
  if (!def.steps || def.steps.length === 0) {
    throw new Error(`defineMechanic(${id}): must include at least one step`);
  }

  const frozenSteps = Object.freeze(def.steps.map((step) => Object.freeze({ ...step })));
  return Object.freeze({
    ...def,
    id,
    title: def.title.trim(),
    verb: def.verb.trim(),
    steps: frozenSteps,
  });
}
