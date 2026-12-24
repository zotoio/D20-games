/** Score, clock and the end card. All text goes through `textContent`. */
export class Hud {
  private readonly score = line("score");
  private readonly clock = line("clock");
  private readonly card = line("card");

  constructor(root: HTMLElement) {
    root.replaceChildren(this.score, this.clock, this.card);
    this.show(0, 0);
  }

  show(score: number, left: number): void {
    this.score.textContent = `Score ${score}`;
    this.clock.textContent = `${Math.ceil(left)} s`;
  }

  end(score: number | null): void {
    this.card.hidden = score === null;
    this.card.textContent = score === null ? "" : `You scored ${score}. Press R to play again.`;
  }
}

function line(name: string): HTMLParagraphElement {
  const p = document.createElement("p");
  p.className = name;
  return p;
}
