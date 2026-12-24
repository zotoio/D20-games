import { CUES, HURRY, WAKING, seconds, waking } from "../content/intro.ts";
import { button, el, key } from "./dom.ts";

/** Seconds to wait for the first picture before giving up on it. */
const PATIENCE = 14;
const FADE = 0.7;
/** Too little to see, enough to be painted. */
const FAINT = 0.003;

interface Options {
  src: string;
  /** 0 to 1. */
  volume: number;
  /** Someone pressed something, so the page may make sound. */
  pressed: () => void;
  /** Everything is over, or it could not be shown. */
  over: () => void;
}

const words = (name = ""): HTMLElement => el("p", { class: name }, ...["Helios", "Drift"].map((w) => el("span", {}, ...[...w].map((c) => el("b", {}, c)))));

/**
 * The opening film, the title over its last black, and the waking that follows. Its clock is the film's own, so words
 * and eyes keep time with the music even when the picture stalls. Whatever goes wrong, it ends at the menu.
 */
export class Film {
  readonly root: HTMLElement;
  readonly video: HTMLVideoElement;
  private readonly o: Options;
  private readonly gate: HTMLElement;
  private readonly card: HTMLElement;
  private readonly skipper: HTMLButtonElement;
  private readonly moves: Animation[];
  private readonly abort = new AbortController();
  private stage: "loading" | "gate" | "playing" | "waking" = "loading";
  /** Seconds since the eyes began to open. */
  private woke = 0;
  private hurried = false;
  private waited = 0;
  private fading = 0;
  private ended = false;

  constructor(o: Options) {
    this.o = o;
    this.video = el("video", { src: o.src, preload: "auto", playsInline: true, disablePictureInPicture: true, "aria-label": "The opening film" });
    this.video.volume = o.volume;
    this.skipper = button("Skip intro", () => this.press(() => this.skip()), { small: true });
    this.skipper.append(key("Esc"));
    this.gate = el("div", { class: "gate", hidden: true },
      button("Begin", () => this.press(() => void this.play()), { main: true }),
      el("p", {}, "The film has sound."));
    this.card = el("div", { class: "card", hidden: true, role: "img", "aria-label": "Helios Drift" }, el("i", { class: "limb" }), el("div", {}, words(), words("hot")));
    this.root = el("div", { class: "film" }, this.video, this.card, this.gate, this.skipper);
    this.moves = this.animate();
    const s = { signal: this.abort.signal };
    this.video.addEventListener("error", () => this.wake(true), s);
    this.video.addEventListener("ended", () => { this.ended = true; }, s);
    // Before anything else hears the key.
    window.addEventListener("keydown", (e) => this.key(e), { ...s, capture: true });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.video.pause();
      else if (this.stage === "playing" || (this.stage === "waking" && !this.hurried)) void this.video.play().catch(() => undefined);
    }, s);
  }

  /** While true the picture behind is hidden and need not be drawn. */
  get covers(): boolean {
    return this.stage !== "waking";
  }
  /** While true the game keeps its own sounds to itself. */
  get sounding(): boolean {
    return !this.fading;
  }
  get phase(): string {
    return this.stage;
  }

  /** Tries to begin with sound. Most browsers want a press first, and then the page asks for one. */
  async play(): Promise<void> {
    this.gate.hidden = true;
    this.waited = 0;
    try {
      await this.video.play();
      if (this.stage === "waking") return;
      this.stage = "playing";
    } catch (e) {
      if (this.stage === "waking" || (e as DOMException).name === "AbortError") return;
      if ((e as DOMException).name !== "NotAllowedError") {
        this.wake(true);
        return;
      }
      this.stage = "gate";
      this.gate.hidden = false;
      this.gate.querySelector("button")!.focus();
    }
  }

  skip(): void {
    if (this.stage !== "waking") this.wake(true);
    // A second press while the eyes open: enough of this.
    else this.woke = WAKING.blur.at(-1)![0];
    this.fading ||= FADE;
  }

  private press(then: () => void): void {
    this.o.pressed();
    then();
  }

  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.stage === "waking" && waking(this.woke).menu > 0.5) return;
    if (e.code === "Escape" || (e.code === "Space" && this.stage !== "gate")) {
      e.preventDefault();
      if (!e.repeat) this.press(() => this.skip());
    }
  }

  private wake(hurry: boolean): void {
    if (this.stage === "waking") return;
    this.stage = "waking";
    this.hurried = hurry;
    this.woke = hurry ? WAKING.open[1]![0] : 0;
    this.gate.hidden = this.card.hidden = this.skipper.hidden = true;
    this.root.classList.add("waking");
  }

  setVolume(v: number): void {
    if (!this.fading) this.video.volume = v;
    else this.o.volume = v;
  }

  /** Lets the music go, for when the player has already moved on. */
  leave(): void {
    if (this.stage !== "waking") this.wake(true);
    this.woke = WAKING.blur.at(-1)![0];
    this.fading ||= FADE;
  }

  update(dt: number): void {
    const { video } = this;
    const now = video.currentTime;
    if (this.stage === "loading" || (this.stage === "playing" && now === 0)) {
      this.waited += dt;
      if (this.waited > PATIENCE) this.wake(true);
    }
    if (this.stage === "playing") {
      const t = now - seconds(CUES.title);
      // It is laid over the black a moment early, so that the browser has painted it before the beat it lands on.
      this.card.hidden = now < seconds(CUES.black);
      if (!this.card.hidden) for (const a of this.moves) a.currentTime = Math.max(0, t) * 1000;
      if (now >= seconds(CUES.eyes) || this.ended) this.wake(false);
    }
    if (this.stage !== "waking") return;
    this.woke = this.hurried || this.ended ? this.woke + dt * (this.hurried ? HURRY : 1) : Math.max(this.woke, now - seconds(CUES.eyes));
    if (this.fading) {
      this.fading = Math.max(0.0001, this.fading - dt);
      video.volume = this.o.volume * (this.fading / FADE);
      if (this.fading <= 0.0001) video.pause();
    }
    if (waking(this.woke).done && (this.ended || video.paused || video.error)) this.o.over();
  }

  /** What the eyes and the menu should do now. */
  get eyes(): ReturnType<typeof waking> {
    return this.stage === "waking" ? waking(this.woke) : { open: 0, blur: 1, menu: 0, done: false };
  }

  /**
   * The title's movements. They are held still and set by hand from the film's clock. Only opacity and scale change, so
   * nothing has to be painted again, and nothing starts quite invisible, or it would not be painted ahead of time.
   */
  private animate(): Animation[] {
    const { card } = this;
    const o = { duration: seconds(CUES.eyes - CUES.title) * 1000, fill: "both" as const };
    const out = [
      card.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.78 }, { opacity: 0, offset: 0.97 }, { opacity: 0 }], o),
      card.querySelector("div")!.animate([{ transform: "scale(1.09)", offset: 0, easing: "cubic-bezier(0.1, 0.8, 0.2, 1)" }, { transform: "scale(1)", offset: 0.35 }, { transform: "scale(0.985)" }], o),
      card.querySelector(".limb")!.animate([{ opacity: FAINT, transform: "translateY(11vmax) scale(0.86)", offset: 0 }, { opacity: 1, offset: 0.05, easing: "cubic-bezier(0.1, 0.7, 0.2, 1)" }, { opacity: 0.85, transform: "scale(1)", offset: 0.7 }, { opacity: 0.8, transform: "scale(1.01)" }], o),
      // Something hot, cooling to its own colour.
      card.querySelector(".hot")!.animate([{ opacity: 1, offset: 0 }, { opacity: 1, offset: 0.06, easing: "ease-out" }, { opacity: 0.12, offset: 0.5 }, { opacity: 0.06 }], o),
    ];
    // Lit from the middle outwards.
    for (const p of card.querySelectorAll("p")) {
      const letters = [...p.querySelectorAll("b")];
      letters.forEach((b, i) => {
        const late = Math.abs(i - (letters.length - 1) / 2) * 0.008;
        out.push(b.animate([{ opacity: FAINT, offset: 0 }, { opacity: FAINT, offset: late }, { opacity: 1, offset: late + 0.012 }, { opacity: 1 }], o));
      });
    }
    for (const a of out) a.pause();
    return out;
  }

  dispose(): void {
    this.abort.abort();
    for (const a of this.moves) a.cancel();
    this.video.pause();
    this.video.removeAttribute("src");
    this.video.load();
    this.root.remove();
  }
}
