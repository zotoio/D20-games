import { clamp, damp } from "@demos/core";
import * as THREE from "three";
import { type Beat, stillBeat } from "../content/beat.ts";
import { CRAFTS } from "../content/crafts.ts";
import { DIMENSION_IDS, DIMENSIONS } from "../content/dimensions.ts";
import { COMFORT, type ComfortId, type EffectLevels } from "../content/effects.ts";
import { toHex } from "../content/munsell.ts";
import { type Palette, paletteAt } from "../content/palette.ts";
import { SPLIT, TIERS } from "../content/tuning.ts";
import { ghostAt } from "../game/ghost.ts";
import type { Race } from "../game/race.ts";
import { CraftModel } from "../render/craft.ts";
import type { Frame } from "../render/kit.ts";
import type { Rush } from "../render/post.ts";
import type { Scenery } from "../render/scenery.ts";
import type { Stage } from "../render/stage.ts";
import { Rig } from "./cameras.ts";
import { Showing } from "./showing.ts";
import { Standing } from "./stand.ts";

export interface Look {
  levels: EffectLevels;
  comfort: ComfortId;
}

/** Metres round the lens in which no rival is drawn. */
const CLEAR = 6;
const tierColours = TIERS.map((t) => new THREE.Color(t.colour));
const [v, w, size, hue] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
const [m, m2, q] = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Quaternion()];

/** Turns a race into a picture. It reads the race and never changes it. */
export class View {
  readonly scenery: Scenery;
  readonly rig = new Rig();
  readonly standings: readonly Standing[];
  readonly models: readonly CraftModel[];
  palette: Palette;
  readonly rush: Rush = { speed: 0, boost: 0, warp: 0, pulse: 0 };
  private readonly stage: Stage;
  private readonly race: Race;
  private readonly showing: Showing;
  private readonly echoes: THREE.Group[] = [];
  private readonly ghost: { model: CraftModel; at: Standing } | null = null;
  private readonly crews = new THREE.Group();
  private readonly ghostly = new THREE.MeshBasicMaterial({ color: 0x8fd8ff, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending });
  /** The beat as the comfort preset lets it through. */
  private readonly felt = stillBeat();
  private time = 0;
  private aperture = 0;
  private zoomDepth = 0;

  /** `scenery` belongs to the caller, so that a race can be run again without building the world again. */
  constructor(stage: Stage, race: Race, scenery: Scenery) {
    this.stage = stage;
    this.race = race;
    const { crafts, world } = race;
    this.scenery = scenery;
    const { shared } = this.scenery;
    this.palette = paletteAt(world.track.def.zones, 0, 0, world.track.def.lapTurn);
    shared.paint(this.palette);
    this.standings = crafts.map(() => new Standing());
    this.models = crafts.map((c) => new CraftModel(c.def, c.paint, shared, { holo: c.player }));
    this.crews.add(...this.models.map((x) => x.object));
    for (let i = 0; i < SPLIT.most; i++) {
      const echo = this.models[0]!.makeEcho();
      echo.visible = false;
      this.echoes.push(echo);
      this.crews.add(echo);
    }
    if (race.ghost) {
      const def = CRAFTS[race.ghost.craft as keyof typeof CRAFTS];
      const model = new CraftModel(def, def.paint, shared);
      model.object.traverse((o) => {
        if (o instanceof THREE.Mesh) o.material = this.ghostly;
      });
      this.ghost = { model, at: new Standing() };
      this.crews.add(model.object);
    }
    this.scenery.object.add(this.crews);
    this.showing = new Showing(race, this.scenery, this.standings, this.rig);
    stage.enter(this.scenery);
  }

  /** `k` is how far we are between the last step of the rules and the next. */
  frame(k: number, dt: number, heard: Beat, { levels, comfort }: Look): void {
    const { race, scenery, stage, rush } = this;
    const { track } = race.world;
    const { course, player, crafts } = race;
    this.time += dt;
    const beat = this.soften(heard, comfort, dt);
    crafts.forEach((c, i) => {
      const at = this.standings[i]!;
      const model = this.models[i]!;
      at.update(course, c, k);
      const hidden = c.fate?.kind === "swallowed" || c.fate?.kind === "wrecked";
      const angry = c.wrath !== null;
      // A small bob, so that nothing hangs dead still in the air.
      model.object.position.copy(at.pos).addScaledVector(at.up, Math.sin(this.time * 2.6 + i * 2) * 0.035);
      model.object.quaternion.copy(at.quat);
      model.object.scale.setScalar(angry ? 1.12 : 1);
      const push = (c.boost.time > 0 ? 0.5 : 0) + (c.overdrive > 0 ? 0.7 : 0);
      model.heat.value = damp(model.heat.value, race.phase === "grid" ? 0.12 : clamp(0.15 + c.controls.throttle * 0.35 + push + (angry ? 0.5 : 0), 0, 1.4), 8, dt);
      this.driftColour(c.drift.tier, c.drift.on, hue);
      if (angry) {
        const pulse = c.wrath!.mood === "warn" ? 0.75 + 0.45 * Math.sin(this.time * 22) : 0.85 + 0.2 * Math.sin(this.time * 8);
        hue.setRGB(1 * pulse, 0.15 * pulse, 0.06 * pulse);
      } else if (c.overdrive > 0) {
        hue.setHSL((this.time * 0.55 + i * 0.1) % 1, 0.85, 0.55);
      }
      const strong = angry ? 1.35 : c.overdrive > 0 ? 1.1 : c.drift.on ? 0.35 + c.drift.tier * 0.25 : 0;
      const lamp = scenery.road.lamps[i];
      if (lamp) {
        lamp.set(at.pos.x, at.pos.y, at.pos.z, hidden ? 0 : 0.35 + push * 0.5 + strong * 0.6);
        scenery.road.lampColours[i]!.setHex(c.paint.glow).lerp(hue, strong ? 0.8 : 0);
      }
      model.charge.value.lerp(hue.multiplyScalar(strong), 1 - Math.exp(-10 * dt));
      model.spin(dt, c.ahead);
    });
    if (this.ghost) this.haunt(k);

    const share = clamp(player.ahead / 130, 0, 1);
    rush.speed = damp(rush.speed, share, 4, dt);
    rush.boost = damp(rush.boost, player.boost.time > 0 ? 1 : 0, player.boost.time > 0 ? 9 : 3, dt);
    rush.warp = damp(rush.warp, player.overdrive > 0 || course.open ? 1 : player.warp > 0 ? 0.85 : 0, player.overdrive > 0 || player.warp > 0 || course.open ? 6 : 2.2, dt);
    rush.pulse = beat.pulse;

    const dimId = course.stretchAt(player.pose.run)?.dimension ?? DIMENSION_IDS[0];
    const dim = DIMENSIONS[dimId];
    const dimIndex = DIMENSION_IDS.indexOf(dimId);
    const dimShift = course.open ? dim.hue * 360 : 0;
    this.palette = paletteAt(track.def.zones, this.standings[0]!.s / track.length, Math.max(0, player.lap), track.def.lapTurn + dimShift);
    this.rig.update(stage.camera, stage.centre, course, player, this.standings[0]!, levels, comfort, dt);
    // A rival between the lens and the player would hide the road; vanished rivals stay hidden until respawn.
    this.models.forEach((x, i) => {
      if (!i) return;
      const c = crafts[i]!;
      const gone = c.fate?.kind === "swallowed" || c.fate?.kind === "wrecked" || (course.open && Math.abs(c.pose.run - player.pose.run) > 320);
      x.object.visible = !gone && x.object.position.distanceTo(stage.camera.position) > CLEAR;
    });
    this.models[0]!.gauge = this.rig.id !== "orbit";
    this.dash();

    // Kaleidoscope echoes around the player's true hull.
    const p = this.standings[0]!;
    const { echoes, count, spread } = race.sys.splitting;
    this.echoes.forEach((echo, j) => {
      const slot = echoes[j];
      if (!slot || j >= count || spread <= 0.01 || this.rig.id === "hood") {
        echo.visible = false;
        return;
      }
      echo.visible = true;
      echo.position.copy(p.pos).addScaledVector(p.right, slot.x).addScaledVector(p.up, slot.y).addScaledVector(p.ahead, slot.z);
      echo.quaternion.copy(p.quat);
      echo.rotateY(-slot.yaw);
      echo.rotateZ(-slot.roll);
      const rank = (j >> 1) + 1;
      const scale = (0.76 - rank * 0.08) * (0.25 + 0.75 * spread) * (1 + beat.pulse * 0.04);
      echo.scale.setScalar(scale);
    });

    // Rift tear aperture & continuous fractal zoom.
    this.aperture = damp(this.aperture, course.open ? 1.9 : 0, course.open ? 2.4 : 3.2, dt);
    if (!course.open && this.aperture < 0.002) this.aperture = 0;
    scenery.shared.uniforms.uTear.value.set(stage.centre.x, stage.centre.y, this.aperture, 0.04);
    scenery.base.visible = this.aperture < 1.85;
    if (this.aperture > 0.001) {
      const calm = 0.65 + 0.35 * COMFORT[comfort].flash;
      this.zoomDepth += dt * (0.28 + clamp(player.ahead / 160, 0, 1.4) * 0.65) * calm;
      scenery.sky.setZoom(race.world.seed + dimIndex * 131, this.zoomDepth, p.ahead, p.right, p.up, (gen) => ({ fold: dim.fold, hue: dim.hue + gen * 0.11 }));
    }
    scenery.rift.sync(course, player.pose.run, this.time, this.aperture > 0.002);
    scenery.arms.sync(
      course,
      {
        bolts: race.sys.gunning.bolts,
        darts: race.sys.wrathing.darts,
        thoughts: race.sys.psyche.thoughts,
        portals: race.sys.psyche.portals,
      },
      this.time,
    );

    scenery.furniture.sync(
      (i) => race.sys.breaking.targets[i]!.collider !== null,
      (i) => race.sys.breaking.targets[i]!.cracked,
      this.time,
    );
    this.shatter();
    scenery.reeds.gust.set(p.pos.x, p.pos.y, p.pos.z, share);
    scenery.lines.amount = clamp((rush.speed - 0.5) * 1.6 + rush.boost * 0.35 + rush.warp * 0.4, 0, 1) * (this.rig.id === "orbit" ? 0 : 1);
    scenery.lines.speed = player.ahead;
    this.showing.update(dt);

    const f: Frame = { time: this.time, dt, camera: stage.camera, beat, levels };
    scenery.update(f, this.palette);
    stage.draw(f, rush);
  }

  /** A calmer preset loses the pulse first, and then follows the loudness only slowly. */
  private soften(heard: Beat, comfort: ComfortId, dt: number): Beat {
    const { flash } = COMFORT[comfort];
    const { felt } = this;
    const rate = flash > 0.3 ? 60 : 1.2;
    this.scenery.shocks.strength.value = Math.max(0.2, flash);
    felt.pulse = heard.pulse * flash;
    for (const key of ["bass", "mid", "high"] as const) felt[key] = damp(felt[key], heard[key], rate, dt);
    heard.bands.forEach((v, i) => {
      felt.bands[i] = damp(felt.bands[i]!, v, rate, dt);
    });
    return felt;
  }

  /** The hologram over the tail. */
  private dash(): void {
    const { player } = this.race;
    const { drift } = player;
    const next = TIERS[drift.tier];
    const from = drift.tier ? TIERS[drift.tier - 1]!.charge : 0;
    this.models[0]!.show(
      { speed: player.speed * 3.6, place: player.place, tier: drift.tier, charge: drift.on ? (next ? (drift.charge - from) / (next.charge - from) : 1) : 0, gauge: player.gauge, overdrive: player.overdrive / player.overdriveFull },
      { main: toHex(this.palette.contour), tier: `#${this.driftColour(drift.tier, true, hue).getHexString()}`, gauge: toHex(this.palette.sun) },
    );
  }

  private driftColour(tier: number, on: boolean, out: THREE.Color): THREE.Color {
    if (!on) return out.setRGB(0, 0, 0);
    if (tier >= TIERS.length) return out.setHSL((this.time * 0.7) % 1, 0.9, 0.6);
    return tier ? out.copy(tierColours[tier - 1]!) : out.setRGB(0.5, 0.6, 0.7);
  }

  private shatter(): void {
    const { shards } = this.scenery;
    const { course } = this.race;
    shards.begin();
    for (const s of this.race.sys.breaking.shards) {
      const p = s.body.translation();
      const r = s.body.rotation();
      const at = course.place(-p.z, p.x, p.y);
      m.makeBasis(v.set(...at.r), w.set(...at.u), size.set(...at.t).negate());
      const k = Math.min(1, s.left * 1.6);
      m2.compose(v.set(0, 0, 0), q.set(r.x, r.y, r.z, r.w), size.set(s.size.x, s.size.y, s.size.z).multiplyScalar(1.5 * k));
      m.multiply(m2).setPosition(...at.p);
      shards.put(m, s.tint);
    }
    shards.end();
  }

  private haunt(k: number): void {
    const { race } = this;
    const { model, at } = this.ghost!;
    const t = race.time - race.player.lapStart + (k - 1) / 60;
    const g = race.player.lap >= 0 && race.phase === "run" ? ghostAt(race.ghost!, t) : null;
    model.object.visible = !!g && !race.course.open;
    if (!g || race.course.open) return;
    at.set(race.course, g.s, g.x, g.y, g.yaw, 0, 0);
    model.object.position.copy(at.pos);
    model.object.quaternion.copy(at.quat);
  }

  /** Takes it off the stage and stops it listening. What it holds on the graphics card stays until `dispose`. */
  retire(): void {
    this.showing.dispose();
    this.crews.removeFromParent();
    this.scenery.shared.uniforms.uTear.value.set(0.5, 0.52, 0, 0.04);
    this.scenery.base.visible = true;
    this.scenery.rift.object.visible = false;
    this.scenery.arms.object.visible = false;
  }

  dispose(): void {
    this.retire();
    for (const x of this.models) x.dispose();
    this.ghost?.model.dispose();
    this.ghostly.dispose();
  }
}

