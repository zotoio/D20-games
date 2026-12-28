import { COWS } from "../content/cows.ts";
import { FOODS } from "../content/foods.ts";
import { RULES } from "../content/rules.ts";
import { CHAPTER_COPY } from "../content/story.ts";
import type { LoseReason } from "../game/events.ts";
import type { HighlandFurySim } from "../game/sim.ts";

export interface HudCallbacks {
  readonly onPlay: () => void;
  readonly onSkipIntro: () => void;
  readonly onRestart: () => void;
  readonly onResume: () => void;
  readonly onToggleMute: () => void;
  readonly onToggleReducedMotion: () => void;
  readonly onToggleLineage: () => void;
}

export interface HudState {
  readonly screen: "title" | "play" | "paused" | "over";
  readonly sim: HighlandFurySim;
  readonly muted: boolean;
  readonly reducedMotion: boolean;
  readonly showLineage: boolean;
  readonly pointerLocked: boolean;
  readonly bestFairValue: number;
  readonly bestScore: number;
  readonly toastText: string;
}

const LOSE_COPY: Readonly<Record<LoseReason, { title: string; body: string }>> = {
  pasture: {
    title: "Central Pasture Shredded!",
    body: "The weathered-tin robotic mowers chewed the coastal sanctuary down to 0%. Use Highland Rage Charge [F] or lure Barnacle [Q] into mowers earlier.",
  },
  herd: {
    title: "The Highland Herd Wandered Off",
    body: "Too many cows went unfed and wandered back into the mist. Feed kelp and hay [E] to keep at least 2 cows thriving.",
  },
  hearts: {
    title: "Knocked Out on the Coast!",
    body: "Between shotgun knockbacks, mowers, and Barnacle charges, you ran out of hearts. Dodge-dash [Space] through telegraphs to turn danger into Anger!",
  },
  tide: {
    title: "High Tide Swamped the Shore!",
    body: "The sea surged in before the herd reached the Fair Truck at the North Gate. Restore all 8 patches, brush your lineage, and lead the cows north in time.",
  },
};

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Clean, textContent-only DOM HUD & Highland Lineage/Pedigree Panel for Highland Fury.
 */
export class HighlandHud {
  private readonly root: HTMLElement;
  private readonly topBar: HTMLElement;
  private readonly heartsVal: HTMLElement;
  private readonly pastureVal: HTMLElement;
  private readonly pastureBar: HTMLElement;
  private readonly angerVal: HTMLElement;
  private readonly angerBar: HTMLElement;
  private readonly fairVal: HTMLElement;
  private readonly rivalVal: HTMLElement;
  private readonly patchesVal: HTMLElement;
  private readonly tideVal: HTMLElement;

  private readonly chapterBanner: HTMLElement;
  private readonly chapterTitle: HTMLElement;
  private readonly chapterObj: HTMLElement;

  private readonly lineagePanel: HTMLElement;
  private readonly lineageBody: HTMLElement;
  private readonly lineageBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly motionBtn: HTMLButtonElement;
  private readonly skipIntroBtn: HTMLButtonElement;

  private readonly carryStrip: HTMLElement;
  private readonly promptPill: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly crosshair: HTMLElement;

  private readonly overlay: HTMLElement;
  private readonly card: HTMLElement;
  private lastOverlayKey = "";

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = container;
    this.root.textContent = "";

    // Top telemetry strip
    this.topBar = el("header", "hud-top");
    const leftGroup = el("div", "hud-group");
    const rightGroup = el("div", "hud-group");

    const mkStat = (label: string): { box: HTMLElement; val: HTMLElement; bar?: HTMLElement } => {
      const box = el("div", "stat-pill");
      box.append(el("span", "stat-label", label));
      const val = el("strong", "stat-val", "—");
      box.append(val);
      return { box, val };
    };

    const hearts = mkStat("HEARTS");
    this.heartsVal = hearts.val;

    const pasture = mkStat("PASTURE");
    this.pastureVal = pasture.val;
    const pTrack = el("div", "mini-track");
    this.pastureBar = el("div", "mini-fill fill-moss");
    pTrack.append(this.pastureBar);
    pasture.box.append(pTrack);

    const anger = mkStat("RAGE");
    this.angerVal = anger.val;
    const aTrack = el("div", "mini-track");
    this.angerBar = el("div", "mini-fill fill-rage");
    aTrack.append(this.angerBar);
    anger.box.append(aTrack);

    const fair = mkStat("HERD VALUE");
    this.fairVal = fair.val;

    const rival = mkStat("RIVALS");
    this.rivalVal = rival.val;

    const patches = mkStat("MEADOW");
    this.patchesVal = patches.val;

    const tide = mkStat("TIDE");
    this.tideVal = tide.val;

    leftGroup.append(hearts.box, pasture.box, anger.box);
    rightGroup.append(fair.box, rival.box, patches.box, tide.box);

    // Quick utility buttons
    const controlsRow = el("div", "hud-actions");
    this.lineageBtn = el("button", "chip-btn", "Lineage [L]");
    this.lineageBtn.type = "button";
    this.lineageBtn.addEventListener("click", callbacks.onToggleLineage);

    this.skipIntroBtn = el("button", "chip-btn chip-warm", "Skip to Beach");
    this.skipIntroBtn.type = "button";
    this.skipIntroBtn.addEventListener("click", callbacks.onSkipIntro);

    this.motionBtn = el("button", "chip-btn", "Motion: Full");
    this.motionBtn.type = "button";
    this.motionBtn.addEventListener("click", callbacks.onToggleReducedMotion);

    this.muteBtn = el("button", "chip-btn", "Audio [M]");
    this.muteBtn.type = "button";
    this.muteBtn.addEventListener("click", callbacks.onToggleMute);

    controlsRow.append(this.lineageBtn, this.skipIntroBtn, this.motionBtn, this.muteBtn);
    this.topBar.append(leftGroup, rightGroup, controlsRow);

    // Chapter / Seaside Fair objectives banner
    this.chapterBanner = el("section", "chapter-banner");
    this.chapterTitle = el("div", "chapter-title");
    this.chapterObj = el("div", "chapter-obj");
    this.chapterBanner.append(this.chapterTitle, this.chapterObj);

    // Highland Lineage & Pedigree Panel (compact card + detailed pedigree tree when toggled [L])
    this.lineagePanel = el("aside", "lineage-panel");
    const lHeader = el("div", "lineage-head");
    lHeader.append(el("span", "lineage-kicker", "HIGHLAND LINEAGE & PEDIGREE"));
    lHeader.append(el("span", "lineage-hint", "[L] expand · Brush [B] to raise family worth"));
    this.lineageBody = el("div", "lineage-body");
    this.lineagePanel.append(lHeader, this.lineageBody);

    // Center crosshair & contextual action prompt
    this.crosshair = el("div", "crosshair");
    this.promptPill = el("div", "prompt-pill");
    this.toastEl = el("div", "toast-pill");
    this.carryStrip = el("div", "carry-strip");

    // Modal overlay (Title / Pause / Win / Lose)
    this.overlay = el("div", "overlay");
    this.card = el("div", "card");
    this.overlay.append(this.card);

    this.root.append(
      this.topBar,
      this.chapterBanner,
      this.lineagePanel,
      this.crosshair,
      this.promptPill,
      this.toastEl,
      this.carryStrip,
      this.overlay,
    );

    this.callbacks = callbacks;
  }

  private readonly callbacks: HudCallbacks;

  update(state: HudState): void {
    const { sim } = state;
    const playing = state.screen === "play";

    this.topBar.hidden = state.screen === "title";
    this.chapterBanner.hidden = state.screen === "title";
    this.lineagePanel.hidden = state.screen === "title";
    this.crosshair.hidden = !playing;
    this.carryStrip.hidden = !playing;

    // Telemetry
    this.heartsVal.textContent = `${"♥".repeat(sim.player.hearts)}${"·".repeat(Math.max(0, RULES.maxHearts - sim.player.hearts))}`;
    const hpPct = Math.round((sim.centralHp / RULES.centralMaxHp) * 100);
    this.pastureVal.textContent = `${hpPct}%`;
    this.pastureBar.style.width = `${hpPct}%`;

    const angerPct = Math.round(sim.player.anger);
    this.angerVal.textContent =
      angerPct >= RULES.rageChargeCost ? `${angerPct}% READY!` : `${angerPct}%`;
    this.angerBar.style.width = `${angerPct}%`;
    this.angerBar.classList.toggle("ready", angerPct >= RULES.rageChargeCost);

    this.fairVal.textContent = `£${sim.herdFairValue}`;
    this.fairVal.classList.toggle("winning", sim.herdFairValue > sim.rivalScore);
    this.rivalVal.textContent = `£${sim.rivalScore}`;
    this.patchesVal.textContent = `${sim.patchesRestored}/${RULES.patchesGoal}`;

    const isIntro = CHAPTER_COPY[sim.chapter].isIntro;
    this.tideVal.textContent = isIntro ? "INTRO" : `${Math.ceil(sim.tideRemainingSec)}s`;
    this.skipIntroBtn.hidden = !isIntro || !playing;
    this.muteBtn.textContent = state.muted ? "Muted [M]" : "Audio [M]";
    this.motionBtn.textContent = state.reducedMotion ? "Motion: Calm" : "Motion: Full";
    this.lineageBtn.textContent = state.showLineage ? "Lineage [L] ▲" : "Lineage [L] ▼";

    // Chapter banner
    const copy = CHAPTER_COPY[sim.chapter];
    this.chapterTitle.textContent = copy.banner;
    this.chapterObj.textContent = copy.objective;

    // Render Highland Lineage & Pedigree panel (safe DOM nodes only)
    this.lineagePanel.classList.toggle("expanded", state.showLineage);
    this.renderLineage(sim, state.showLineage);

    // Carried items & controls footer
    const foodLabels =
      sim.player.carryingFood.length > 0
        ? sim.player.carryingFood.map((k) => FOODS[k].label).join(" · ")
        : "Empty";
    const calmTag = sim.player.calm ? " · CALM FOCUS" : "";
    const lookHint = state.pointerLocked ? "" : " · Click view to look";
    this.carryStrip.textContent = `Forage (${sim.player.carryingFood.length}/${RULES.maxCarryFood}): ${foodLabels}   |   Golden Seeds: ${sim.player.carryingSeeds}/${RULES.maxCarrySeeds}${calmTag}${lookHint}`;

    // Context prompt
    const prompt = sim.getContextPrompt();
    this.promptPill.hidden = !playing || !prompt.label;
    this.promptPill.textContent = prompt.label;

    // Toast notification
    this.toastEl.hidden = !playing || !state.toastText;
    this.toastEl.textContent = state.toastText;

    // Modal overlay rendering (rebuilt only when state key changes so buttons stay clickable!)
    const overlayKey = `${state.screen}:${sim.over ?? ""}:${sim.loseReason ?? ""}:${state.bestFairValue}:${state.bestScore}:${state.reducedMotion}`;
    this.overlay.hidden = playing;
    if (!playing && overlayKey !== this.lastOverlayKey) {
      this.lastOverlayKey = overlayKey;
      this.renderOverlay(state);
    }
  }

  private renderLineage(sim: HighlandFurySim, expanded: boolean): void {
    this.lineageBody.textContent = "";

    const gen1 = sim.cows.filter((c) => COWS[c.kind].generation === 1);
    const gen2 = sim.cows.filter((c) => COWS[c.kind].generation === 2);

    const buildRow = (c: (typeof sim.cows)[number]): HTMLElement => {
      const def = COWS[c.kind];
      const row = el("div", `cow-row ${c.state === "lost" ? "cow-lost" : ""}`);

      const top = el("div", "cow-row-top");
      const nameWrap = el("span", "cow-name");
      const swatch = el("span", "coat-dot");
      swatch.style.backgroundColor = `#${def.coatHex.toString(16).padStart(6, "0")}`;
      nameWrap.append(swatch, document.createTextNode(`${def.name}`));
      const badge = el("span", "gen-badge", `G${def.generation}`);
      const val = el("strong", "cow-val", c.state === "lost" ? "LOST" : `£${c.fairValue}`);
      top.append(nameWrap, badge, val);
      row.append(top);

      const meta = el(
        "div",
        "cow-meta",
        c.state === "lost"
          ? "Wandered into the sea-mist"
          : `Brush ${Math.round(c.groomed * 100)}% · Friendly ${Math.round(Math.min(100, c.friendliness + c.inheritedBonus))}% · Hunger ${Math.round(c.hunger)}%`,
      );
      row.append(meta);

      if (expanded && c.state !== "lost") {
        const quirkText =
          def.parents.length > 0
            ? `${def.quirkTitle} · Pedigree x${c.lineageMultiplier.toFixed(2)} (+${c.inheritedBonus} inherited)`
            : `${def.quirkTitle} — ${def.quirkNote}`;
        row.append(el("div", "cow-quirk", quirkText));
      }
      return row;
    };

    const g1Wrap = el("div", "gen-group");
    if (expanded) g1Wrap.append(el("div", "gen-label", "GEN 1 FOUNDERS (Mairi × Torquil)"));
    for (const c of gen1) g1Wrap.append(buildRow(c));

    const g2Wrap = el("div", "gen-group");
    if (expanded) g2Wrap.append(el("div", "gen-label", "GEN 2 CALVES (Inherit Parent Grooming)"));
    for (const c of gen2) g2Wrap.append(buildRow(c));

    this.lineageBody.append(g1Wrap, g2Wrap);
  }

  private renderOverlay(state: HudState): void {
    const { sim } = state;
    this.card.textContent = "";

    if (state.screen === "title") {
      this.card.append(el("div", "card-kicker", "OPEN GAME STUDIO · SEASIDE FAIR COASTAL CONTEST"));
      this.card.append(el("h1", "card-title", "HIGHLAND FURY"));
      this.card.append(
        el(
          "p",
          "card-lead",
          "Brush tangled hair out of your shaggy horned Highland cows' eyes to grow their friendliness and cross-generation lineage value. Plant golden seed pods on mower-scarred coastal turf, unleash Highland Rage Charges, lure Rival Bull Barnacle into weathered-tin mowers, and escort your herd through the North Gate before high tide.",
        ),
      );

      const grid = el("div", "controls-grid");
      const items: readonly [string, string][] = [
        ["WASD + Mouse", "First-person walk & look"],
        ["B / Right-Click", "Brush cow eye-fringe (+value & lineage)"],
        ["E", "Feed kelp/hay or plant golden seed pod"],
        ["Space", "Dodge-dash (near-miss builds Anger)"],
        ["F / Left-Click", "Highland Rage Charge (blasts mowers; drops seeds)"],
        ["Q · Shift · L", "Bellow lure · Calm focus · Pedigree panel"],
      ];
      for (const [k, v] of items) {
        const cell = el("div", "ctrl-cell");
        cell.append(el("kbd", "ctrl-key", k), el("span", "ctrl-desc", v));
        grid.append(cell);
      }
      this.card.append(grid);

      if (state.bestScore > 0) {
        this.card.append(
          el("div", "best-line", `Best Seaside Fair Herd Value: £${state.bestFairValue} · Best Total Score: ${state.bestScore}`),
        );
      }

      const row = el("div", "btn-row");
      const playBtn = el("button", "btn-primary", "Play Dawn Intro");
      playBtn.type = "button";
      playBtn.addEventListener("click", this.callbacks.onPlay);

      const beachBtn = el("button", "btn-secondary", "Jump to Beach Pasture");
      beachBtn.type = "button";
      beachBtn.addEventListener("click", () => {
        this.callbacks.onPlay();
        this.callbacks.onSkipIntro();
      });

      row.append(playBtn, beachBtn);
      this.card.append(row);
      return;
    }

    if (state.screen === "paused") {
      this.card.append(el("div", "card-kicker", "PAUSED"));
      this.card.append(el("h2", "card-title", "Catch Your Breath"));
      this.card.append(
        el("p", "card-lead", "The sea-mist waits. Resume to continue grooming your Highland lineage and defending the pasture."),
      );
      const row = el("div", "btn-row");
      const resumeBtn = el("button", "btn-primary", "Resume [P / Esc]");
      resumeBtn.type = "button";
      resumeBtn.addEventListener("click", this.callbacks.onResume);
      const restartBtn = el("button", "btn-secondary", "Restart [R]");
      restartBtn.type = "button";
      restartBtn.addEventListener("click", this.callbacks.onRestart);
      row.append(resumeBtn, restartBtn);
      this.card.append(row);
      return;
    }

    // End card (Win or Lose)
    const won = sim.over === "win";
    this.card.append(el("div", "card-kicker", won ? "SEASIDE FAIR CHAMPION" : "ROUND ENDED"));
    const heading = won ? "GOLDEN BELL CLAIMED!" : LOSE_COPY[sim.loseReason ?? "pasture"].title;
    const body = won
      ? `Your brushed Highland herd marched into the Fair Truck with £${sim.herdFairValue} lineage value (beating Rival Jed & Mae's £${sim.rivalScore}) and a restored coastal meadow!`
      : LOSE_COPY[sim.loseReason ?? "pasture"].body;
    this.card.append(el("h2", `card-title ${won ? "win-title" : "lose-title"}`, heading));
    this.card.append(el("p", "card-lead", body));

    const stats = el("div", "end-stats");
    const pairs: readonly [string, string][] = [
      ["Herd Fair Value", `£${sim.herdFairValue} (Rivals £${sim.rivalScore})`],
      ["Total Score", `${sim.score}`],
      ["Meadow Restored", `${sim.patchesRestored}/${RULES.patchesGoal} patches`],
      ["Brushes / Feeds", `${sim.totalBrushes} brushes · ${sim.totalFeeds} feeds`],
      ["Mowers / Lures", `${sim.mowersBonked} bonked · ${sim.rivalCrashes} Barnacle crashes`],
      ["Central Pasture", `${Math.round(sim.centralHp)}%`],
    ];
    for (const [label, val] of pairs) {
      const box = el("div", "end-stat");
      box.append(el("span", "stat-label", label), el("strong", "stat-val", val));
      stats.append(box);
    }
    this.card.append(stats);

    const row = el("div", "btn-row");
    const againBtn = el("button", "btn-primary", "Play Again [R]");
    againBtn.type = "button";
    againBtn.addEventListener("click", this.callbacks.onRestart);
    row.append(againBtn);
    this.card.append(row);
  }
}
