/**
 * Every shot of the opening film, in order. `set` puts the actors in place, `step` and `after` run before and after each
 * step of the game, `pose` before each picture, and `cam` says where the camera is at any moment, in frames from the cut.
 * Lengths come from src/content/intro.ts.
 */
(() => {
  const { F, CUTS } = window;
  const h = window.__GAME_TEST_HOOKS__;
  const { v3, curve, lerp, clamp, smooth, smoother, ramp, sway, jolt, look, facing, ofShip } = F;
  const G = () => F.g;
  const BEAT = 28;
  const WALK = 3.4 / 60;
  const RUN = 6.2 / 60;
  const rad = Math.PI / 180;
  /** How much further out the night is than the shots were first drawn for. */
  const FAR = -50;

  // ---- The world ------------------------------------------------------------

  const DAY = 4.9 * 86_400;
  /** The landing place, and the way the ship points on it. Degrees go clockwise from north. */
  const SITE = "f3";
  const HEADING = 15;
  let ground = null;
  /** East, north and up round the landing place. */
  const land = () => {
    if (ground) return ground;
    const p = G().place.planet;
    const s = p.sites.find((x) => x.id === SITE);
    ground = F.field(v3(s.dir.x, s.dir.y, s.dir.z).multiplyScalar(p.radius + p.height(s.dir)));
    return ground;
  };
  const way = (deg, y = 0) => land().dir(Math.sin(deg * rad), Math.cos(deg * rad), y);
  /** From the ship's own axes, on the landing place, to the plain: x to the right, z aft. */
  const berth = (x, z) => {
    const [c, s] = [Math.cos(HEADING * rad), Math.sin(HEADING * rad)];
    return [x * c - z * s, -x * s - z * c];
  };
  /** The same as a point, metres over the ground. */
  const by = (x, y, z) => land().air(...berth(x, z), y);
  const giant = () => {
    const { orbits, state, place } = G();
    const t = state.time;
    const n = orbits.at("keraunos", t);
    const T = orbits.at("tempest", t);
    const sun = place.sun(t);
    return v3(T.x - n.x, T.y - n.y, T.z - n.z).normalize().applyAxisAngle(v3(0, 1, 0), Math.atan2(-n.z, -n.x) - Math.atan2(sun.z, sun.x));
  };
  const star = () => {
    const s = G().place.sun(G().state.time);
    return v3(s.x, s.y, s.z);
  };
  const time = (s) => {
    G().state.time = DAY + s;
  };

  /** The ship on its legs. */
  const park = (open = true) => {
    const { ship, crew, sys } = G();
    const f = land();
    ship.pos.copy(f.at(0, 0, ship.def.gear));
    ship.quat.copy(facing(way(HEADING), f.up));
    sys.flight.enter();
    Object.assign(ship, { landed: true, gear: 1, ramp: open ? 1 : 0, rampDown: open, burn: 0, throttle: 0, lamp: false });
    crew.crouch = 0;
  };
  /** Puts the pilot on the plain, or on the decks, walking or standing. */
  const outside = (x, z, deg) => {
    const { crew } = G();
    crew.mode = "foot";
    crew.pos.copy(land().at(x, z));
    crew.facing.copy(way(deg));
    crew.vel.set(0, 0, 0);
    crew.grounded = true;
    crew.pitch = 0;
  };
  const aboard = (x, z, yaw = 0) => {
    const { crew } = G();
    crew.mode = "walk";
    crew.pos.set(x, 0, z);
    crew.vel.set(0, 0, 0);
    crew.grounded = true;
    crew.yaw = yaw;
    crew.pitch = 0;
  };
  /** Turns a walker outside towards a point on the plain, a share of the way each step. */
  const head = (x, z, k = 1) => {
    const { crew } = G();
    const d = land().at(x, z).sub(crew.pos);
    d.addScaledVector(land().up, -d.dot(land().up)).normalize();
    crew.facing.lerp(d, k).normalize();
  };
  const headAboard = (x, z, k = 1) => {
    const { crew } = G();
    const want = Math.atan2(crew.pos.x - x, crew.pos.z - z);
    crew.yaw += Math.atan2(Math.sin(want - crew.yaw), Math.cos(want - crew.yaw)) * k;
  };
  const feet = () => G().crew.pos;
  /** A point by the pilot: ahead, to the right, and up. */
  const about = (ahead, right, up) => {
    const { crew } = G();
    const u = land().up;
    return crew.pos.clone().addScaledVector(crew.facing, ahead).addScaledVector(v3().crossVectors(crew.facing, u), right).addScaledVector(u, up);
  };

  /** Flies the ship along `path`, which gives a place, the way it points, and what is up for it, at any frame. */
  const fly = (path, burn = 1) => (i) => {
    const { ship, sys } = G();
    const a = path(i);
    const b = path(i + 1);
    ship.vel.copy(b.pos).sub(a.pos).multiplyScalar(60);
    ship.pos.copy(b.pos);
    ship.quat.copy(facing(b.ahead, b.up));
    if (b.roll) ship.quat.multiply(new F.Q().setFromAxisAngle(v3(0, 0, 1), b.roll));
    ship.burn = typeof burn === "function" ? burn(i) : burn;
    ship.throttle = 0.6;
    ship.landed = false;
    sys.flight.landing = false;
  };
  const aloft = (gear = 0) => {
    const { ship, crew, sys } = G();
    Object.assign(ship, { landed: false, ramp: 0, rampDown: false, gear, lamp: false });
    crew.mode = "seat";
    crew.yaw = crew.pitch = 0;
    sys.flight.enter();
  };

  // ---- Space ----------------------------------------------------------------

  const SPACE = -0.55 * 86_400;
  /** Ahead to the giant, up out of its rings as near as can be, and to the right. Counted from a spot far out over the moon. */
  const sky = () => {
    const t = giant();
    const u = v3(0, 1, 0).addScaledVector(t, -t.y).normalize();
    const r = v3().crossVectors(t, u).normalize();
    const p = G().place.planet;
    // Out on the far side of the moon from the giant and the star, so that it stays out of the way.
    const o = t.clone().add(star()).normalize().multiplyScalar(p.radius * 6);
    return { t, u, r, o, at: (x, y, z) => o.clone().addScaledVector(r, x).addScaledVector(u, y).addScaledVector(t, z), dir: (x, y, z) => v3().addScaledVector(r, x).addScaledVector(u, y).addScaledVector(t, z).normalize() };
  };
  let S = null;
  const space = () => {
    time(SPACE);
    S = sky();
    aloft();
  };

  const shots = {
    limb: {
      pass: true,
      set() {
        space();
        this.go = curve([[-30, 2.6, 4.6, -62], [18, 1.4, 3.7, 0], [90, 1.5, 1.4, 42], [224, 19, 7, 92]]);
        this.path = (i) => {
          const pos = this.go(i);
          const d = this.go(i + 1).sub(this.go(i - 1));
          return { pos: S.at(pos.x, pos.y, pos.z), ahead: S.dir(d.x, d.y, d.z), up: S.u, roll: curve([[0, 0.1], [80, -0.1], [160, -0.55], [224, -0.8]])(i) };
        };
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const pos = S.at(lerp(0, 3, t / 224), lerp(0, 1.2, smooth(t / 224)), lerp(0, 9, t / 224));
        const aim = curve([[0, 0.2, -0.1, 1], [60, 0.16, 0.02, 1], [224, 0.05, 0.06, 1]])(t);
        return { pos, look: pos.clone().add(S.dir(aim.x, aim.y, aim.z)), up: S.u, fov: curve([[0, 48], [90, 44], [224, 36]])(t), roll: curve([[0, 0.12], [224, -0.04]])(t) };
      },
    },
    flyby: {
      pass: true,
      bloom: 0.3,
      set() {
        space();
        // Metres a second along a line, past the camera at the second beat.
        this.path = (i) => {
          const k = i - 52;
          return { pos: S.at(-k * 0.4, 0.4 + k * 0.05, -k * 1.4), ahead: S.dir(-0.4, 0.05, -1.4), up: S.u, roll: -0.3 - k * 0.006 };
        };
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const pos = S.at(6.5, lerp(-1.7, -0.9, t / 112), lerp(2, -4, t / 112));
        // The head follows the ship and is a little late, as it is when something passes this close.
        const late = t - 2.5 - 3 * Math.exp(-(((t - 56) / 14) ** 2));
        const to = this.path(late).pos;
        const near = Math.exp(-(((t - 54) / 16) ** 2));
        return { pos: pos.addScaledVector(S.u, jolt(t * 2.4, 3) * 0.05 * near), look: to, up: S.u, fov: curve([[0, 13], [26, 22], [44, 58], [54, 80], [72, 52], [112, 24]])(t), roll: 0.25 * Math.sin((t - 54) / 40) + jolt(t * 2.6, 1) * 0.02 * near };
      },
    },
    bank: {
      set() {
        space();
        this.path = (i) => {
          const a = curve([[-30, 0], [20, 0.1], [112, 0.95]])(i);
          const x = curve([[-30, 0], [20, 2], [112, 42]])(i);
          return { pos: S.at(x, -i * 0.12, i * 1.6), ahead: S.dir(Math.sin(a), -0.16, Math.cos(a)), up: S.u, roll: curve([[-30, 0.1], [10, -0.05], [70, -1.05], [112, -1.0]])(i) };
        };
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const p = this.path(t - 7).pos;
        const back = curve([[0, 8, 5, -15], [56, 10, 5.5, -12], [112, 13, 3.5, -6]])(t);
        const pos = p.clone().addScaledVector(S.r, back.x).addScaledVector(S.u, back.y).addScaledVector(S.t, back.z);
        const to = this.path(t).pos.addScaledVector(S.t, 16).addScaledVector(S.u, lerp(2.6, 0.6, t / 112)).addScaledVector(S.r, lerp(3, 8, t / 112));
        return { pos, look: to, up: S.u, fov: curve([[0, 46], [112, 54]])(t), roll: curve([[0, 0], [30, 0.04], [112, 0.3]])(t) };
      },
    },
    sweep: {
      set() {
        space();
        this.path = (i) => ({ pos: S.at(i * 1.0, 0, i * 0.5), ahead: S.dir(0.9, 0.05, 0.42), up: S.dir(-0.1, 1, 0), roll: 0.12 });
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const k = lerp(t / 112, smooth(t / 112), 0.35);
        const a = lerp(0.35, 2.75, k);
        const far = curve([[0, 15], [56, 19], [112, 13.5]])(t);
        const { ship } = G();
        const pos = ofShip(Math.sin(a) * far, curve([[0, 1.2], [60, 4.6], [112, 2.2]])(t), Math.cos(a) * far);
        return { pos, look: ofShip(curve([[0, -1.5], [56, 1], [112, 0]])(t), 0.8, curve([[0, 0], [56, -2], [112, -3.4]])(t)), up: ship.up, fov: curve([[0, 52], [112, 40]])(t), roll: curve([[0, -0.14], [112, 0.06]])(t) };
      },
    },
    nose: {
      set() {
        space();
        this.path = (i) => ({ pos: S.at(i * 1.0, 0, i * 0.5), ahead: S.dir(0.9, 0.05, 0.42), up: S.dir(-0.1, 1, 0), roll: 0.12 + i * 0.0012 });
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const p = curve([[0, 5.2, 3, -13.4], [56, 2.6, 2.7, -11.2], [112, 0.75, 1.95, -8.7]])(t);
        const to = curve([[0, 0, 0.9, -5], [112, 0, 1.18, -5.3]])(t);
        return { pos: ofShip(p.x, p.y, p.z), look: ofShip(to.x, to.y, to.z), up: G().ship.up, fov: curve([[0, 40], [112, 27]])(t), roll: curve([[0, 0.08], [112, -0.02]])(t) };
      },
    },

    // ---- Aboard ---------------------------------------------------------------

    cabin: {
      set() {
        this.turn = drifting([0.12, 0.12, -1], 5);
        aboard(0.05, 2.35 + WALK * 30);
      },
      step() {
        F.keys("forward");
        headAboard(0, -6, 0.2);
      },
      cam(t) {
        const { crew } = G();
        const p = curve([[0, 0.55, 1.15, 1.9], [56, 0.3, 1.42, 1.75], [112, -0.28, 1.6, 1.55]])(t);
        return { pos: ofShip(p.x + sway(t, 1) * 0.02, p.y + sway(t, 2) * 0.02, Math.min(4.7, crew.pos.z + p.z)), look: ofShip(lerp(-0.12, 0.05, t / 112), lerp(1.2, 1.32, t / 112), crew.pos.z - 2.6), up: G().ship.up, fov: curve([[0, 62], [112, 50]])(t), roll: sway(t, 3) * 0.012, inside: true };
      },
    },
    door: {
      set() {
        this.turn = drifting([0.42, 0.16, -1], 7);
        aboard(0, -1.75 + WALK * 30);
      },
      step(i) {
        if (i < 46) F.keys("forward");
        else F.keys();
        headAboard(i < 28 ? 0 : 0.62, i < 28 ? -6 : -5.2, 0.12);
      },
      cam(t) {
        const p = curve([[0, -0.42, 1.5, 0.35], [60, -0.24, 1.52, -1.5], [112, -0.14, 1.5, -2.75]])(t);
        return { pos: ofShip(p.x, p.y + sway(t, 2) * 0.015, p.z), look: ofShip(curve([[0, 0.05], [112, 0.32]])(t), curve([[0, 1.25], [112, 1.42]])(t), -6.5), up: G().ship.up, fov: curve([[0, 46], [112, 56]])(t), roll: sway(t, 3) * 0.01, inside: true };
      },
    },
    window: {
      set() {
        this.turn = drifting([1, 0.1, -0.2], 12);
        aboard(0.35, -4.75, 0.25);
      },
      step(i) {
        F.keys();
        G().crew.pitch = lerp(0, 0.06, smooth(i / 112));
        F.head = { yaw: curve([[0, 0.3], [30, 0.25], [84, -0.14], [112, -0.22]])(i) };
      },
      cam(t) {
        const p = curve([[0, -0.95, 1.62, -5.75], [112, -0.78, 1.58, -5.3]])(t);
        return { pos: ofShip(p.x, p.y, p.z), look: ofShip(1.0, 1.6, curve([[0, -5.2], [112, -5.0]])(t)), up: G().ship.up, fov: curve([[0, 56], [112, 46]])(t), roll: 0, inside: true };
      },
    },
    helm: {
      set() {
        time(SPACE);
        aloft();
        const p = G().place.planet;
        const s = star();
        // Falling towards the moon's lit side.
        const out = v3().crossVectors(s, v3(0, 1, 0)).normalize().addScaledVector(s, 0.42).normalize();
        const side = v3().crossVectors(out, v3(0, 1, 0)).normalize();
        this.path = (i) => ({ pos: out.clone().multiplyScalar(p.radius * curve([[-30, 4.6], [112, 2.45]])(i)).addScaledVector(side, i * 40), ahead: out.clone().negate().addScaledVector(side, curve([[-30, 0.3], [112, 0.06]])(i)).addScaledVector(v3(0, 1, 0), 0.16).normalize(), up: v3(0, 1, 0), roll: curve([[-30, 0.2], [112, -0.1]])(i) });
        this.after = (i) => {
          fly(this.path, 0.7)(i);
          G().crew.yaw = 0;
          // The eyes go over the moon and down to the hands. The left hand brings the power up.
          F.head = { yaw: curve([[0, 0.12], [34, -0.42], [66, -0.38], [92, 0.1], [112, 0.12]])(i), pitch: curve([[0, -0.12], [34, 0.1], [66, 0.08], [92, -0.22], [112, -0.05]])(i) };
          const roll = Math.sin(i * 0.07) * 0.05 + Math.sin(i * 0.19) * 0.02;
          F.hands = [[curve([[0, 0], [60, 0], [96, 0.24], [112, 0.25]])(i), 0, curve([[0, 0], [60, 0], [96, -0.2], [112, -0.2]])(i)], [roll, roll * 1.6, roll * 0.7]];
        };
        this.after(-31);
      },
      cam(t) {
        const p = curve([[0, 0.72, 1.62, -3.95], [56, 0.56, 1.55, -4.3], [112, 0.4, 1.46, -4.72]])(t);
        return { pos: ofShip(p.x, p.y + sway(t, 1) * 0.01, p.z), look: ofShip(curve([[0, -0.4], [112, 0.05]])(t), curve([[0, 1.15], [112, 1.34]])(t), -8), up: G().ship.up, fov: curve([[0, 58], [112, 48]])(t), inside: true };
      },
    },

    // ---- Down -----------------------------------------------------------------

    entry: {
      bloom: 0.25,
      set() {
        time(1100);
        aloft();
        const f = land();
        this.path = (i) => ({ pos: f.air(-9000 + i * 3, -36000 + i * 11, 23000 - i * 6), ahead: f.dir(0.26, 0.94, -0.42 - i * 0.0008), up: f.up, roll: curve([[-30, 0.55], [50, 0.2], [112, -0.25]])(i) });
        this.after = (i) => {
          fly(this.path)(i);
          time(1100 + i * 0.02);
        };
        this.after(-31);
      },
      cam(t) {
        const p = curve([[0, -15, 6, -4], [50, -11, 9, 11], [112, -1, 7, 19]])(t);
        const f = land();
        const { ship } = G();
        const pos = ship.pos.clone().addScaledVector(way(15), -p.z).addScaledVector(way(105), p.x).addScaledVector(f.up, p.y);
        return { pos, look: ship.pos.clone().addScaledVector(way(18), curve([[0, 4], [112, 26]])(t)).addScaledVector(f.up, curve([[0, 0.5], [112, 2.5]])(t)), up: f.up, fov: curve([[0, 58], [112, 50]])(t), roll: curve([[0, -0.2], [112, 0.06]])(t) };
      },
    },
    low: {
      set() {
        time(1092);
        aloft();
        const f = land();
        const run = corridor();
        const [dx, dz] = [Math.sin(run.deg * rad), Math.cos(run.deg * rad)];
        // Rides over the ground as a careful pilot would, a little behind its shape.
        const level = (d) => {
          let s = 0;
          for (let k = -3; k <= 3; k++) s = Math.max(s, f.of(f.at(run.x + dx * (d + k * 14), run.z + dz * (d + k * 14))).y + 100);
          return s - 100;
        };
        const tops = Array.from({ length: 60 }, (_, k) => level(k * 8 - 120));
        const over = (d) => {
          const k = clamp((d + 120) / 8, 1, 57);
          const i = Math.floor(k);
          let s = 0;
          for (let j = -4; j <= 4; j++) s += tops[clamp(i + j, 0, 59)] * (1 - (k - i)) + tops[clamp(i + j + 1, 0, 59)] * (k - i);
          return s / 9;
        };
        this.path = (i) => {
          const d = i * 2.1;
          const w = Math.sin(i / 21) * 2.2;
          return { pos: f.air(run.x + dx * d + dz * w, run.z + dz * d - dx * w, over(d) + 9.5 + Math.sin(i / 17) * 0.8), ahead: way(run.deg + Math.cos(i / 21) * -3, 0), up: f.up, roll: Math.cos(i / 21 + 0.5) * 0.42 };
        };
        this.after = fly(this.path);
        this.after(-31);
      },
      cam(t) {
        const f = land();
        const p = this.path(t - 9 - curve([[0, 0], [56, 1.2], [112, -1.5]])(t)).pos;
        const pos = p.addScaledVector(f.up, curve([[0, -1], [56, 1.2], [112, 2.6]])(t));
        const to = this.path(t + 5).pos;
        return { pos: F.clear(pos, 2.4), look: to.addScaledVector(f.up, 0.8), up: f.up, fov: curve([[0, 70], [112, 62]])(t), roll: Math.cos(t / 21 - 0.1) * 0.14 + jolt(t, 2) * 0.004 };
      },
    },
    over: {
      pass: true,
      set() {
        time(1093);
        aloft();
        const f = land();
        const go = curve([[-30, 150, 26], [0, 112, 24], [50, 42, 20], [84, 6, 17.5], [112, -13, 16.5]]);
        this.path = (i) => {
          const [d, y] = [go(i).x, go(i).y];
          return { pos: f.air(...ahead(-d, 0), y), ahead: way(HEADING, curve([[-30, 0], [40, 0.1], [84, 0.34], [112, 0.2]])(i)), up: f.up, roll: curve([[-30, 0.2], [60, 0], [112, -0.08]])(i) };
        };
        this.after = fly(this.path, (i) => curve([[0, 0.9], [40, 0.5], [70, 1], [112, 0.8]])(i));
        this.after(-31);
      },
      cam(t) {
        const f = land();
        const [x, z] = ahead(4, -5 + t * 0.012);
        const pos = f.at(x, z, curve([[0, 0.5], [112, 1.1]])(t));
        const to = this.path(t - 2).pos;
        return { pos, look: to, up: f.up.clone().addScaledVector(way(HEADING), 0.25).normalize(), fov: curve([[0, 30], [50, 46], [112, 66]])(t), roll: curve([[0, 0], [112, 0.12]])(t) + jolt(t, 4) * 0.004 * ramp(50, 90, t) };
      },
    },
    flare: {
      set() {
        time(1094);
        aloft(0);
        const f = land();
        const go = curve([[-30, 74, 52], [0, 58, 40], [60, 30, 22], [112, 13, 12]]);
        this.path = (i) => ({ pos: f.air(...ahead(-go(i).x, 0), go(i).y), ahead: way(HEADING, curve([[-30, -0.5], [60, -0.36], [112, -0.24]])(i)), up: f.up, roll: curve([[-30, 0.22], [50, 0.02], [112, -0.05]])(i) });
        this.after = (i) => {
          fly(this.path, 0.6)(i);
          F.head = { yaw: curve([[0, 0.3], [30, 0.34], [58, -0.36], [84, -0.3], [112, 0.02]])(i), pitch: curve([[0, -0.18], [58, -0.22], [84, -0.1], [112, -0.24]])(i) };
          const roll = Math.sin(i * 0.11) * 0.06 + Math.sin(i * 0.31) * 0.03;
          F.hands = [[curve([[0, 0.24], [40, 0.2], [100, -0.02], [112, -0.03]])(i), 0, curve([[0, -0.2], [100, 0.02], [112, 0.02]])(i)], [roll, roll * 1.5, roll * 0.8]];
        };
        this.after(-31);
      },
      cam(t) {
        const p = curve([[0, -0.62, 1.52, -4.15], [112, -0.36, 1.5, -4.7]])(t);
        return { pos: ofShip(p.x, p.y + jolt(t, 1) * 0.004, p.z), look: ofShip(curve([[0, 0.5], [112, 0.1]])(t), 1.12, -8), up: G().ship.up, fov: curve([[0, 60], [112, 52]])(t), roll: jolt(t, 5) * 0.004, inside: true };
      },
    },
    gear: {
      set() {
        time(1095);
        aloft(0);
        const f = land();
        this.path = (i) => ({ pos: f.air(0, 0, curve([[-30, 11], [0, 9], [112, 5]])(i)), ahead: way(HEADING), up: f.up, roll: Math.sin(i / 23) * 0.02 });
        const down = fly(this.path, 0.55);
        this.after = (i) => {
          down(i);
          G().ship.gear = smooth(clamp((i + 1 - 12) / 62));
        };
        this.after(-31);
      },
      marks: { "gear-down": 12, "gear-locked": 74 },
      cam(t) {
        const p = curve([[0, -5.6, 0.7, -5.6], [56, -4.4, 0.9, -6.6], [112, -2.6, 1.0, -7.8]])(t);
        const { ship } = G();
        return { pos: F.clear(by(p.x, p.y, p.z), 0.5), look: ship.pos.clone().addScaledVector(land().up, curve([[0, -0.8], [112, -1.3]])(t)).addScaledVector(way(HEADING), -0.5), up: land().up, fov: curve([[0, 62], [112, 56]])(t), roll: curve([[0, -0.1], [112, 0.05]])(t) + jolt(t, 6) * 0.004 };
      },
    },
    settle: {
      set() {
        time(1096);
        const { ship, sys, crew } = G();
        const f = land();
        const start = () => {
          aloft(1);
          time(1096);
          ship.pos.copy(f.air(0, 0, 9 + ship.def.gear));
          ship.quat.copy(facing(way(HEADING), f.up));
          ship.vel.copy(f.up).multiplyScalar(-3);
          crew.mode = "seat";
          sys.flight.landing = true;
        };
        // The assist is left to land the ship by itself. A trial run says how long it takes, and the shot starts that much early.
        start();
        let n = 0;
        while (!ship.landed && n < 900) {
          G().update(1 / 60);
          time(1096);
          n++;
        }
        this.lead = n - 56;
        start();
        this.sunk = 0;
      },
      after(i) {
        const { ship } = G();
        time(1096 + Math.max(0, i) * 0.005);
        if (!ship.landed) return;
        if (F.marks.touchdown === undefined) {
          F.mark("touchdown", i + 1);
          this.at = i;
          this.rest = ship.pos.clone();
        }
        // The legs give under the weight and come back.
        const t = (i - this.at) / 60;
        ship.burn = 0.35 * Math.exp(-t * 5);
        const sink = 0.17 * (1 - Math.exp(-t * 9) * Math.cos(t * 9));
        ship.pos.copy(this.rest).addScaledVector(land().up, -sink);
        ship.gear = 1 - sink * 0.42;
      },
      cam(t) {
        const p = curve([[0, -15, 0.55, 15], [56, -12, 0.6, 16.5], [112, -8, 0.75, 17]])(t);
        return { pos: F.clear(by(p.x, p.y, p.z), 0.45), look: G().ship.pos.clone().addScaledVector(land().up, curve([[0, 0.2], [56, 1.2], [112, 0.9]])(t)).addScaledVector(way(HEADING + 90), curve([[0, 3], [112, 1.5]])(t)), up: land().up, fov: curve([[0, 44], [112, 40]])(t), roll: jolt(t * 1.6, 2) * 0.012 * Math.exp(-Math.max(0, t - 56) / 9) * (t > 56 ? 1 : 0) };
      },
    },

    // ---- Out ------------------------------------------------------------------

    ramp: {
      set() {
        time(1096.6);
        park(false);
        aboard(0.02, 1.4, Math.PI);
        // Down on the third beat.
        this.down = curve([[-1, 0], [6, 0], [30, 0.2], [80, 0.96], [86, 1], [200, 1]]);
      },
      marks: { "ramp-moves": 6, "ramp-down": 84 },
      step(i) {
        if (i > 62) F.keys("forward");
      },
      after(i) {
        const { ship, bus, crew } = G();
        time(1096.6 + i * 0.002);
        ship.rampDown = true;
        ship.ramp = this.down(i + 1);
        headAboard(0, 9, 0.2);
        crew.pitch = -0.1;
        if (i === 84) bus.emit("burst", { kind: "dust", pos: by(0, 0.1, 9), up: land().up, size: 2.2 });
      },
      cam(t) {
        const p = curve([[0, -3.6, 0.5, 15.2], [60, -2.4, 0.8, 13.4], [112, -1.1, 1.15, 11.9]])(t);
        return { pos: by(p.x, p.y, p.z), look: by(curve([[0, 0.8], [112, 0.1]])(t), curve([[0, 2.5], [112, 2.5]])(t), 5), up: land().up, fov: curve([[0, 46], [112, 40]])(t), roll: curve([[0, 0.05], [112, 0]])(t) };
      },
    },
    boots: {
      set() {
        time(1096.8);
        park();
        aboard(0, 4.1 - WALK * 30, Math.PI);
      },
      step() {
        F.keys("forward");
        const { crew } = G();
        if (crew.mode === "walk") headAboard(0, 14, 0.3);
        else {
          if (F.marks["first-step"] === undefined) F.mark("first-step");
          head(...berth(-2.5, 18), 0.06);
        }
      },
      after(i) {
        time(1096.8 + i * 0.002);
      },
      cam(t) {
        const p = curve([[0, 1.5, 0.75, 9.8], [56, 1.75, 0.42, 10.8], [112, 1.9, 0.5, 12.9]])(t);
        const { crew, ship } = G();
        const at = crew.mode === "walk" ? ship.toWorld(crew.pos) : crew.pos.clone();
        return { pos: F.clear(by(p.x, p.y, p.z), 0.28), look: at.addScaledVector(land().up, curve([[0, 0.75], [60, 0.5], [112, 0.95]])(t)), up: land().up, fov: curve([[0, 38], [60, 42], [112, 50]])(t), roll: curve([[0, -0.05], [112, 0.03]])(t) };
      },
    },

    // ---- One day --------------------------------------------------------------

    dawn: {
      exposure: 0.62,
      bloom: 0.12,
      haze: 0.08,
      fill: 0.12,
      disc: [2500, 0.02],
      sun: true,
      set() {
        park();
        stroll(-12, -12, -92);
      },
      step: walking(-92),
      after: hour(0),
      cam(t) {
        const pos = about(curve([[0, 4.6], [112, 5.4]])(t), curve([[0, 2.6], [112, -1.6]])(t), curve([[0, 0.45], [112, 1.0]])(t));
        return { pos: F.clear(pos, 0.35), look: about(-3, curve([[0, 0.8], [112, -1.4]])(t), curve([[0, 1.35], [112, 1.5]])(t)), up: land().up, fov: curve([[0, 44], [112, 40]])(t), roll: sway(t, 2) * 0.01 };
      },
    },
    morning: {
      sun: true,
      reach: 90,
      set() {
        park();
        stroll(-91, -28.6, -85);
      },
      step: walking(-85),
      after: hour(112),
      cam(t) {
        const pos = about(curve([[0, -2.6], [112, 1.9]])(t), curve([[0, -4.4], [112, -3.7]])(t), curve([[0, 0.6], [112, 1.35]])(t));
        return { pos: F.clear(pos, 0.4), look: about(curve([[0, 1.6], [112, 0.6]])(t), 0, 1.25), up: land().up, fov: curve([[0, 46], [112, 42]])(t), roll: sway(t, 4) * 0.01 };
      },
    },
    noon: {
      exposure: 0.8,
      bloom: 0.15,
      haze: 0.1,
      fill: 0.6,
      disc: [2500, 0.02],
      sun: true,
      reach: 60,
      set() {
        park();
        stroll(-110, -9, -80);
      },
      step: walking(-80),
      after(i) {
        hour(224)(i);
        F.exposure = curve([[0, 0.8], [100, 1.12], [140, 1.08], [224, 0.76]])(i);
        // Cool and pale to begin with, white and hard at the top of the day, amber at the end of it.
        const [r, g, b] = curve([[0, 0.9, 0.98, 1.14], [90, 1.12, 1.12, 1.14], [140, 1.12, 1.11, 1.08], [224, 1.08, 0.95, 0.78]])(i).toArray();
        F.grade = { tint: [r, g, b], sat: curve([[0, 0.6], [90, 0.36], [140, 0.42], [224, 1.12]])(i), hard: curve([[0, 0], [90, 0.75], [140, 0.7], [224, 0.1]])(i) };
      },
      // Once round the pilot while the sun goes over: it is in the picture at the start, and comes down into it again at the end.
      cam(t) {
        const u = land().up;
        const [from, far, high] = curve([[0, 262, 5.6, 0.7], [112, 184, 6.4, 2.5], [224, 98, 6.2, 0.55]])(t).toArray();
        const at = feet().clone();
        const pos = at.clone().addScaledVector(way(from), far).addScaledVector(u, high);
        return { pos: F.clear(pos, 0.45), look: at.addScaledVector(u, curve([[0, 1.7], [112, 0.9], [224, 2.5]])(t)).addScaledVector(way(from - 90), curve([[0, 0.9], [112, 0.4], [224, -1.1]])(t)), up: u, fov: curve([[0, 46], [112, 44], [224, 52]])(t), roll: curve([[0, 0.03], [224, -0.03]])(t) };
      },
    },
    evening: {
      exposure: 0.62,
      bloom: 0.12,
      haze: 0.08,
      fill: 0.12,
      disc: [2500, 0.02],
      sun: true,
      reach: 90,
      set() {
        park();
        stroll(-112, 24, 20);
      },
      step: walking(20),
      after: hour(448),
      cam(t) {
        const f = land();
        const at = feet();
        const pos = at.clone().addScaledVector(way(curve([[0, 96], [112, 70]])(t)), curve([[0, 5.6], [112, 4.4]])(t)).addScaledVector(f.up, curve([[0, 0.3], [112, 0.5]])(t));
        return { pos: F.clear(pos, 0.25), look: at.clone().addScaledVector(f.up, curve([[0, 1.5], [112, 1.4]])(t)).addScaledVector(way(20), curve([[0, 1.1], [112, 0.4]])(t)), up: f.up, fov: curve([[0, 48], [112, 42]])(t), roll: sway(t, 5) * 0.01 };
      },
    },
    dusk: {
      exposure: 0.75,
      bloom: 0.35,
      haze: 0.45,
      marks: { "helmet-lamp": 56 },
      sun: true,
      set() {
        park();
        stroll(-90, 0, -98);
      },
      step: walking(-98),
      after(i) {
        hour(560)(i);
        F.exposure = curve([[0, 0.72], [56, 0.55], [112, 0.4]])(i);
        const k = smooth(i / 112);
        F.grade = { tint: [lerp(1.06, 1.12, k), lerp(0.94, 0.7, k), lerp(0.78, 0.52, k)], sat: lerp(1.1, 1.25, k), hard: 0 };
        // The lamps catch, go out and catch again.
        const on = i < 56 ? 0 : i < 59 ? 0.7 : i < 62 ? 0.1 : ramp(62, 72, i);
        G().ship.lamp = on > 0;
        F.lamp.power = 240 * on;
        F.helmet = 0.004 + 0.25 * on;
      },
      cam(t) {
        const pos = about(curve([[0, -3.4], [112, -6.4]])(t), curve([[0, 1.6], [112, 0.4]])(t), curve([[0, 1.1], [112, 0.55]])(t));
        return { pos: F.clear(pos, 0.35), look: about(12, curve([[0, -1.2], [112, -1.6]])(t), curve([[0, 3], [112, 6.2]])(t)), up: land().up, fov: curve([[0, 46], [112, 58]])(t), roll: sway(t, 6) * 0.008 };
      },
    },

    // ---- Night ----------------------------------------------------------------

    still: {
      set() {
        night();
        outside(-62 + FAR, 2, -96);
        G().ship.lamp = true;
      },
      after(i) {
        midnight(0)(i);
        F.moon.power = 0.8;
        F.breath = { at: -1.6 + i * 0.045 };
        F.head = { yaw: curve([[0, -0.1], [30, -0.05], [84, 0.62], [112, 0.66]])(i), pitch: curve([[0, 0], [84, 0.05], [112, 0.04]])(i) };
        const f = land();
        F.rim(0, f.at(-60.2 + FAR, 3.6, 2.6), 0xbfd4ff, 9, 7);
        F.rim(1, f.at(-60.4 + FAR, 0.2, 2.3), 0xffb070, 5, 7);
      },
      cam(t) {
        const f = land();
        const p = curve([[0, -70, 4.6, 1.2], [112, -65.6, 3.0, 1.45]])(t);
        return { pos: f.at(p.x + FAR, p.y, p.z), look: f.at(-60 + FAR, 1.3, curve([[0, 1.9], [112, 1.65]])(t)), up: f.up, fov: curve([[0, 36], [112, 32]])(t), roll: sway(t, 7) * 0.006 };
      },
    },
    watchers: {
      helmet: 0.1,
      lamp: { power: 70, tilt: -0.17 },
      set() {
        night();
        outside(-62 + FAR, 2, -96);
        G().ship.lamp = true;
        F.pack = pack();
      },
      marks: { "lamp-1": 0, "lamp-2": 28, "lamp-3": 56, "lamp-4": 84 },
      after(i) {
        midnight(112)(i);
        // Each lamp catches, fails and holds.
        [1, 2, 3, 0].forEach((k, n) => {
          const t = i - n * BEAT;
          F.pack[k].eyes = t >= 0 && !(t >= 3 && t < 6);
          if (t === 0) G().bus.emit("sound", { name: "sentry-wake", pos: F.pack[k].pos });
        });
      },
      cam(t) {
        const f = land();
        const p = curve([[0, -58.6, 0.4, 1.35], [112, -60.4, 1.0, 1.55]])(t);
        return { pos: f.at(p.x + FAR, p.y, p.z), look: f.at(-80 + FAR, curve([[0, 0.5], [112, -1.5]])(t), curve([[0, 2.2], [112, 2.8]])(t)), up: f.up, fov: curve([[0, 42], [112, 34]])(t), roll: sway(t, 8) * 0.006 };
      },
    },
    turn: {
      mirror: 1,
      set() {
        night();
        outside(-62 + FAR, 2, -150);
        G().ship.lamp = true;
        F.pack = pack();
        for (const f of F.pack) f.eyes = true;
      },
      helmet: 0.035,
      after(i) {
        midnight(224)(i);
        // What is out there shows in the visor as it comes round.
        const k = ramp(34, 74, i) * (0.8 + 0.2 * Math.sin(i * 0.31));
        for (const s of [-0.7, 0.9]) F.stage.flash(land().at(-66.5 + FAR, 2 + s * 2, 1.3), 0xff1a0c, 9 * k, 14, 0);
      },
      pose(t) {
        F.head = { yaw: curve([[0, 0.3], [20, 0.26], [58, -0.72], [80, -0.8], [112, -0.78]])(t), pitch: curve([[0, 0.02], [112, -0.02]])(t) };
      },
      cam(t) {
        const f = land();
        const p = curve([[0, -63.6, 0.7, 1.62], [112, -63.25, 1.15, 1.7]])(t);
        return { pos: f.at(p.x + FAR, p.y, p.z), look: f.at(-62 + FAR, 2, 1.68), up: f.up, fov: curve([[0, 30], [112, 24]])(t), roll: sway(t, 9) * 0.008 };
      },
    },
    wake: {
      bloom: 0.55,
      lamp: { power: 120 },
      set() {
        night();
        outside(-62 + FAR, 2, -96);
        G().ship.lamp = true;
        F.pack = pack();
        for (const f of F.pack) f.eyes = true;
      },
      marks: { wake: 8 },
      after(i) {
        midnight(336)(Math.min(i, 84));
        const [a] = F.pack;
        a.fold = 1 - smoother((i + 1 - 8) / 66) ;
        if (i === 8) G().bus.emit("sound", { name: "sentry-wake", pos: a.pos });
      },
      cam(t) {
        const f = land();
        // Everything out there stops for the last beat, and only the camera still creeps in.
        const k = curve([[0, 0], [40, 0.42], [84, 0.94], [112, 1.0]])(t);
        const near = Math.max(0, t - 70) * 0.006;
        return { pos: f.at(lerp(-68.8, -70.6, k) - near + FAR, lerp(3.1, 1.6, k), lerp(0.4, 0.55, k)), look: f.at(-76.5 + FAR, lerp(0.7, -0.2, k), lerp(0.9, 1.75, k)), up: f.up, fov: lerp(44, 38, k), roll: lerp(0.05, -0.02, k) };
      },
    },

    // ---- The run --------------------------------------------------------------

    bolt: {
      set() {
        night();
        outside(-62 + FAR, 2, -96);
        G().ship.lamp = true;
        F.pack = pack();
        for (const f of F.pack) Object.assign(f, { eyes: true, fold: 1 });
        F.pack[0].fold = 0;
      },
      step(i) {
        const { crew } = G();
        if (i < 6) F.keys();
        else F.keys("forward", "boost");
        // Round on one heel, and away.
        const k = smoother((i - 2) / 20);
        crew.facing.copy(way(lerp(-96, 74, k)));
      },
      after(i) {
        midnight(448)(i);
        F.pack.forEach((f, n) => {
          f.fold = Math.min(f.fold, 1 - smooth((i - 8 - n * 9) / 26));
          if (i > 26 + n * 9) hunt(f, n, 0.085);
        });
      },
      cam(t) {
        const f = land();
        const at = feet();
        const p = curve([[0, -56.5, 2.6, 1.25], [40, -54.2, 3.4, 1.0], [112, -49.4, 6.1, 0.95]])(t);
        return { pos: f.at(p.x + FAR, p.y, p.z), look: at.clone().addScaledVector(f.up, curve([[0, 1.55], [112, 1.25]])(t)).addScaledVector(way(-96), 2), up: f.up, fov: curve([[0, 34], [30, 40], [112, 50]])(t), roll: jolt(t, 1) * 0.012 * ramp(10, 40, t) };
      },
    },
    beside: {
      set() {
        night();
        dash(-98, 0, 76);
      },
      step: running(76),
      after: chase(560, 5.5),
      cam(t) {
        const pos = about(curve([[0, -1.6], [56, 1.6]])(t), curve([[0, 2.9], [56, 2.4]])(t), 0.52 + jolt(t * 1.4, 2) * 0.03);
        return { pos: F.clear(pos, 0.3), look: about(0.35, 0, 0.95 + jolt(t, 5) * 0.03), up: land().up, fov: curve([[0, 58], [56, 64]])(t), roll: 0.07 + jolt(t, 3) * 0.014 };
      },
    },
    hunter: {
      set() {
        night();
        dash(-91, 2, 78);
      },
      step: running(78),
      after(i) {
        this.hunt ??= chase(616, 5.2);
        this.hunt(i);
        // Light from in front of it, so that its edge shows before its lamp does.
        const [a] = F.pack;
        const d = way(78);
        const u = land().up;
        F.rim(0, a.pos.clone().addScaledVector(d, 1.9).addScaledVector(u, 3.5).addScaledVector(way(168), -1.6), 0xa9c6ff, 26, 9);
        F.rim(1, a.pos.clone().addScaledVector(d, 1.2).addScaledVector(u, 1.6).addScaledVector(way(168), 3), 0xffa860, 9, 7);
      },
      cam(t) {
        const [a] = F.pack;
        const f = land();
        const d = way(78);
        const pos = a.pos.clone().addScaledVector(d, -2.9).addScaledVector(way(168), curve([[0, 1.5], [56, 0.9]])(t)).addScaledVector(f.up, curve([[0, 1.7], [56, 2.15]])(t) + jolt(t, 6) * 0.04);
        return { pos: F.clear(pos, 0.4), look: feet().clone().addScaledVector(f.up, 1.2), up: f.up, fov: curve([[0, 52], [56, 46]])(t), roll: jolt(t, 7) * 0.016 };
      },
    },
    above: {
      exposure: 1.9,
      set() {
        night();
        dash(-70, 5, 80);
      },
      step: running(80),
      after: chase(672, 5, 0.012),
      cam(t) {
        const f = land();
        const at = feet().clone().addScaledVector(way(80), curve([[0, -3.4], [112, -1.5]])(t));
        const up = way(curve([[0, 60], [112, 100]])(t));
        return { pos: at.clone().addScaledVector(f.up, curve([[0, 14.5], [112, 9.5]])(t)), look: at, up, fov: curve([[0, 48], [112, 52]])(t) };
      },
    },
    lights: {
      set() {
        night();
        const [x, z] = berth(-23, -14);
        this.to = berth(-10, -7.5);
        dash(x, z, 0, this.to);
      },
      step() {
        F.keys("forward", "boost");
        head(...this.to, 0.2);
      },
      after: chase(784, 4.4),
      cam(t) {
        const pos = about(curve([[0, -2.5], [112, -2.0]])(t), curve([[0, 1.05], [112, -0.75]])(t), 1.75 + jolt(t, 3) * 0.035);
        return { pos, look: about(9, curve([[0, 0.6], [112, -0.5]])(t), 1.7 + jolt(t, 8) * 0.05), up: land().up, fov: curve([[0, 48], [112, 60]])(t), roll: jolt(t, 9) * 0.016 };
      },
    },
    drive: {
      set() {
        night();
        this.way = curve([[-40, -11.6, -9.8], [0, -8.4, -7], [50, -6.2, -2.2], [112, -5.5, 4.2]]);
        const a = this.way(-30);
        const b = this.way(0);
        dash(...berth(a.x, a.y), 0, berth(b.x, b.y), true);
      },
      step(i) {
        F.keys("forward", "boost");
        const a = this.way(i + 14);
        head(...berth(a.x, a.y), 0.3);
      },
      after: chase(896, 4.2),
      cam(t) {
        const p = curve([[0, -3.6, 0.8, 5.2], [60, -3.2, 0.75, 3.6], [112, -2.7, 0.95, 1.9]])(t);
        return { pos: by(p.x, p.y, p.z), look: feet().clone().addScaledVector(land().up, 1.05), up: land().up, fov: curve([[0, 40], [112, 64]])(t), roll: curve([[0, -0.08], [112, 0.07]])(t) + jolt(t, 2) * 0.01 };
      },
    },
    tail: {
      set() {
        night();
        this.way = curve([[-40, -6, 0], [0, -5.5, 4.2], [48, -4.1, 8.9], [84, -1.2, 11.3], [104, 0.1, 10.8], [130, 0, 8]]);
        const a = this.way(-30);
        const b = this.way(0);
        dash(...berth(a.x, a.y), 0, berth(b.x, b.y), true);
      },
      step(i) {
        F.keys("forward", "boost");
        const a = this.way(i + 9);
        head(...berth(a.x, a.y), 0.35);
      },
      after: chase(1008, 4),
      cam(t) {
        const p = curve([[0, -9.4, 1.5, 8.2], [50, -7.6, 1.5, 14.2], [112, 0.9, 1.6, 15.4]])(t);
        const to = curve([[0, -5, 1.1, 5], [60, -2.6, 1.3, 7.5], [112, 0, 1.75, 7]])(t);
        return { pos: by(p.x, p.y + jolt(t, 3) * 0.03, p.z), look: by(to.x, to.y, to.z), up: land().up, fov: curve([[0, 56], [112, 52]])(t), roll: curve([[0, 0.05], [60, -0.12], [112, 0]])(t) + jolt(t, 4) * 0.012 };
      },
    },

    // ---- Home -----------------------------------------------------------------

    climb: {
      set() {
        night();
        dash(...berth(0, 11.4 + RUN * 30), 0, berth(0, 8), true);
      },
      step() {
        F.keys("forward", "boost");
        const { crew } = G();
        if (crew.mode === "foot") head(...berth(0, 4), 0.5);
        else headAboard(crew.pos.z > 2.7 ? -0.22 : 0, crew.pos.z > 2.7 ? 1.2 : -4, 0.3);
      },
      after(i) {
        const { crew } = G();
        if (crew.mode === "walk" && F.marks["ramp-steps"] === undefined) F.mark("ramp-steps", i);
        midnight(1120)(i);
        F.pack.forEach((f, n) => {
          const [x, z] = [[-1.6, 2.6, -4, 4.6, 0.6][n], [15.5, 17.5, 20, 21, 24][n]];
          F.moveFoe(f, land().at(...berth(x, Math.max(z - i * 0.05, 11.2 + n * 1.1))));
          F.turnFoe(f, by(0, 0, 5), 0.3);
        });
      },
      cam(t) {
        const p = curve([[0, 0.66, 1.0, 3.35], [60, 0.98, 1.2, 2.6], [106, 1.02, 1.36, 2.1]])(t);
        const { crew, ship } = G();
        const z = crew.mode === "walk" ? crew.pos.z : ship.toLocal(crew.pos).z;
        const near = ramp(5, 2.6, z);
        return { pos: ofShip(p.x, p.y + jolt(t, 2) * 0.012, p.z), look: ofShip(lerp(0, -0.5, near), lerp(0.55, 1.25, ramp(9, 3.4, z)), Math.max(3.2, z)), up: ship.up, fov: curve([[0, 46], [80, 62], [106, 72]])(t), roll: jolt(t, 5) * 0.014, inside: true };
      },
    },
    bay: {
      set() {
        night();
        aboard(0, 4.5 + RUN * 14);
        F.pack.forEach((f) => F.moveFoe(f, land().at(...berth(0, 30))));
      },
      lead: 14,
      step: indoors(0.02, -5),
      after: midnight(1226),
      cam(t) {
        const { crew } = G();
        return { pos: ofShip(curve([[0, 0.34], [50, -0.22]])(t) + jolt(t, 1) * 0.02, curve([[0, 1.25], [50, 1.5]])(t) + jolt(t, 2) * 0.03, Math.min(crew.pos.z + 1.95, 6)), look: ofShip(0, 1.2 + jolt(t, 3) * 0.03, crew.pos.z - 2.5), up: G().ship.up, fov: curve([[0, 74], [50, 68]])(t), roll: jolt(t, 4) * 0.03, inside: true };
      },
    },
    through: {
      set() {
        night();
        aboard(0.02, 1.45 + RUN * 14);
        F.pack.forEach((f) => F.moveFoe(f, land().at(...berth(0, 30))));
      },
      lead: 14,
      step: indoors(0, -8),
      after: midnight(1276),
      cam(t) {
        const { crew } = G();
        return { pos: ofShip(curve([[0, 0.3], [48, -0.2]])(t) + jolt(t, 5) * 0.02, 1.3 + jolt(t, 6) * 0.03, Math.max(-5, crew.pos.z - curve([[0, 1.9], [48, 1.25]])(t))), look: ofShip(crew.pos.x, 1.28 + jolt(t, 7) * 0.03, crew.pos.z), up: G().ship.up, fov: curve([[0, 66], [48, 74]])(t), roll: jolt(t, 8) * 0.03, inside: true };
      },
    },
    scramble: {
      set() {
        night();
        aboard(0, -2.6 + RUN * 14);
        F.pack.forEach((f, n) => F.moveFoe(f, land().at(...berth(-9 + n * 4.5, -22 - (n % 2) * 5))));
      },
      lead: 14,
      marks: { seat: 62 },
      step(i) {
        const { crew } = G();
        if (i < 26) F.keys("forward", "boost");
        else if (i < 46) F.keys("forward");
        else F.keys();
        if (crew.pos.z > -4) headAboard(0.1, -4.4, 0.3);
        else headAboard(0.7, -5.4, 0.3);
      },
      after(i) {
        midnight(1324)(i);
        const { crew } = G();
        // Round the side of the seat, and down into it.
        if (i >= 42) {
          this.from ??= crew.pos.clone();
          this.yaw ??= crew.yaw;
          const k = smooth((i - 42) / 22);
          crew.pos.set(lerp(this.from.x, 0, smooth((i - 46) / 18)), 0, lerp(this.from.z, -5.25, k));
          crew.yaw = lerp(this.yaw, 0, k);
        } else this.from = this.yaw = undefined;
        this.k = smooth((i - 48) / 16);
      },
      pose(t) {
        F.sitting = t < 46 ? null : smooth((t - 48) / 16);
      },
      cam(t) {
        const p = curve([[0, -0.86, 1.62, -6.2], [40, -0.9, 1.5, -5.9], [90, -0.8, 1.42, -6.15]])(t);
        const { crew } = G();
        return { pos: ofShip(p.x, p.y + jolt(t, 2) * 0.012, p.z), look: ofShip(lerp(crew.pos.x, 0, ramp(40, 64, t)), curve([[0, 1.35], [46, 1.2], [66, 1.12], [90, 1.15]])(t), Math.max(crew.pos.z, -5.3) + 0.05), up: G().ship.up, fov: curve([[0, 62], [90, 54]])(t), roll: jolt(t, 6) * 0.02 * (1 - ramp(50, 90, t)), inside: true };
      },
    },
    seat: {
      set() {
        night();
        const { crew } = G();
        crew.mode = "seat";
        crew.yaw = crew.pitch = 0;
        F.hidden = true;
        F.pack.forEach((f, n) => {
          F.moveFoe(f, land().at(...berth([-6, 3, 8, -13, 0.5][n], [-23, -27, -34, -36, -42][n])));
          F.turnFoe(f, by(0, 0, 0));
        });
      },
      after(i) {
        midnight(1414)(i);
        F.pack.forEach((f, n) => {
          const [x, z] = [[-6, 3, 8, -13, 0.5][n], [-23, -27, -34, -36, -42][n]];
          F.moveFoe(f, land().at(...berth(x * (1 - i * 0.002), z + i * 0.045)));
          F.turnFoe(f, by(0, 0, 0), 0.4);
        });
      },
      fade(t) {
        return smooth((t - (82 - 40)) / 38);
      },
      cam(t) {
        const p = curve([[0, 0.05, 1.3, -5.28], [30, 0, 1.22, -5.36], [82, 0, 1.2, -5.42]])(t);
        const a = curve([[0, 0.5, 0.62], [24, 0.08, 0.86], [50, -0.02, 1.02], [82, 0, 1.08]])(t);
        return { pos: ofShip(p.x, p.y + sway(t * 3, 1) * 0.006, p.z), look: ofShip(a.x, a.y, -6.8), up: G().ship.up, fov: curve([[0, 74], [82, 62]])(t), roll: curve([[0, 0.06], [40, 0]])(t), inside: true };
      },
    },
  };

  // ---- What several shots share ---------------------------------------------

  /** The ship turns slowly, so that the giant, `at` in the ship's own axes at the middle of the shot, slides over the glass. */
  function drifting(at, rate) {
    space();
    const { ship } = G();
    const a = v3(...at).normalize();
    const start = new F.Q().setFromUnitVectors(a, S.t);
    // Level with the rings.
    const up = v3(0, 1, 0).applyQuaternion(start);
    const want = S.u.clone().addScaledVector(S.t, -S.u.dot(S.t)).normalize();
    up.addScaledVector(S.t, -up.dot(S.t)).normalize();
    start.premultiply(new F.Q().setFromUnitVectors(up, want));
    ship.pos.copy(S.o);
    const shot = shots[F.name];
    shot.after = (i) => {
      ship.quat.copy(start).multiply(new F.Q().setFromAxisAngle(v3(0, 1, 0), ((i - 56) / 60) * rate * rad));
      ship.pos.copy(S.at(i * 0.5, 0, i));
      ship.vel.set(0, 0, 0);
      ship.burn = 0.3;
    };
    shot.after(-31);
    return shot.after;
  }
  /** Metres ahead of the landing place and to the right of it, as the ship points. */
  function ahead(d, right) {
    return berth(right, -d);
  }
  /** A straight lane between spires, with room for the wings and as many of them near it as there are. */
  function corridor() {
    if (corridor.best) return corridor.best;
    const f = land();
    const { grove, planet } = G().place;
    const all = new Map();
    for (let x = -1500; x <= 900; x += 170) for (let z = -1200; z <= 1200; z += 170) {
      const p = f.at(x, z).normalize();
      for (const s of grove.solids({ x: p.x, y: p.y, z: p.z }, 130)) {
        const o = f.of(v3(s.dir.x, s.dir.y, s.dir.z).multiplyScalar(planet.radius));
        all.set(`${o.x.toFixed(0)}/${o.z.toFixed(0)}`, { x: o.x, z: o.z, r: s.r });
      }
    }
    const list = [...all.values()];
    let best = null;
    for (const deg of [0, 6, 12, 18, 24, 30, 354]) for (let x = -1300; x <= 300; x += 37) for (let z = -900; z <= 900; z += 7) {
      const [dx, dz] = [Math.sin(deg * rad), Math.cos(deg * rad)];
      let near = 0;
      let ok = true;
      for (const s of list) {
        const along = (s.x - x) * dx + (s.z - z) * dz;
        if (along < -90 || along > 330) continue;
        const off = Math.abs((s.x - x) * dz - (s.z - z) * dx) - s.r;
        if (off < 9.5) {
          ok = false;
          break;
        }
        if (off < 24 && along > -10 && along < 260) near += 1 + (24 - off) / 12 + s.r * 0.5;
      }
      if (!ok) continue;
      let steep = 0;
      for (let d = -40; d < 280; d += 40) steep = Math.max(steep, Math.abs(f.of(f.at(x + dx * d, z + dz * d)).y - f.of(f.at(x + dx * (d + 40), z + dz * (d + 40))).y));
      const score = near - steep * 0.7;
      if (!best || score > best.score) best = { x, z, deg, score, near, steep };
    }
    corridor.best = best;
    return best;
  }
  /** On the plain at frame `at`, having walked there. */
  function stroll(x, z, deg) {
    const far = WALK * 29;
    outside(x - Math.sin(deg * rad) * far, z - Math.cos(deg * rad) * far, deg);
  }
  function walking(deg) {
    return () => {
      F.keys("forward");
      G().crew.facing.copy(way(deg));
    };
  }
  /** Where the sun is, by frames since the first shot of the day. One smooth curve over all five. */
  function hour(from) {
    return (i) => time(hours(from + i + 1));
  }
  function hours(t) {
    hours.of ??= curve([[-40, 1110], [0, 1117], [112, 1137], [224, 1162], [448, 1995], [560, 2138], [672, 2232]]);
    return hours.of(t);
  }
  function night() {
    midnight(0)(-1);
    park();
    G().ship.lamp = true;
    F.moon = { dir: giant(), power: 0.55 };
    F.exposure *= 1.35;
    F.bloom *= 0.7;
    F.helmet = Math.min(F.helmet, 0.12);
    F.lamp.power = Math.min(F.lamp.power, 150);
    F.pack = pack();
    for (const f of F.pack) Object.assign(f, { eyes: true, fold: 0 });
  }
  function midnight(from) {
    return (i) => time(2385 + (from + i) * 0.02);
  }
  /** Five of them in a loose arc, the nearest first. */
  function pack() {
    G().sys.enemies.enter();
    return [[-76.5, -0.4], [-82, 7.5], [-86, -7], [-79.5, -8.5], [-91, 2.5]].map(([x, z], n) => {
      const f = F.foe("walker", land().at(x + FAR, z), land().at(-62 + FAR, 2));
      f.lane = [0, 2.6, -2.8, -5.2, 5.4][n];
      f.lag = [0, 2.4, 3.2, 5.6, 6.4][n];
      return f;
    });
  }
  /** Sets the pilot running, with the pack strung out behind. */
  function dash(x, z, deg, to = null, exact = false) {
    const far = exact ? 0 : RUN * 29;
    let d = deg;
    if (to) d = Math.atan2(to[0] - x, to[1] - z) / rad;
    outside(x - Math.sin(d * rad) * far, z - Math.cos(d * rad) * far, d);
    G().crew.vel.copy(way(d)).multiplyScalar(6.2);
    F.placed = false;
  }
  function running(deg) {
    return () => {
      F.keys("forward", "boost");
      G().crew.facing.copy(way(deg));
    };
  }
  function indoors(x, z) {
    return () => {
      F.keys("forward", "boost");
      headAboard(x, z, 0.3);
    };
  }
  /** Where a hunter wants to be: `gap` metres behind the pilot, in its own lane. */
  function slot(f, gap) {
    const { crew } = G();
    const side = v3().crossVectors(crew.facing, land().up);
    return crew.pos.clone().addScaledVector(crew.facing, -(gap + f.lag)).addScaledVector(side, f.lane);
  }
  /** Out of the way of the hull. */
  function round(p) {
    const { ship } = G();
    const l = ship.toLocal(p);
    if (Math.abs(l.x) < 6.4 && l.z > -8.5 && l.z < 8.5) l.x = l.x < 0 ? -6.4 : 6.4;
    return ship.toWorld(l);
  }
  /** Out of the camera's way. */
  function keepOff(p, i, f) {
    const c = shots[F.name].cam(i + 1).pos;
    const d = p.clone().sub(c);
    d.addScaledVector(land().up, -d.dot(land().up));
    const near = d.length();
    return (F.name === "hunter" && p.distanceTo(c) < 3.2 && !f) || near > 3.4 ? p : p.addScaledVector(d, (3.4 - near) / Math.max(near, 0.01));
  }
  function hunt(f, n, speed) {
    const to = slot(f, 5 + n * 0.3).sub(f.pos);
    const far = to.length();
    F.moveFoe(f, f.pos.clone().addScaledVector(to, Math.min(1, speed / Math.max(far, 0.001))));
    F.turnFoe(f, feet(), 0.12);
  }
  function chase(from, gap, close = 0) {
    return (i) => {
      midnight(from)(i);
      F.pack.forEach((f) => {
        const to = round(slot(f, gap - close * i));
        if (!F.placed) {
          F.moveFoe(f, to);
          F.turnFoe(f, feet());
          return;
        }
        F.moveFoe(f, keepOff(f.pos.clone().lerp(to, 0.16), i, F.pack.indexOf(f)));
        F.turnFoe(f, feet(), 0.2);
      });
      F.placed = true;
    };
  }

  for (const c of CUTS) {
    if (!shots[c.id]) throw new Error(`nobody has staged ${c.id}`);
    F.shots[c.id] = Object.assign(shots[c.id], { id: c.id, frames: c.frames });
  }
})();
