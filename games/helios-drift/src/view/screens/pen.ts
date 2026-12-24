import { css, SIGNAL } from "../../content/palette.ts";

export const MONO = "'Martian Mono', ui-monospace, monospace";
export const SANS = "'Saira Semi Condensed', 'Arial Narrow', sans-serif";
export const ON = css(SIGNAL.instrument);
export const DIM = css(SIGNAL.instrument, 0.42);
export const FAINT = css(SIGNAL.instrument, 0.16);
export const TEXT = css(SIGNAL.text);

interface TextStyle {
  size?: number;
  color?: string;
  align?: CanvasTextAlign;
  mono?: boolean;
  weight?: number;
}

/** A small vocabulary for drawing instruments: every screen aboard is made of these. */
export class Pen {
  readonly canvas: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  readonly w: number;
  readonly h: number;

  constructor(w: number, h: number) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.w = w;
    this.canvas.height = this.h = h;
    this.g = this.canvas.getContext("2d")!;
  }

  clear(title: string, note = "", noteColor = DIM): void {
    const { g, w, h } = this;
    g.globalAlpha = 1;
    g.setLineDash([]);
    g.fillStyle = "#0b0a08";
    g.fillRect(0, 0, w, h);
    g.fillStyle = css(SIGNAL.instrument, 0.13);
    g.fillRect(0, 0, w, 40);
    this.text(title, 16, 28, { size: 22, color: ON, weight: 600 });
    if (note) this.text(note, w - 16, 28, { size: 20, color: noteColor, align: "right", mono: true });
  }

  text(s: string, x: number, y: number, o: TextStyle = {}): void {
    const { g } = this;
    g.font = `${o.weight ?? 500} ${o.size ?? 22}px ${o.mono ? MONO : SANS}`;
    g.fillStyle = o.color ?? TEXT;
    g.textAlign = o.align ?? "left";
    g.fillText(s, x, y);
  }

  /** A label with its value under it. */
  field(label: string, value: string, x: number, y: number, color = TEXT, size = 28): void {
    this.text(label, x, y, { size: 18, color: DIM });
    this.text(value, x, y + size + 2, { size, color, mono: true });
  }

  bar(x: number, y: number, w: number, h: number, share: number, color = ON): void {
    const { g } = this;
    g.fillStyle = FAINT;
    g.fillRect(x, y, w, h);
    g.fillStyle = color;
    g.fillRect(x, y, Math.max(0, Math.min(1, share)) * w, h);
  }

  line(points: readonly (readonly [number, number])[], color = ON, width = 2, dash: readonly number[] = []): void {
    const { g } = this;
    if (points.length < 2) return;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash([...dash]);
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.setLineDash([]);
  }

  ring(x: number, y: number, r: number, color = DIM, width = 2): void {
    const { g } = this;
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }

  dot(x: number, y: number, r: number, color: string): void {
    const { g } = this;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }

  /** A ship's mark, pointing along `angle` with 0 to the right. */
  arrow(x: number, y: number, angle: number, size: number, color: string): void {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(size, 0);
    g.lineTo(-size * 0.7, size * 0.6);
    g.lineTo(-size * 0.35, 0);
    g.lineTo(-size * 0.7, -size * 0.6);
    g.fill();
    g.restore();
  }
}
