import * as THREE from "three";
import type { Game } from "../../game/game.ts";
import type { ScreenKind } from "../../render/models/fixtures/types.ts";
import { flight, systems, tactical } from "./helm.ts";
import { nav } from "./nav.ts";
import { Pen } from "./pen.ts";
import { cargo, cryo, power, refine, scan } from "./work.ts";

const DRAW: Readonly<Record<ScreenKind, (p: Pen, game: Game) => void>> = { nav, flight, tactical, systems, power, cargo, scan, refine, cryo };
/** Redrawn first, because the pilot is looking at them. */
const HELM: readonly ScreenKind[] = ["nav", "flight", "tactical", "systems"];

/** The displays aboard. One is redrawn each few frames, in turn, so they never cost much at once. */
export class Screens {
  private readonly game: Game;
  private readonly live = new Map<ScreenKind, { pen: Pen; texture: THREE.CanvasTexture; material: THREE.MeshBasicMaterial }>();
  private wait = 0;
  private turn = 0;

  constructor(game: Game) {
    this.game = game;
  }

  material(kind: ScreenKind): THREE.MeshBasicMaterial {
    let s = this.live.get(kind);
    if (!s) {
      const lite = this.game.settings.quality === "mobile" || this.game.settings.quality === "low";
      const pen = new Pen(lite ? 384 : 640, lite ? 240 : 396);
      const texture = new THREE.CanvasTexture(pen.canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = lite ? 1 : 4;
      const material = new THREE.MeshBasicMaterial({ map: texture });
      material.color.setScalar(1.15);
      s = { pen, texture, material };
      this.live.set(kind, s);
      this.draw(kind);
    }
    return s.material;
  }

  private draw(kind: ScreenKind): void {
    const s = this.live.get(kind)!;
    DRAW[kind](s.pen, this.game);
    s.texture.needsUpdate = true;
  }

  update(dt: number, seated: boolean): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    const lite = this.game.settings.quality === "mobile" || this.game.settings.quality === "low";
    this.wait = lite ? 0.12 : 0.045;
    const kinds = seated ? HELM.filter((k) => this.live.has(k)) : [...this.live.keys()];
    const kind = kinds[this.turn++ % kinds.length];
    if (kind) this.draw(kind);
  }

  dispose(): void {
    for (const s of this.live.values()) {
      s.texture.dispose();
      s.material.dispose();
    }
    this.live.clear();
  }
}
