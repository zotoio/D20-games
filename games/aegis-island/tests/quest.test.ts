import { describe, expect, it } from "vitest";
import { CHOICE, KNOW, endingOf } from "../src/content/story/knowledge.ts";
import { currentStep, type QuestView } from "../src/content/story/quests.ts";
import { newInventory, parseSave, type SaveData } from "../src/game/save.ts";

const view = (p: Partial<QuestView> = {}): QuestView => ({
  flags: p.flags ?? new Set(),
  logs: p.logs ?? new Set(),
  relays: p.relays ?? new Set(),
  items: p.items ?? { keycard: 0 },
  won: p.won ?? false,
  hold: p.hold ?? false,
  holdInside: p.holdInside ?? false,
});

const save = (flags: string[], logs: string[] = []): SaveData => ({
  v: 1,
  savedAt: 1_700_000_000_000,
  seed: 1977,
  playSeconds: 12,
  timeOfDay: 0.3,
  mode: "story",
  player: { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, hp: 80, shield: 20 },
  inventory: newInventory(),
  story: { relays: [], logs, flags, landmarks: ["camp"], alert: 0, kills: 0, waypoint: null },
  world: { crates: [], canisters: [], cleared: {} },
  vehicles: [],
  riding: null,
});

describe("quest chain", () => {
  it("starts with the commander, then the camp relay orders, then the Citadel Relay", () => {
    expect(currentStep(view())?.id).toBe("a1-okafor");
    expect(currentStep(view({ flags: new Set(["briefed"]) }))?.title).toMatch(/Relay/);
    expect(currentStep(view({ flags: new Set(["briefed"]), logs: new Set(["log-landfall"]) }))?.id).toBe("a1-city");
  });

  it("does not skip Act 1 when later relays fall first, until the city relay is down", () => {
    const v = view({ flags: new Set(["briefed"]), logs: new Set(["log-landfall"]), relays: new Set(["rainforest"]) });
    expect(currentStep(v)?.id).toBe("a1-city");
  });

  it("moves to canopy work after the Citadel Relay", () => {
    const v = view({ flags: new Set(["briefed"]), logs: new Set(["log-landfall"]), relays: new Set(["city"]) });
    expect(currentStep(v)?.id).toBe("a2-canopy");
  });
});

describe("knowledge flags and endings", () => {
  it("picks endings from choices and discovered truth", () => {
    expect(endingOf(new Set()).id).toBe("silent");
    expect(endingOf(new Set([CHOICE.told])).id).toBe("handler");
    expect(endingOf(new Set([KNOW.bunk, KNOW.cover])).id).toBe("vault");
    expect(endingOf(new Set([KNOW.minds, KNOW.machine, CHOICE.hid])).id).toBe("chair");
  });

  it("round-trips Act 1 flags and logs through the save parser", () => {
    const data = save(["briefed", KNOW.bunk, CHOICE.hid], ["log-landfall", "log-bunk"]);
    const parsed = parseSave(JSON.stringify(data));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.story.flags).toEqual(data.story.flags);
      expect(parsed.data.story.logs).toEqual(data.story.logs);
    }
  });
});
