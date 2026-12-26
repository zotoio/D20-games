import * as THREE from "three";
import { ApplyForce, BatchedRenderer, Bezier, ColorOverLife, ConeEmitter, ConstantColor, ConstantValue, Gradient, IntervalValue, type ParticleEmitter, ParticleSystem, PiecewiseBezier, PointEmitter, RenderMode, SizeOverLife, SphereEmitter, Vector3, Vector4 } from "three.quarks";
import { Bin, type Frame, type Part } from "../kit.ts";

/** Copies of each burst, so that several can be in the air at once. */
const POOL = 6;

/** A soft round spark, drawn once. */
function dot(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)");
  r.addColorStop(0.25, "rgba(255,255,255,.75)");
  r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const fade = () => new ColorOverLife(
    new Gradient(
      [
        [new Vector3(1, 1, 1), 0],
        [new Vector3(0.1, 0.1, 0.1), 1],
      ],
      [
        [1, 0],
        [0, 1],
      ],
    ),
  );
const shrink = () => new SizeOverLife(new PiecewiseBezier([[new Bezier(1, 0.8, 0.4, 0), 0]]));

/** What can burst. */
const BURSTS = {
  /** A craft along a wall. */
  scrape: { count: 14, life: [0.15, 0.5], speed: [8, 34], size: [0.05, 0.14], stretch: 0.05, gravity: 30, shape: () => new ConeEmitter({ radius: 0.2, angle: 0.9 }) },
  /** A crystal or a pane gives way. */
  shatter: { count: 46, life: [0.35, 1.1], speed: [6, 40], size: [0.08, 0.26], stretch: 0.035, gravity: 16, shape: () => new SphereEmitter({ radius: 0.8 }) },
  /** A drift is let go, or a pad or ring takes hold. */
  boost: { count: 30, life: [0.2, 0.6], speed: [10, 46], size: [0.08, 0.2], stretch: 0.06, gravity: 0, shape: () => new ConeEmitter({ radius: 0.5, angle: 0.5 }) },
} as const;
export type Burst = keyof typeof BURSTS;

/** Particles from three.quarks: embers from each drift and thruster, and bursts from a pool. All share one texture and two draw calls. */
export class Sparks implements Part {
  readonly object = new THREE.Group();
  private readonly bin = new Bin();
  private readonly batch = new BatchedRenderer();
  private readonly pool: Record<string, { list: ParticleSystem[]; next: number; count: number }> = {};
  private readonly embers: ParticleSystem[] = [];
  private amount = 1;

  constructor(craft: number) {
    const map = this.bin.keep(dot());
    const material = this.bin.keep(new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.object.add(this.batch);
    for (const [name, b] of Object.entries(BURSTS)) {
      const list = Array.from({ length: POOL }, () => {
        const s = new ParticleSystem({
          duration: 1,
          looping: false,
          worldSpace: true,
          material,
          renderMode: RenderMode.StretchedBillBoard,
          rendererEmitterSettings: { speedFactor: b.stretch, lengthFactor: 0 },
          startLife: new IntervalValue(b.life[0], b.life[1]),
          startSpeed: new IntervalValue(b.speed[0], b.speed[1]),
          startSize: new IntervalValue(b.size[0], b.size[1]),
          startColor: new ConstantColor(new Vector4(1, 1, 1, 1)),
          emissionOverTime: new ConstantValue(0),
          emissionBursts: [{ time: 0, count: new ConstantValue(b.count), cycle: 1, interval: 1, probability: 1 }],
          shape: b.shape(),
          behaviors: [fade(), shrink(), new ApplyForce(new Vector3(0, -1, 0), new ConstantValue(b.gravity))],
          renderOrder: 34,
        });
        this.add(s);
        s.pause();
        return s;
      });
      this.pool[name] = { list, next: 0, count: b.count };
    }
    for (let i = 0; i < craft; i++) {
      const s = new ParticleSystem({
        duration: 1,
        looping: true,
        worldSpace: true,
        material,
        renderMode: RenderMode.StretchedBillBoard,
        rendererEmitterSettings: { speedFactor: 0.045, lengthFactor: 0 },
        startLife: new IntervalValue(0.18, 0.5),
        startSpeed: new IntervalValue(3, 14),
        startSize: new IntervalValue(0.05, 0.16),
        startColor: new ConstantColor(new Vector4(1, 1, 1, 1)),
        emissionOverTime: new ConstantValue(0),
        emissionOverDistance: new ConstantValue(0),
        shape: new PointEmitter(),
        behaviors: [fade(), shrink()],
        renderOrder: 34,
      });
      this.add(s);
      this.embers.push(s);
    }
  }

  private add(s: ParticleSystem): void {
    this.batch.addSystem(s);
    this.object.add(s.emitter);
  }

  burst(kind: Burst, at: THREE.Vector3, along: THREE.Vector3, colour: THREE.Color): void {
    const p = this.pool[kind]!;
    const s = p.list[p.next++ % POOL]!;
    aim(s.emitter, at, along);
    s.startColor = new ConstantColor(new Vector4(colour.r * 4, colour.g * 4, colour.b * 4, 1));
    s.emissionBursts[0]!.count = new ConstantValue(Math.round(p.count * this.amount));
    s.restart();
    s.play();
  }

  /** Embers behind craft `i`, so many for each metre it covers. */
  trail(i: number, at: THREE.Vector3, along: THREE.Vector3, colour: THREE.Color, each: number): void {
    const s = this.embers[i];
    if (!s) return;
    aim(s.emitter, at, along);
    (s.emissionOverDistance as ConstantValue).value = each * this.amount;
    const c = (s.startColor as ConstantColor).color;
    c.set(colour.r * 3, colour.g * 3, colour.b * 3, 1);
  }

  update({ dt, levels }: Frame): void {
    this.amount = levels.particles;
    this.object.updateMatrixWorld(true);
    this.batch.update(Math.min(dt, 0.05));
  }

  dispose(): void {
    for (const s of [...this.embers, ...Object.values(this.pool).flatMap((p) => p.list)]) s.dispose();
    for (const b of this.batch.batches) b.dispose();
    this.bin.empty();
  }
}

const AHEAD = new THREE.Vector3(0, 0, 1);
function aim(e: ParticleEmitter, at: THREE.Vector3, along: THREE.Vector3): void {
  e.position.copy(at);
  e.quaternion.setFromUnitVectors(AHEAD, along);
}
