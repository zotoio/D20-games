import { clamp, damp } from "@demos/core";
import { AIR, DRIFT, DRIVE, HOVER, OVERDRIVE, DRAFT, RAMP, TIERS, tierOf } from "../../content/tuning.ts";
import type { Craft } from "../craft.ts";
import { System } from "../system.ts";

const TURN = Math.PI * 2;

/** Turns the controls into a velocity for each craft: steering, drifts, boosts, the cushion and flight. */
export class Driving extends System {
  tick(dt: number): void {
    for (const c of this.race.crafts) this.drive(c, dt);
  }

  private drive(c: Craft, dt: number): void {
    const { track } = this.race.world;
    const { controls, def, pose, drift, boost } = c;
    const live = this.race.phase !== "grid";
    const bend = track.sample(track.bend, c.s);
    const pace = track.pace(c.s, pose.x);
    const sin = Math.sin(pose.yaw);
    const cos = Math.cos(pose.yaw);

    // What the last step of physics left us with.
    const v = c.body.linvel();
    const along = -v.z * pace;
    c.ahead = along * cos + v.x * sin;
    c.aside = v.x * cos - along * sin;
    c.climb = v.y;

    boost.time = Math.max(0, boost.time - dt);
    c.warp = Math.max(0, c.warp - dt);
    c.sore = Math.max(0, c.sore - dt);
    if (c.overdrive > 0 && (c.overdrive -= dt) <= 0) {
      c.overdrive = 0;
      this.race.bus.emit("overdrive", { craft: c, on: false });
    }
    if (live && controls.overdrive && c.gauge >= OVERDRIVE.need && c.overdrive <= 0) {
      c.overdriveFull = c.overdrive = def.overdrive * c.gauge;
      c.gauge = 0;
      this.race.bus.emit("overdrive", { craft: c, on: true });
    }

    this.slide(c, live, dt);

    // Speed.
    const limit = def.top * c.pace * (drift.on ? DRIFT.pace : 1) + (boost.time > 0 ? boost.power : 0) + (c.overdrive > 0 ? OVERDRIVE.power : 0) + c.draft * DRAFT.power;
    if (!live) c.ahead = c.aside = 0;
    else if (c.ahead > limit) c.ahead = damp(c.ahead, limit, DRIVE.drag, dt);
    else {
      const room = 1 - (Math.max(0, c.ahead) / limit) ** 2;
      const gas = c.airborne ? 0.4 : controls.throttle;
      c.ahead += (gas * def.accel * (room + 0.08) + (boost.time > 0 || c.overdrive > 0 ? OVERDRIVE.push * room : 0)) * dt;
      if (gas < 0.05 && !c.airborne) c.ahead -= c.ahead * DRIVE.coast * dt;
    }
    if (live && !c.airborne && controls.brake > 0) c.ahead = Math.max(0, c.ahead - DRIVE.brake * controls.brake * dt);

    // Heading. The road turning under the craft counts as turning the other way.
    const quick = clamp(c.ahead / 26, 0, 1);
    const calm = 1 - 0.2 * clamp(c.ahead / def.top, 0, 1);
    const road = (bend * along) / pace;
    if (c.airborne) {
      // In the air the craft keeps to the line of the road, and the stick only nudges it across.
      pose.yaw = damp(pose.yaw - road * 0.08 * dt, 0, 0.7, dt);
      c.aside += controls.steer * AIR.nudge * dt;
    } else {
      const wheel = drift.on ? def.driftTurn * (drift.dir * DRIFT.bias + controls.steer * DRIFT.range) : controls.steer * def.turn * calm;
      const own = wheel * quick + road * (drift.on ? DRIFT.assist : DRIVE.assist);
      c.aside -= c.ahead * own * dt;
      pose.yaw += (own - road) * dt;
    }
    if (!drift.on && Math.abs(controls.steer) < 0.1) pose.yaw = damp(pose.yaw, 0, DRIVE.settle * quick, dt);
    pose.yaw = clamp(pose.yaw, -DRIVE.maxYaw, DRIVE.maxYaw);
    // The nose points further into a drift than the craft travels. Only the picture uses this.
    pose.slew = damp(pose.slew, drift.on ? drift.dir * (0.4 + 0.2 * clamp(controls.steer * drift.dir, -0.6, 1)) : 0, drift.on ? 5 : 8, dt);

    // Sideways slip dies away, and part of it goes into speed.
    const kept = c.aside * Math.exp(-(c.airborne ? 0.2 : drift.on ? DRIFT.grip : def.grip) * dt);
    if (c.ahead < limit) c.ahead += Math.abs(c.aside - kept) * DRIVE.recover * 0.5;
    c.aside = kept;

    this.float(c, along, dt);

    const [s1, c1] = [Math.sin(pose.yaw), Math.cos(pose.yaw)];
    c.body.setLinvel({ x: c.ahead * s1 + c.aside * c1, y: c.climb, z: -(c.ahead * c1 - c.aside * s1) / pace }, true);
    c.body.setRotation({ x: 0, y: Math.sin(-pose.yaw / 2), z: 0, w: Math.cos(-pose.yaw / 2) }, false);
  }

  private slide(c: Craft, live: boolean, dt: number): void {
    const { controls, drift } = c;
    if (!drift.on) {
      if (!live || !controls.drift || c.airborne || c.ahead < DRIFT.minSpeed || Math.abs(controls.steer) < 0.2) return;
      Object.assign(drift, { on: true, dir: Math.sign(controls.steer), charge: 0, tier: 0 });
      c.climb += DRIFT.hop;
      return;
    }
    if (!controls.drift || c.ahead < DRIFT.minSpeed * 0.7) {
      this.release(c);
      return;
    }
    // Leaning into it charges fastest, and holding it straight still charges a little.
    const lean = clamp(controls.steer * drift.dir, -1, 1);
    if (!c.airborne) drift.charge += (0.85 + 0.5 * lean) * clamp(c.ahead / c.def.top, 0.5, 1.2) * c.def.charge * dt;
    const tier = tierOf(drift.charge);
    if (tier > drift.tier) {
      drift.tier = tier;
      this.race.bus.emit("tier", { craft: c, tier });
    }
  }

  private release(c: Craft): void {
    const { tier } = c.drift;
    Object.assign(c.drift, { on: false, dir: 0, charge: 0, tier: 0 });
    if (!tier) return;
    const t = TIERS[tier - 1]!;
    c.kick(t.boost, t.power);
    c.fill(t.gauge);
    this.race.bus.emit("release", { craft: c, tier });
  }

  /** The cushion, take-off, flight and landing. */
  private float(c: Craft, along: number, dt: number): void {
    const { track } = this.race.world;
    const { pose, controls } = c;
    const floor = track.floor(c.s, pose.x);
    const high = pose.y - floor - HOVER.height;
    const crest = -track.sample(track.rise, c.s) * along * along;

    if (!c.airborne) {
      const was = track.floor(c.s - Math.max(2, c.ahead * dt), pose.x);
      if (was > RAMP.height * 0.55 && floor === 0) {
        const lift = clamp(c.ahead * 0.15, RAMP.minLift, RAMP.maxLift);
        // The jump is a push on the body itself. It is read back here because the velocity is set below.
        c.body.applyImpulse({ x: 0, y: (lift - Math.max(0, c.climb)) * c.body.mass(), z: 0 }, true);
        c.climb = c.body.linvel().y;
        c.airborne = true;
        c.airTime = c.rolled = 0;
        this.race.bus.emit("jump", { craft: c, lift });
        return;
      }
      if (high > HOVER.reach && c.climb > 0) {
        c.airborne = true;
        c.airTime = c.rolled = 0;
        return;
      }
      // Rapier will apply gravity in the step, so the cushion carries it here.
      const hold = -HOVER.spring * high - HOVER.damping * c.climb + HOVER.gravity;
      c.climb += (high > 0 ? Math.max(hold, -HOVER.suction) : hold) * dt + (high > 0.05 ? crest * dt : 0);
      const lean = c.drift.on ? c.drift.dir * 0.42 + controls.steer * 0.12 : controls.steer * 0.3;
      pose.roll = damp(pose.roll, lean, 9, dt);
      pose.pitch = damp(pose.pitch, clamp((c.ahead - c.def.top) * -0.003 + controls.brake * 0.09, -0.08, 0.1), 6, dt);
      return;
    }

    c.airTime += dt;
    // Nose up glides, nose down dives.
    c.climb += (crest * 0.5 + HOVER.gravity * AIR.glide * controls.brake) * dt;
    const spin = Math.abs(controls.steer) > 0.35 ? controls.steer * AIR.roll : 0;
    if (spin && c.airTime > 0.12) {
      pose.roll += spin * dt;
      c.rolled += spin * dt;
    } else pose.roll = damp(pose.roll, Math.round(pose.roll / TURN) * TURN, 7, dt);
    if (controls.drift) c.climb -= AIR.dive * dt;
    pose.pitch = damp(pose.pitch, controls.brake * 0.4 - (controls.drift ? 0.35 : 0) + clamp(c.climb * 0.012, -0.2, 0.2), 5, dt);

    if (high <= 0.08 && c.climb <= 0) {
      const off = pose.roll - Math.round(pose.roll / TURN) * TURN;
      const clean = Math.abs(off) < AIR.clean;
      const rolls = clean ? Math.floor(Math.abs(c.rolled) / TURN + 0.2) : 0;
      this.race.bus.emit("land", { craft: c, hard: -c.climb, clean, rolls });
      pose.roll = off;
      c.airborne = false;
      c.climb *= 0.25;
      if (!clean) c.ahead *= 0.93;
    }
  }
}
