import { currentStep, completedSteps, type QuestStep, type QuestView } from "../content/story/quests.ts";
import { endingOf } from "../content/story/knowledge.ts";
import type { Game } from "./game.ts";

export function questView(g: Game): QuestView {
  return {
    flags: g.story.flags,
    logs: g.story.logs,
    relays: g.story.relays,
    items: { keycard: g.inventory.items.keycard },
    won: g.won,
    hold: !!g.sys.nexus.hold,
    holdInside: !!g.sys.nexus.hold?.inside,
  };
}

export function activeQuest(g: Game): QuestStep | null {
  return currentStep(questView(g));
}

export function finishedQuests(g: Game): QuestStep[] {
  return completedSteps(questView(g));
}

export function runEnding(g: Game) {
  return endingOf(g.story.flags);
}
