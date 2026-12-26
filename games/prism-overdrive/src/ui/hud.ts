import type { Beat } from "../content/beat.ts";
import { DIMENSIONS, HOME, LAWS, PORTALS } from "../content/dimensions.ts";
import { STAGES, type Tour } from "../content/tour.ts";
import { MIND, OVERDRIVE, TIERS } from "../content/tuning.ts";
import type { Race } from "../game/race.ts";
import { clock, el, fit, ordinal, put } from "./dom.ts";
import { LoopMeter } from "./looper.ts";
import { Minimap } from "./minimap.ts";

/** Hints for a first drive, each shown until it has been done once. */
const HINTS = [
  { id: "drift", text: "Hold Space in a bend to drift. Let go to boost.", when: (r: Race) => r.time > 5 && Math.abs(r.world.track.sample(r.world.track.bend, r.player.s + 40)) > 0.004 && r.player.ahead > 40 },
  { id: "overdrive", text: "The gauge is ready. Press Shift for Prism Overdrive.", when: (r: Race) => r.player.gauge >= OVERDRIVE.need && r.time > 14 && r.player.overdrive <= 0 },
  { id: "mind", text: "Press Q to hurl a rival off-track, E to open a portal, F to shoot.", when: (r: Race) => r.time > 20 && r.sys.psyche.psi >= MIND.push.cost && (r.sys.psyche.locks.push !== null || r.sys.psyche.locks.missile !== null) },
  { id: "loop", text: "Accelerate, brake and boost on the beat. A good loop fills the gauge.", when: (r: Race) => r.time > 28 && r.player.overdrive <= 0 },
] as const;

/** A drop this strong gets a word of its own. */
const BIG = 0.65;

/** Everything drawn over the race. The middle of the picture stays empty, apart from short words above the road. */
export class Hud {
  readonly root: HTMLElement;
  private readonly race: Race;
  private readonly tour: () => Tour | null;
  private readonly map: Minimap;
  private readonly loop: LoopMeter;
  private readonly place = el("strong", {});
  private readonly nth = el("sup", {});
  private readonly field = el("span", {});
  private readonly lap = el("span", { class: "lap" });
  private readonly time = el("span", { class: "time" });
  private readonly best = el("span", { class: "best" });
  private readonly stage = el("span", { class: "stage" });
  private readonly law = el("p", { class: "law" });
  private readonly alert = el("p", { class: "alert", role: "alert" });
  private readonly psiFill = el("i", {});
  private readonly psiText = el("span", {});
  private readonly speed = el("strong", {});
  private readonly dial = el("canvas", { class: "dial", role: "img", "aria-label": "Drift charge and Overdrive gauge" });
  private readonly bars = el("canvas", { class: "bars", role: "img", "aria-label": "Music spectrum" });
  private readonly bpm = el("span", {});
  private readonly word = el("p", { class: "word", role: "status" });
  private readonly count = el("p", { class: "count" });
  private readonly hint = el("p", { class: "hint" });
  private readonly off: (() => void)[];
  private readonly done: Set<string>;
  private left = 0;
  /** Said once the words before it have gone. */
  private next = "";
  private big = 0;

  /** `known` holds the hints that have been learned. `record` is the lap to beat. */
  constructor(race: Race, record: number | null, known: Set<string>, sketch: HTMLElement | null, tour: () => Tour | null = () => null) {
    this.race = race;
    this.tour = tour;
    this.done = known;
    this.map = new Minimap(race.world.track);
    this.loop = new LoopMeter(race.sys.looping);
    put(this.field, `/${race.crafts.length}`);
    if (record !== null) put(this.best, `Best ${clock(record)}`);
    this.root = el(
      "div",
      { class: "hud", "data-page": "race" },
      el("div", { class: "rank" }, el("p", {}, this.place, this.nth, this.field), this.lap, this.time, this.best, this.stage),
      this.map.canvas,
      this.law,
      this.alert,
      el("div", { class: "beat" }, this.bars, this.bpm),
      this.loop.root,
      el("div", { class: "mind" }, el("span", { class: "bar" }, this.psiFill), this.psiText),
      el("div", { class: "drive" }, this.dial, el("p", {}, this.speed, el("span", {}, "km/h"))),
      this.count,
      this.word,
      this.hint,
      sketch && el("div", { class: "sketch" }, sketch),
    );
    const { bus, player } = race;
    this.off = [
      bus.on("count", ({ left }) => this.shout(String(left), 0.9)),
      bus.on("go", () => this.shout("Go", 0.8)),
      bus.on("release", ({ craft, tier }) => {
        if (craft !== player) return;
        this.done.add("drift");
        this.say(`${TIERS[tier - 1]!.name} boost`);
      }),
      bus.on("overdrive", ({ craft, on }) => {
        if (craft !== player || !on) return;
        this.done.add("overdrive");
        this.say("Prism Overdrive", 1.6);
      }),
      bus.on("drop", ({ strength }) => strength >= BIG && this.say("Ultra-bass drop", 1.8)),
      bus.on("rift", ({ on }) => on && this.say("Fractal Rift", 1.6)),
      bus.on("dimension", ({ id }) => this.say(DIMENSIONS[id].name, 1.4)),
      bus.on("follow", ({ law }) => this.say(`${LAWS[law].name} — ${LAWS[law].line}`, 2.4)),
      bus.on("split", ({ on }) => on && this.say("Kaleidoscope split", 1.5)),
      bus.on("push", () => this.done.add("mind")),
      bus.on("missile", () => this.done.add("mind")),
      bus.on("hurled", ({ craft }) => this.say(`${craft.name} hurled off-track`, 1.4)),
      bus.on("portal", ({ kind, target }) => this.say(`${target.name} sent to ${PORTALS[kind].name}`, 1.7)),
      bus.on("fizzle", ({ why }) =>
        this.say(
          why === "angry"
            ? "Enraged — defend with Kinetic (F)"
            : why === "tired"
              ? "Low mind energy"
              : why === "locked"
                ? "Portal missile locked"
                : "No rival in sight",
          1.3,
        ),
      ),
      bus.on("parry", () => this.say("Dart shot down", 0.9)),
      bus.on("calm", ({ craft, how }) => this.say(`${craft.name} calmed (${how})`, 1.4)),
      bus.on("hurt", ({ craft }) => craft === player && this.say("Hit by wrath dart", 1.2)),
      bus.on("stage", ({ index, stage }) => this.say(`Stage ${index + 1} · ${stage.name}`, 2.2)),
      bus.on("ring", ({ craft }) => craft === player && this.say("Warp")),
      bus.on("draft", ({ craft, on }) => craft === player && on && this.say("Slipstream", 0.9)),
      bus.on("land", ({ craft, clean, rolls }) => craft === player && (rolls > 0 || clean) && craft.airTime > 0.5 && this.say(rolls > 0 ? (rolls > 1 ? `${rolls} rolls` : "Barrel roll") : "Clean landing")),
      bus.on("lap", ({ craft, lap, time, best }) => {
        if (craft !== player) return;
        this.say(`${best ? "Best lap" : "Lap"} ${clock(time)}`, 2.4);
        if (best && (record === null || time < record)) put(this.best, `Best ${clock(time)}`);
        if (lap === race.laps - 1) this.next = "Last lap";
      }),
    ];
  }

  private shout(text: string, seconds: number): void {
    this.count.textContent = text;
    // Removing and adding the class again restarts its animation.
    this.count.classList.remove("on");
    void this.count.offsetWidth;
    this.count.classList.add("on");
    this.big = seconds;
  }

  say(text: string, seconds = 1.2): void {
    if (text === this.next) this.next = "";
    this.word.textContent = text;
    this.word.classList.add("on");
    this.left = seconds;
  }

  update(dt: number, beat: Beat, bpm: number, colours: { line: string; tier: string; gauge: string }): void {
    const { race } = this;
    const { player, course } = race;
    this.left -= dt;
    this.big -= dt;
    if (this.left <= 0 && this.next) this.say(this.next, 1.8);
    else if (this.left <= 0) this.word.classList.remove("on");
    if (this.big <= 0) this.count.classList.remove("on");
    put(this.place, String(player.place));
    put(this.nth, ordinal(player.place));
    put(this.lap, `Lap ${Math.min(race.laps, Math.max(1, player.lap + 1))}/${race.laps}`);
    put(this.time, clock(race.phase === "grid" || player.lap < 0 ? 0 : race.phase === "over" ? (player.laps.at(-1) ?? 0) : race.time - player.lapStart));
    put(this.speed, String(Math.round(player.speed * 3.6)));
    put(this.bpm, `${bpm} BPM`);

    // Stage & score readout
    const t = this.tour();
    const earned = race.sys.scoring.purse;
    const pts = (t?.points ?? 0) + earned.points;
    const bonus = (t?.bonus ?? 0) + earned.bonus;
    if (t) {
      const n = Math.min(STAGES.length, t.stage + 1);
      put(this.stage, `Phase ${t.phase + 1} · Stage ${n}/${STAGES.length} · Top ${race.stage.goal} · ${pts} pts${bonus ? ` · ${bonus} bonus` : ""}`);
    } else if (pts > 0) {
      put(this.stage, `${pts} pts${bonus ? ` · ${bonus} bonus` : ""}`);
    } else {
      put(this.stage, "");
    }

    // Active rift dimension / mechanical law badge
    const stretch = course.open ? course.stretchAt(player.pose.run) : null;
    if (stretch) {
      const dim = DIMENSIONS[stretch.dimension];
      const lawId = course.lawId(player.pose.run);
      const l = LAWS[lawId];
      put(this.law, lawId !== HOME ? `${dim.name} · ${l.name}` : dim.name);
      this.law.classList.add("on");
    } else {
      this.law.classList.remove("on");
    }

    // Readable retaliation warning banner
    const warn = race.sys.wrathing.warning;
    const liveDart = race.sys.wrathing.darts.some((d) => d.live);
    if (warn) {
      const where = warn.pose.run < player.pose.run ? "behind" : "ahead";
      put(this.alert, `${warn.name} returning stronger from ${where} — Press F to defend`);
      this.alert.classList.add("on");
    } else if (liveDart) {
      put(this.alert, "Incoming wrath dart — Shoot (F) or steer clear");
      this.alert.classList.add("on");
    } else {
      this.alert.classList.remove("on");
    }

    // Mind meter & target lock cue
    const { psi, locks } = race.sys.psyche;
    this.psiFill.style.width = `${Math.round(psi * 100)}%`;
    this.psiFill.style.background = psi >= MIND.push.cost ? colours.tier : "#f4ecd866";
    const lock = locks.push ?? locks.missile;
    if (warn || liveDart) put(this.psiText, "F Kinetic defence");
    else if (lock) put(this.psiText, `Q Push${race.perks.missile ? " · E Portal" : ""} -> ${lock.name}`);
    else put(this.psiText, "Mind · F Kinetic");

    const hint = race.phase === "run" ? HINTS.find((h) => !this.done.has(h.id) && h.when(race)) : undefined;
    this.hint.classList.toggle("on", !!hint);
    if (hint) put(this.hint, hint.text);
    this.map.draw(race.crafts, colours.line);
    this.loop.update(colours.line, colours.gauge);
    if (race.sys.looping.gain > 0.01 && race.time > 28) this.done.add("loop");
    this.spectrum(beat, colours.line);
    this.gauge(colours);
  }

  private spectrum(beat: Beat, colour: string): void {
    const g = fit(this.bars);
    const [w, h] = [this.bars.clientWidth, this.bars.clientHeight];
    const step = w / beat.bands.length;
    beat.bands.forEach((v, i) => {
      // Stacked bricks, like the towers beside the road.
      const lit = Math.round(v * 6);
      for (let k = 0; k < 6; k++) {
        g.fillStyle = k < Math.max(1, lit) ? colour : "#f4ecd822";
        g.fillRect(i * step, h - (k + 1) * (h / 6) + 1, step - 2, h / 6 - 2);
      }
    });
  }

  /** Outside, the Overdrive gauge with the mark it has to pass. Inside, one arc for each tier of the drift. */
  private gauge({ tier, gauge }: { tier: string; gauge: string }): void {
    const { player } = this.race;
    const { drift } = player;
    const g = fit(this.dial);
    const [w, h] = [this.dial.clientWidth, this.dial.clientHeight];
    const [cx, cy, r] = [w / 2, h / 2, Math.min(w, h) / 2 - 7];
    const [from, sweep] = [Math.PI * 0.75, Math.PI * 1.5];
    const arc = (radius: number, a: number, b: number, colour: string, width: number) => {
      if (b <= a) return;
      g.beginPath();
      g.arc(cx, cy, radius, from + sweep * a, from + sweep * b);
      g.strokeStyle = colour;
      g.lineWidth = width;
      g.stroke();
    };
    const over = player.overdrive > 0;
    const full = over ? player.overdrive / player.overdriveFull : player.gauge;
    arc(r, 0, 1, "#f4ecd82e", 10);
    arc(r, 0, full, over || player.gauge >= OVERDRIVE.need ? gauge : "#f4ecd8a0", 10);
    // The next few seconds of what the loop is pouring in.
    if (!over) arc(r, full, Math.min(1, full + this.race.sys.looping.gain * 3), tier, 4);
    arc(r, OVERDRIVE.need - 0.004, OVERDRIVE.need + 0.004, "#0d0a14", 12);
    TIERS.forEach((t, i) => {
      const start = i ? TIERS[i - 1]!.charge : 0;
      const share = drift.on ? Math.min(1, Math.max(0, (drift.charge - start) / (t.charge - start))) : 0;
      const [a, b] = [i / 4 + 0.012, (i + 1) / 4 - 0.012];
      arc(r - 13, a, b, "#f4ecd82e", 6);
      arc(r - 13, a, a + (b - a) * share, drift.tier > i && drift.tier >= TIERS.length ? tier : `#${t.colour.toString(16).padStart(6, "0")}`, 6);
    });
  }

  dispose(): void {
    for (const f of this.off) f();
    this.root.remove();
  }
}
