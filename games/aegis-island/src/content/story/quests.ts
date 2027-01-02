import { FINAL_RELAY, OUTER_RELAYS, RELAYS, type RelayId } from "../relays.ts";

export type MarkKind = "person" | "terminal" | "relay" | "nexus";

export interface QuestMark {
  kind: MarkKind;
  id: string;
  label: string;
}

export interface QuestView {
  flags: ReadonlySet<string>;
  logs: ReadonlySet<string>;
  relays: ReadonlySet<string>;
  items: { keycard: number };
  won: boolean;
  hold: boolean;
  holdInside: boolean;
}

export interface QuestStep {
  id: string;
  act: 1 | 2 | 3;
  title: string;
  detail: string;
  mark?: QuestMark;
  done: (v: QuestView) => boolean;
}

const relayDown = (v: QuestView, id: RelayId) => v.relays.has(id);

/** Main chain. First incomplete step is the local goal. Titles never name the hidden arc. */
export const QUEST_STEPS: readonly QuestStep[] = [
  {
    id: "a1-okafor",
    act: 1,
    title: "Find Commander Okafor",
    detail: "She is at the table by the fire.",
    mark: { kind: "person", id: "okafor", label: "Okafor" },
    done: (v) => v.flags.has("briefed") || v.relays.size > 0,
  },
  {
    id: "a1-orders",
    act: 1,
    title: "Read the camp Relay orders",
    detail: "The terminal by the containers still has the landfall brief.",
    mark: { kind: "terminal", id: "log-landfall", label: "Camp terminal" },
    done: (v) => v.logs.has("log-landfall") || relayDown(v, "city"),
  },
  {
    id: "a1-city",
    act: 1,
    title: "Sever the Citadel Relay",
    detail: "Rourke is on the city edge if you want a quieter way in.",
    mark: { kind: "relay", id: "city", label: RELAYS.city.name },
    done: (v) => relayDown(v, "city"),
  },
  {
    id: "a2-canopy",
    act: 2,
    title: "Sever the Canopy Relay",
    detail: "The terraces are quiet if you are.",
    mark: { kind: "relay", id: "rainforest", label: RELAYS.rainforest.name },
    done: (v) => relayDown(v, "rainforest") || v.relays.size >= OUTER_RELAYS.length,
  },
  {
    id: "a2-card",
    act: 2,
    title: RELAYS.caves.needs!.goal.title,
    detail: RELAYS.caves.needs!.goal.detail,
    mark: { kind: "person", id: "wick", label: "Wick" },
    done: (v) => v.items.keycard > 0 || relayDown(v, "caves") || v.relays.size >= OUTER_RELAYS.length,
  },
  {
    id: "a2-vault",
    act: 2,
    title: "Sever the Vault Relay",
    detail: "The cage takes Wick's keycard.",
    mark: { kind: "relay", id: "caves", label: RELAYS.caves.name },
    done: (v) => relayDown(v, "caves") || v.relays.size >= OUTER_RELAYS.length,
  },
  {
    id: "a3-nexus",
    act: 3,
    title: "Shut down the nexus",
    detail: "Drive to the crater rim and cross the causeway.",
    mark: { kind: "nexus", id: FINAL_RELAY, label: "Nexus" },
    done: (v) => v.won || v.hold,
  },
  {
    id: "a3-hold",
    act: 3,
    title: "Hold the nexus",
    detail: "Stay inside the ring.",
    mark: { kind: "nexus", id: FINAL_RELAY, label: "Nexus" },
    done: (v) => v.won,
  },
];

export function currentStep(v: QuestView): QuestStep | null {
  if (v.won) return null;
  if (v.hold) return QUEST_STEPS.find((s) => s.id === "a3-hold") ?? null;
  return QUEST_STEPS.find((s) => !s.done(v)) ?? null;
}

export function completedSteps(v: QuestView): QuestStep[] {
  return QUEST_STEPS.filter((s) => s.done(v) && s.id !== "a3-hold");
}
