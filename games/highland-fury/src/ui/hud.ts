import { coatGradeOf, COWS } from "../content/cows.ts";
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
  /** Optional zoto-rendered intro MP4 URL when declared in `public/assets/manifest.json`. */
  readonly introVideoUrl: string | null;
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
 * Clean, textContent-only DOM HUD, Gen 1->2->3 Highland Lineage Panel,
 * optional Intro Film modal, and Seaside Fair Golden Bell Award Ceremony screen.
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
  private readonly lineagePerkBanner: HTMLElement;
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
  private watchingIntroVideo = false;
  private readonly callbacks: HudCallbacks;

  constructor(container: HTMLElement, callbacks: HudCallbacks) {
    this.root = container;
    this.callbacks = callbacks;
    this.root.textContent = "";

    // Top telemetry strip
    this.topBar = el("header", "hud-top");
    const leftGroup = el("div", "hud-group");
    const rightGroup = el("div", "hud-group");

    const mkStat = (label: string): { box: HTMLElement; val: HTMLElement } => {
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

    // Gen 1 -> Gen 2 -> Gen 3 Highland Lineage & Pedigree Panel
    this.lineagePanel = el("aside", "lineage-panel");
    const lHeader = el("div", "lineage-head");
    lHeader.append(el("span", "lineage-kicker", "HIGHLAND LINEAGE · G1 → G2 → G3"));
    lHeader.append(el("span", "lineage-hint", "[L] expand tree · Brush [B] for cascading pedigree"));
    this.lineagePerkBanner = el("div", "lineage-perks");
    this.lineageBody = el("div", "lineage-body");
    this.lineagePanel.append(lHeader, this.lineagePerkBanner, this.lineageBody);

    // Center crosshair & contextual action prompt
    this.crosshair = el("div", "crosshair");
    this.promptPill = el("div", "prompt-pill");
    this.toastEl = el("div", "toast-pill");
    this.carryStrip = el("div", "carry-strip");

    // Modal overlay (Title / Intro Film / Pause / Golden Bell Ceremony / Lose)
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
  }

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

    // Render Gen 1 -> Gen 2 -> Gen 3 Highland Lineage & Pedigree panel
    this.lineagePanel.classList.toggle("expanded", state.showLineage);
    this.renderLineage(sim, state.showLineage);

    // Carried items & controls footer
    const foodLabels =
      sim.player.carryingFood.length > 0
        ? sim.player.carryingFood.map((k) => FOODS[k].label).join(" · ")
        : "Empty";
    const calmTag = sim.player.calm
      ? sim.activeCalmRadiusBonus > 0
        ? ` · CALM AURA (+${sim.activeCalmRadiusBonus.toFixed(1)}m)`
        : " · CALM FOCUS"
      : "";
    const lookHint = state.pointerLocked ? "" : " · Click view to look";
    this.carryStrip.textContent = `Forage (${sim.player.carryingFood.length}/${RULES.maxCarryFood}): ${foodLabels}   |   Golden Seeds: ${sim.player.carryingSeeds}/${RULES.maxCarrySeeds}${calmTag}${lookHint}`;

    // Context prompt
    const prompt = sim.getContextPrompt();
    this.promptPill.hidden = !playing || !prompt.label;
    this.promptPill.textContent = prompt.label;

    // Toast notification
    this.toastEl.hidden = !playing || !state.toastText;
    this.toastEl.textContent = state.toastText;

    // Modal overlay rendering (rebuilt only when key changes so buttons stay responsive)
    const overlayKey = `${state.screen}:${sim.over ?? ""}:${sim.loseReason ?? ""}:${state.bestFairValue}:${state.bestScore}:${state.reducedMotion}:${state.introVideoUrl ?? ""}:${this.watchingIntroVideo}`;
    this.overlay.hidden = playing;
    if (!playing && overlayKey !== this.lastOverlayKey) {
      this.lastOverlayKey = overlayKey;
      this.renderOverlay(state);
    }
  }

  private renderLineage(sim: HighlandFurySim, expanded: boolean): void {
    this.lineageBody.textContent = "";

    this.lineagePerkBanner.hidden = !expanded && sim.activeCalmRadiusBonus <= 0;
    this.lineagePerkBanner.textContent =
      sim.activeCalmRadiusBonus > 0
        ? `Active Lineage Aura: +${sim.activeCalmRadiusBonus.toFixed(2)}m Calm pickup & cooling`
        : "Brush cows to >=45% to unlock Calm aura & G1→G2→G3 Fair multipliers";

    const buildRow = (c: (typeof sim.cows)[number]): HTMLElement => {
      const def = COWS[c.kind];
      const row = el("div", `cow-row gen-${def.generation} ${c.state === "lost" ? "cow-lost" : ""}`);

      const top = el("div", "cow-row-top");
      const nameWrap = el("span", "cow-name");
      if (expanded && def.generation > 1) {
        nameWrap.append(el("span", "tree-branch", def.generation === 3 ? "  └─ " : "└─ "));
      }
      const swatch = el("span", "coat-dot");
      swatch.style.backgroundColor = `#${def.coatHex.toString(16).padStart(6, "0")}`;
      nameWrap.append(swatch, document.createTextNode(def.name));
      const badge = el("span", "gen-badge", `G${def.generation}`);
      const val = el("strong", "cow-val", c.state === "lost" ? "LOST" : `£${c.fairValue}`);
      top.append(nameWrap, badge, val);
      row.append(top);

      const grade = coatGradeOf(c.groomed);
      const meta = el(
        "div",
        "cow-meta",
        c.state === "lost"
          ? "Wandered into the sea-mist"
          : `${grade} ${Math.round(c.groomed * 100)}% · Friendly ${Math.round(Math.min(100, c.friendliness + c.inheritedBonus))}% · Hunger ${Math.round(c.hunger)}%`,
      );
      row.append(meta);

      if (expanded && c.state !== "lost") {
        const pedigreeNote =
          def.parents.length > 0
            ? `Pedigree x${c.lineageMultiplier.toFixed(2)} (+${c.inheritedBonus} inherited) · ${def.perkSummary}`
            : def.perkSummary;
        row.append(el("div", "cow-quirk", `${def.quirkTitle} — ${pedigreeNote}`));
      }
      return row;
    };

    const groups: readonly [1 | 2 | 3, string][] = [
      [1, "GEN 1 FOUNDERS (Mairi × Torquil)"],
      [2, "GEN 2 CALVES (Bramble · Peatling)"],
      [3, "GEN 3 GRAND-CALF (Wool-Titan Lineage)"],
    ];

    for (const [gen, heading] of groups) {
      const members = sim.cows.filter((c) => COWS[c.kind].generation === gen);
      if (members.length === 0) continue;
      const wrap = el("div", "gen-group");
      if (expanded) wrap.append(el("div", "gen-label", heading));
      for (const c of members) wrap.append(buildRow(c));
      this.lineageBody.append(wrap);
    }
  }

  private renderOverlay(state: HudState): void {
    const { sim } = state;
    this.card.textContent = "";
    this.card.classList.toggle("card-wide", state.screen === "over" && sim.over === "win");

    if (state.screen === "title") {
      if (this.watchingIntroVideo && state.introVideoUrl) {
        this.card.append(el("div", "card-kicker", "HIGHLAND FURY · INTRO FILM"));
        this.card.append(el("h2", "card-title", "Dawn on the Wool-Felt Coast"));
        const video = document.createElement("video");
        video.className = "intro-video";
        video.controls = true;
        video.playsInline = true;
        video.autoplay = true;
        video.src = state.introVideoUrl;
        video.addEventListener("ended", () => {
          this.watchingIntroVideo = false;
          this.callbacks.onPlay();
        });
        this.card.append(video);
        const row = el("div", "btn-row");
        const skipBtn = el("button", "btn-primary", "Enter Coastal Croft");
        skipBtn.type = "button";
        skipBtn.addEventListener("click", () => {
          this.watchingIntroVideo = false;
          this.callbacks.onPlay();
        });
        const backBtn = el("button", "btn-secondary", "Back to Title");
        backBtn.type = "button";
        backBtn.addEventListener("click", () => {
          this.watchingIntroVideo = false;
          this.lastOverlayKey = "";
          this.update(state);
        });
        row.append(skipBtn, backBtn);
        this.card.append(row);
        return;
      }

      this.card.append(el("div", "card-kicker", "OPEN GAME STUDIO · SEASIDE FAIR COASTAL CONTEST"));
      this.card.append(el("h1", "card-title", "HIGHLAND FURY"));
      this.card.append(
        el(
          "p",
          "card-lead",
          "Brush tangled wool out of your shaggy horned Highland cows' eyes to grow their friendliness and cascading Gen 1 → Gen 2 → Gen 3 lineage perks. Restore mower-scarred coastal turf with Golden Seeds, smash weathered-tin mowers with Highland Rage Charges, lure Rival Bull Barnacle, and claim the Seaside Fair Golden Bell before high tide.",
        ),
      );

      const grid = el("div", "controls-grid");
      const items: readonly [string, string][] = [
        ["WASD + Mouse", "First-person walk & look"],
        ["B / Right-Click", "Brush eye-fringe (+coat grade & G1→G3 pedigree)"],
        ["E", "Feed kelp/hay or plant golden seed pod"],
        ["Space", "Dodge-dash (near-miss builds Anger)"],
        ["F / Left-Click", "Highland Rage Charge (blasts mowers; drops seeds)"],
        ["Q · Shift · L", "Bellow lure · Calm aura · Lineage tree"],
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

      if (state.introVideoUrl) {
        const filmBtn = el("button", "btn-secondary", "Watch Intro Film");
        filmBtn.type = "button";
        filmBtn.addEventListener("click", () => {
          this.watchingIntroVideo = true;
          this.lastOverlayKey = "";
          this.update(state);
        });
        row.append(filmBtn);
      }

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

    // Victory: Seaside Fair Golden Bell Award Ceremony!
    const won = sim.over === "win";
    if (won) {
      this.renderAwardCeremony(sim);
      return;
    }

    // Defeat Card
    this.card.append(el("div", "card-kicker", "ROUND ENDED"));
    const copy = LOSE_COPY[sim.loseReason ?? "pasture"];
    this.card.append(el("h2", "card-title lose-title", copy.title));
    this.card.append(el("p", "card-lead", copy.body));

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

  private renderAwardCeremony(sim: HighlandFurySim): void {
    this.card.append(el("div", "card-kicker", "SEASIDE FAIR · GOLDEN BELL AWARD CEREMONY"));
    this.card.append(el("h2", "card-title win-title", "GOLDEN BELL CHAMPION!"));
    this.card.append(
      el(
        "p",
        "card-lead",
        `Your wool-felt Highland lineage marched into the Fair Truck with £${sim.herdFairValue} judged worth (beating Jed & Mae's £${sim.rivalScore}), ${sim.patchesRestored}/${RULES.patchesGoal} restored coastal patches, and ${sim.mowersBonked} weathered-tin mowers smashed!`,
      ),
    );

    // Top-level trophy metrics
    const stats = el("div", "end-stats end-stats-three");
    const pairs: readonly [string, string][] = [
      ["Herd Fair Value", `£${sim.herdFairValue}`],
      ["Total Fair Score", `${sim.score}`],
      ["Rival Margin", `+£${sim.herdFairValue - sim.rivalScore}`],
      ["Mowers Smashed", `${sim.mowersBonked} (${sim.rivalCrashes} Barnacle lures)`],
      ["Grooming & Forage", `${sim.totalBrushes} brushes · ${sim.totalFeeds} feeds`],
      ["Tide Margin", `${Math.ceil(sim.tideRemainingSec)}s · ${Math.round(sim.centralHp)}% pasture`],
    ];
    for (const [label, val] of pairs) {
      const box = el("div", "end-stat");
      box.append(el("span", "stat-label", label), el("strong", "stat-val", val));
      stats.append(box);
    }
    this.card.append(stats);

    // Per-cow Seaside Fair Judging Ledger (Gen 1 -> Gen 2 -> Gen 3)
    const ledger = el("div", "ceremony-ledger");
    ledger.append(el("div", "ceremony-head", "HERD PEDIGREE & COAT-GRADE JUDGING LEDGER"));
    for (const c of sim.cows) {
      const def = COWS[c.kind];
      const row = el("div", `ceremony-row ${c.state === "lost" ? "cow-lost" : ""}`);
      const left = el("div", "ceremony-cow");
      const dot = el("span", "coat-dot");
      dot.style.backgroundColor = `#${def.coatHex.toString(16).padStart(6, "0")}`;
      left.append(
        dot,
        el("strong", "", `${def.name}`),
        el("span", "gen-badge", `G${def.generation}`),
        el("span", "ceremony-trait", def.quirkTitle),
      );
      const mid = el(
        "span",
        "ceremony-grade",
        c.state === "lost"
          ? "Missed Ferry"
          : `${coatGradeOf(c.groomed)} (${Math.round(c.groomed * 100)}%) · Pedigree x${c.lineageMultiplier.toFixed(2)}`,
      );
      const right = el("strong", "cow-val", c.state === "lost" ? "£0" : `£${c.fairValue}`);
      row.append(left, mid, right);
      ledger.append(row);
    }
    this.card.append(ledger);

    const row = el("div", "btn-row");
    const againBtn = el("button", "btn-primary", "Defend the Title [R]");
    againBtn.type = "button";
    againBtn.addEventListener("click", this.callbacks.onRestart);
    row.append(againBtn);
    this.card.append(row);
  }
}
