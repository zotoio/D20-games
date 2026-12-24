import { POWERED, SUBSYSTEMS } from "../../content/faults.ts";
import { BODIES } from "../../content/bodies.ts";
import { KEYS } from "../../content/keys.ts";
import { RULES } from "../../content/rules.ts";
import type { GameEvents, Tone } from "../../game/events.ts";
import type { Game } from "../../game/game.ts";
import { shipStats, suitCarry, units } from "../../game/stats.ts";
import type { View } from "../../view/index.ts";
import { span, speed } from "../../view/screens/format.ts";
import type { Stage } from "../../view/stage.ts";
import { el, key } from "../dom.ts";
import { Glass } from "./glass.ts";

const LEGS = { burn: "Burning", coast: "Coasting", flip: "Turning to brake", brake: "Braking", arrived: "Arriving" } as const;
const LASTS: Readonly<Record<Tone, number>> = { info: 5, good: 5, warn: 7, alarm: 9 };

/** Writes text only when it changes, so the page is not laid out again on every frame. */
function put(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}
const show = (e: HTMLElement, on: boolean): void => {
  if (e.hidden === on) e.hidden = !on;
};

class Gauge {
  readonly root: HTMLElement;
  private readonly fill = el("i");
  private readonly value = el("span", { class: "num" });

  constructor(label: string) {
    this.root = el("div", { class: "gauge" }, el("span", { class: "name" }, label), el("span", { class: "meter" }, this.fill), this.value);
  }

  set(share: number, text: string, bad = false): void {
    const w = `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%`;
    if (this.fill.style.width !== w) this.fill.style.width = w;
    put(this.value, text);
    this.root.classList.toggle("bad", bad);
  }
}

/** The words and gauges around the edge of the view. What is drawn over the world itself is in `Glass`. */
export class Hud {
  readonly root: HTMLElement;
  private readonly game: Game;
  private readonly view: View;
  private readonly glass: Glass;
  private readonly off: () => void;
  private readonly guide = el("p", { class: "guide" });
  private readonly task = el("p", { class: "task", role: "status" });
  private readonly notices = el("div", { class: "notices", role: "log", "aria-live": "polite" });
  private readonly prompt = el("div", { class: "prompt" });
  private readonly promptText = el("span");
  private readonly ring = el("i", { class: "work" });
  private readonly lane = el("div", { class: "lane" });
  private readonly laneLeg = el("strong");
  private readonly laneFill = el("i");
  private readonly laneFacts = el("span", { class: "num" });
  private readonly laneHint = el("span", { class: "hint" });
  private readonly suit: HTMLElement;
  private readonly tool = el("div", { class: "tool" });
  private readonly gauges = { health: new Gauge("Health"), oxygen: new Gauge("Oxygen"), jet: new Gauge("Jets"), load: new Gauge("Load"), exposure: new Gauge("Exposure"), rover: new Gauge("Rover"), hull: new Gauge("Hull"), shield: new Gauge("Shield") };
  private readonly ship: HTMLElement;
  private readonly pips = el("span", { class: "num" });

  constructor(game: Game, stage: Stage, view: View) {
    this.game = game;
    this.view = view;
    this.glass = new Glass(game, stage);
    const g = this.gauges;
    this.suit = el("div", { class: "suit" }, g.health.root, g.oxygen.root, g.jet.root, g.load.root, g.rover.root, g.exposure.root, this.tool);
    this.ship = el("div", { class: "ship" }, g.hull.root, g.shield.root, this.pips);
    this.prompt.append(el("span", { class: "cap" }, key(KEYS.use.show), this.ring), this.promptText);
    this.lane.append(this.laneLeg, el("span", { class: "meter" }, this.laneFill), this.laneFacts, this.laneHint);
    this.root = el("div", { class: "hud" }, this.glass.canvas, el("div", { class: "top" }, this.lane, this.task, this.guide), this.notices, this.prompt, this.suit, this.ship);
    this.off = game.bus.on("notice", (n) => this.notice(n));
  }

  private notice({ text, tone }: GameEvents["notice"]): void {
    const last = this.notices.lastElementChild;
    if (last?.textContent === text) last.remove();
    const line = el("p", { class: tone, "data-left": String(LASTS[tone]) }, text);
    this.notices.append(line);
    while (this.notices.childElementCount > 4) this.notices.firstElementChild!.remove();
  }

  /** `dt` is 0 while a menu holds the game. */
  update(dt: number, hints: boolean): void {
    this.glass.draw();
    for (const n of [...this.notices.children] as HTMLElement[]) {
      const left = Number(n.dataset.left) - dt;
      n.dataset.left = String(left);
      n.classList.toggle("going", left < 0.6);
      if (left <= 0) n.remove();
    }
    const { sys, state, crew } = this.game;
    const asleep = sys.transit.sleeping;
    const line = hints && !asleep && !sys.encounters.current && !sys.transit.halted ? sys.guide.line : null;
    show(this.guide, line !== null);
    if (line) put(this.guide, line);
    const { current } = sys.encounters;
    show(this.task, current !== null);
    if (current) put(this.task, current.run.task);
    const { focus, work } = sys.boarding;
    show(this.prompt, focus !== null);
    if (focus) {
      put(this.promptText, focus.prompt);
      this.ring.style.setProperty("--work", String(work));
    }
    this.crossing();
    show(this.suit, crew.outside);
    if (crew.outside) this.wear();
    const st = shipStats(state);
    const hurt = crew.aboard && !state.docked && !asleep && (this.view.rig.outsideView || sys.damage.quiet < 8 || sys.enemies.hunting > 0);
    show(this.ship, hurt);
    if (!hurt) return;
    this.gauges.hull.set(state.ship.hull / st.hull, String(Math.max(0, Math.ceil(state.ship.hull))), state.ship.hull < st.hull * 0.35);
    this.gauges.shield.set(state.ship.shield / st.shield, String(Math.round(state.ship.shield)), state.ship.shield < 1);
    put(this.pips, POWERED.map((k) => `${SUBSYSTEMS[k].name} ${state.ship.power[k]}`).join("  "));
  }

  private crossing(): void {
    const { sys, state } = this.game;
    const { now } = sys.transit;
    const on = state.voyage !== null && now !== null;
    show(this.lane, on);
    if (!on || !state.voyage || !now) return;
    put(this.laneLeg, `${sys.transit.halted ? "Stopped" : LEGS[now.leg]}, bound for ${BODIES[state.voyage.to].name}`);
    this.laneFill.style.width = `${(now.along * 100).toFixed(1)}%`;
    put(this.laneFacts, `${span(now.remaining)}  ${speed(now.speed)}`);
    const rate = sys.clock.rate >= 3600 ? `${Math.round(sys.clock.rate / 3600)} h each second` : "";
    put(this.laneHint, sys.transit.halted ? `${KEYS.resume.show} to resume` : sys.transit.sleeping ? `${rate}. ${KEYS.cryo.show} to wake` : rate);
  }

  private wear(): void {
    const { sys, state, crew } = this.game;
    const { pilot } = state;
    const g = this.gauges;
    const rover = crew.mode === "rover";
    g.health.set(pilot.health / RULES.suit.health, String(Math.max(0, Math.ceil(pilot.health))), pilot.health < 35);
    const o = Math.max(0, pilot.oxygen);
    g.oxygen.set(o / RULES.suit.oxygen, `${Math.floor(o / 60)}:${String(Math.floor(o % 60)).padStart(2, "0")}`, o < 90);
    show(g.jet.root, crew.mode === "foot");
    g.jet.set(crew.jet / RULES.suit.jet, "");
    const load = rover ? units(state.rover.cargo) : units(pilot.carried);
    const most = rover ? RULES.rover.capacity : suitCarry(state);
    g.load.set(load / most, `${load}/${most}`, load >= most);
    show(g.rover.root, rover);
    g.rover.set(state.rover.health / RULES.rover.health, `${Math.round(Math.abs(sys.rover.speed) * 3.6)} km/h`, state.rover.health < 40);
    const { heat, cold, radiation } = sys.life.feel;
    const worst = Math.max(heat, cold, radiation);
    show(g.exposure.root, worst > 0.03);
    g.exposure.set(worst, worst === heat ? "heat" : worst === cold ? "cold" : "radiation", worst > 0.3);
    show(this.tool, !rover);
    put(this.tool, crew.tool === "cutter" ? `Cutter, beam. ${KEYS.mode.show} for pulse` : `Cutter, pulse. ${KEYS.mode.show} for beam`);
  }

  dispose(): void {
    this.off();
    this.root.remove();
  }
}
