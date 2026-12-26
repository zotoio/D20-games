import { beforeAll, describe, expect, it } from "vitest";
import { LAW_IDS, PORTAL_IDS, PORTALS } from "../src/content/dimensions.ts";
import { CIRCUITS } from "../src/content/circuits.ts";
import { DART, FATE, GUN, MIND, PORTAL, WRATH } from "../src/content/tuning.ts";
import { loadPhysics } from "../src/game/chart.ts";
import type { RaceOptions, Race } from "../src/game/race.ts";
import type { StageDef } from "../src/content/tour.ts";
import { buildWorld } from "../src/world/world.ts";
import { allOf, DT, follow, make, none, put, run } from "./drive.ts";

beforeAll(loadPhysics);
const temper = (wrath: number): StageDef => ({ name: "", laps: 3, goal: 1, edge: 0, wrath });
/** The player with one rival `ahead` metres in front, both at speed on open road. */
const duel = (ahead: number, o: Partial<RaceOptions> = {}, on?: Parameters<typeof make>[1]) => {
  const r = make({ rivals: 1, stages: [temper(0)], ...o }, on);
  const rival = r.crafts[1]!;
  put(r, r.player, 1000, 0, 80);
  put(r, rival, 1000 + ahead, 0, 80);
  r.sys.psyche.psi = 1;
  const heard: string[] = [];
  for (const e of ["push", "missile", "fizzle", "hurled", "crash", "portal", "follow", "returned", "warn", "dart", "parry", "hurt", "calm", "hit", "rift"] as const) r.bus.on(e, () => heard.push(e));
  return { r, rival, heard };
};
const press = (r: Race, key: "push" | "missile") => run(r, DT, (c) => Object.assign(c, { throttle: 1, [key]: true }));
const until = (r: Race, done: () => boolean, most = 12) => {
  let t = 0;
  while (!done() && (t += DT) < most) run(r, DT, follow(r));
  return done();
};

describe("mind push", () => {
  it("hurls the nearest rival clear of the road, and costs a share of the mind", () => {
    const { r, rival, heard } = duel(40);
    press(r, "push");
    expect(r.sys.psyche.psi).toBeLessThan(1 - MIND.push.cost + 0.01);
    let far = 0;
    expect(until(r, () => {
      if (rival.fate?.kind === "hurled") far = Math.max(far, Math.abs(rival.pose.x));
      return heard.includes("crash");
    }, 4)).toBe(true);
    expect(far).toBeGreaterThan(r.course.half + 2);
    expect(heard.slice(0, 3)).toEqual(["push", "hurled", "crash"]);
    r.dispose();
  });

  it("goes the way it was given: from the left it throws to the right", () => {
    for (const side of [-1, 1]) {
      const { r, rival } = duel(30);
      put(r, r.player, 1000, side * 5, 80);
      put(r, rival, 1030, -side * 4, 80);
      press(r, "push");
      until(r, () => rival.fate !== null, 2);
      expect(rival.fate!.dir).toBe(-side);
      r.dispose();
    }
  });

  it("ends in a cliff where the land stands high, and over the edge where there is none", () => {
    const crash = (circuit: "canyon" | "astral") => {
      const on = buildWorld(circuit, CIRCUITS[circuit].seed);
      const cliffs: boolean[] = [];
      for (let s = 300; s < on.track.length - 300; s += 170) {
        const { r, rival } = duel(30, {}, on);
        r.bus.on("crash", (e) => cliffs.push(e.cliff));
        put(r, r.player, s, 0, 80);
        put(r, rival, s + 30, 0, 80);
        r.sys.fates.hurl(rival, r.sys.fates.steeper(rival));
        run(r, FATE.tumble + 0.2);
        r.dispose();
      }
      return cliffs;
    };
    const canyon = crash("canyon");
    expect(canyon).toContain(true);
    expect(canyon).toContain(false);
    expect(crash("astral")).not.toContain(true);
  });

  it("brings the rival back on the road, further back and at speed", () => {
    const { r, rival } = duel(40);
    press(r, "push");
    until(r, () => rival.fate !== null, 2);
    expect(until(r, () => rival.fate === null, 6)).toBe(true);
    expect(rival.pose.run).toBeLessThan(r.player.pose.run + 40);
    expect(Math.abs(rival.pose.x)).toBeLessThan(r.course.half);
    expect(rival.ahead).toBeGreaterThan(50);
    expect(rival.wrath).toBeNull();
    expect(rival.grace).toBeGreaterThan(0);
    r.dispose();
  });

  it("does nothing, and takes nothing, without a rival in reach, the strength or the skill", () => {
    const why = (d: ReturnType<typeof duel>) => {
      const out: string[] = [];
      d.r.bus.on("fizzle", (e) => out.push(e.why));
      const { psi } = d.r.sys.psyche;
      press(d.r, "push");
      expect(d.r.sys.psyche.psi).toBeGreaterThanOrEqual(psi);
      d.r.dispose();
      return out[0];
    };
    expect(why(duel(MIND.push.range + 60))).toBe("nobody");
    expect(why(duel(40, { loadout: none }))).toBe("locked");
    const tired = duel(40);
    tired.r.sys.psyche.psi = 0.1;
    expect(why(tired)).toBe("tired");
    const angry = duel(40);
    angry.r.sys.wrathing.enrage(angry.rival);
    expect(why(angry)).toBe("angry");
  });

  it("reaches further with each level", () => {
    const [one, three] = [make({ loadout: allOf(1) }), make({ loadout: allOf(3) })];
    for (const p of ["push", "missile"] as const) expect(three.sys.psyche.range(p)).toBeGreaterThan(one.sys.psyche.range(p) + 30);
    one.dispose();
    three.dispose();
  });
});

describe("portal missile", () => {
  /** Fires, and stops when the portal is open. */
  const open = () => {
    const d = duel(110);
    press(d.r, "missile");
    until(d.r, () => d.heard.includes("portal"), 4);
    return { ...d, portal: d.r.sys.psyche.portals.find((p) => p.live)! };
  };

  it("opens a portal of some theme in front of the rival, who is gone for a while", () => {
    const { r, rival, portal, heard } = open();
    expect(PORTAL_IDS).toContain(portal.kind);
    expect(PORTALS[portal.kind].laws).toContain(portal.law);
    expect(until(r, () => rival.fate?.kind === "swallowed", 2)).toBe(true);
    // The player keeps out of it.
    put(r, r.player, r.player.pose.run, portal.x > 0 ? -9 : 9, 80);
    run(r, 2.4, (c) => Object.assign(c, { throttle: 1, steer: Math.max(-1, Math.min(1, ((portal.x > 0 ? -9 : 9) - r.player.pose.x) * 0.2 - r.player.pose.yaw * 3)) }));
    expect(heard).not.toContain("follow");
    expect(r.course.open).toBe(false);
    until(r, () => rival.fate === null, 4);
    expect(rival.pose.run).toBeLessThan(r.player.pose.run);
    r.dispose();
  });

  it("lets the player follow, into other laws, and find the rival there", () => {
    const { r, rival, portal, heard } = open();
    const { law } = portal;
    const kinds: string[] = [];
    r.bus.on("follow", (e) => kinds.push(e.law));
    expect(until(r, () => {
      if (portal.live) r.player.body.setTranslation({ ...r.player.body.translation(), x: portal.x }, true);
      return heard.includes("follow");
    }, 6)).toBe(true);
    expect(kinds).toEqual([law]);
    expect(until(r, () => r.course.open, 6)).toBe(true);
    expect(until(r, () => r.course.lawId(r.player.pose.run) === law, 6)).toBe(true);
    // The rules are not the ones of the circuit any more.
    until(r, () => {
      const l = r.course.lawAt(r.player.s);
      return l.curl > 0.9 || l.fly > 0.9 || l.pull > 5 || l.grip < 0.6;
    }, 5);
    const l = { ...r.course.lawAt(r.player.s) };
    expect(l.curl + l.fly + l.pull + (1 - l.grip)).toBeGreaterThan(0.3);
    expect(rival.fate).toBeNull();
    // And then the road comes home.
    expect(until(r, () => !r.course.open, 30)).toBe(true);
    expect(r.course.lawAt(r.player.s)).toMatchObject({ curl: 0, fly: 0, pull: 0, grip: 1 });
    r.dispose();
  });

  it("puts the rival ahead of whoever follows", () => {
    const { r, rival, portal, heard } = open();
    until(r, () => rival.fate !== null, 3);
    until(r, () => {
      if (portal.live) r.player.body.setTranslation({ ...r.player.body.translation(), x: portal.x }, true);
      return heard.includes("follow");
    }, 6);
    until(r, () => rival.fate === null, 3);
    expect(rival.pose.run - r.player.pose.run).toBeGreaterThan(FATE.back * 0.6);
    r.dispose();
  });

  it("chooses theme and laws from the seed, and not always the same", () => {
    const seen = new Set<string>();
    const first: string[] = [];
    for (let n = 0; n < 2; n++) {
      const { r, portal } = open();
      first.push(`${portal.kind}/${portal.law}`);
      const { psyche } = r.sys;
      for (let i = 0; i < 14; i++) {
        const rival = r.crafts[1]!;
        Object.assign(rival, { fate: null, wrath: null, grace: 0 });
        put(r, r.player, 1000, -9, 80);
        put(r, rival, 1060, 5, 80);
        psyche.psi = 1;
        for (const p of psyche.portals) p.live = false;
        press(r, "missile");
        run(r, 0.9);
        const p = psyche.portals.find((o) => o.live);
        if (p) seen.add(`${p.kind}/${p.law}`);
      }
      r.dispose();
    }
    expect(first[0]).toBe(first[1]);
    expect(seen.size).toBeGreaterThan(3);
    for (const s of seen) expect(LAW_IDS).toContain(s.split("/")[1]);
  });

  it("closes after a while", () => {
    const { r, portal } = open();
    put(r, r.player, 200, 0, 0);
    run(r, PORTAL.life + 0.1, (c) => Object.assign(c, { throttle: 0 }));
    expect(portal.live).toBe(false);
    r.dispose();
  });
});

describe("those who come back stronger", () => {
  /** A rival who has been hurled `times` times and is back, `ahead` metres in front. */
  const back = (times: number, ahead = 60) => {
    const d = duel(ahead, { stages: [temper(1)] });
    for (let i = 0; i < times; i++) {
      put(d.r, d.rival, d.r.player.pose.run + ahead, 0, 80);
      d.r.sys.fates.hurl(d.rival, 1);
      until(d.r, () => d.rival.fate === null, 6);
    }
    put(d.r, d.rival, d.r.player.pose.run + ahead, 0, 80);
    d.heard.length = 0;
    return d;
  };

  it("are angry, quicker, and take more to calm each time", () => {
    const [calm, once, thrice] = [duel(60), back(1), back(3)];
    for (const d of [calm, once, thrice]) d.r.sys.pilots.tick(DT);
    expect(once.rival.wrath).not.toBeNull();
    expect(once.rival.pace).toBeGreaterThan(calm.rival.pace);
    expect(thrice.rival.pace).toBeGreaterThan(once.rival.pace);
    expect(thrice.rival.wrath!.hits).toBeGreaterThan(once.rival.wrath!.hits);
    for (const d of [calm, once, thrice]) d.r.dispose();
  });

  it("are not always angry the first time, and always the second", () => {
    const d = duel(60, { stages: [temper(0)] });
    for (const angry of [false, true]) {
      d.r.sys.fates.hurl(d.rival, 1);
      until(d.r, () => d.rival.fate === null, 6);
      expect(d.rival.wrath !== null).toBe(angry);
    }
    d.r.dispose();
  });

  it("warn in good time before anything is thrown, and say from where", () => {
    for (const ahead of [60, -60]) {
      const { r, heard } = back(1, ahead);
      const at: Record<string, number> = {};
      let behind: boolean | null = null;
      r.bus.on("warn", (e) => {
        at.warn ??= r.time;
        behind ??= e.behind;
      });
      r.bus.on("dart", () => (at.dart ??= r.time));
      expect(until(r, () => heard.includes("dart"), 10)).toBe(true);
      expect(at.dart! - at.warn!).toBeGreaterThan(WRATH.warn * 0.95);
      expect(behind).toBe(ahead < 0);
      r.dispose();
    }
  });

  it("hit whoever does nothing: speed and gauge go, and the road is kept", () => {
    const { r, heard } = back(1, -50);
    r.player.gauge = 0.5;
    let before = 0;
    let after = 0;
    r.bus.on("hurt", () => {
      before = r.player.ahead;
      after = -r.player.body.linvel().z;
    });
    // Darts home in slowly, so a straight course is what they need.
    expect(until(r, () => heard.includes("hurt"), 20)).toBe(true);
    expect(after).toBeLessThan(before * 0.75);
    expect(r.player.gauge).toBeLessThan(0.65);
    expect(r.player.fate).toBeNull();
    expect(Math.abs(r.player.pose.x)).toBeLessThan(r.course.half);
    expect(r.player.grace).toBeGreaterThan(DART.grace - 0.1);
    r.dispose();
  });

  it("have their darts shot down, and are shot until calm", () => {
    const { r, rival, heard } = back(1);
    const drive = follow(r);
    let t = 0;
    while (!heard.includes("dart") && (t += DT) < 10) run(r, DT, drive);
    while (rival.wrath && (t += DT) < 25) run(r, DT, (c) => {
      drive(c);
      c.fire = true;
    });
    expect(heard).toContain("parry");
    expect(heard).not.toContain("hurt");
    expect(heard).toContain("calm");
    expect(rival.wrath).toBeNull();
    r.dispose();
  });

  it("are calmed at once by a ram with a boost, and not by one without", () => {
    for (const boost of [0, 1]) {
      const { r, rival } = back(1);
      r.player.kick(boost, 10);
      r.bus.emit("bump", { a: r.player, b: rival, hard: WRATH.ram + 1 });
      expect(rival.wrath === null).toBe(boost === 1);
      r.dispose();
    }
  });

  it("give up in the end, one at a time, with few darts in the air", () => {
    const r = make({ rivals: 6, stages: [temper(1)] });
    put(r, r.player, 1000, 0, 80);
    r.crafts.slice(1).forEach((c, i) => {
      put(r, c, 1060 + i * 14, 0, 80);
      c.wronged = 2;
      r.sys.wrathing.enrage(c);
    });
    for (let t = 0; t < WRATH.lasts + 1; t += DT) {
      run(r, DT, follow(r));
      expect(r.crafts.filter((c) => c.wrath?.mood === "warn").length).toBeLessThanOrEqual(1);
      const live = r.sys.wrathing.darts.filter((d) => d.live);
      expect(new Set(live.map((d) => d.from)).size).toBeLessThanOrEqual(1);
      expect(live.length).toBeLessThanOrEqual(3);
    }
    expect(r.crafts.every((c) => c.wrath === null)).toBe(true);
    r.dispose();
  });
});

describe("the gun", () => {
  it("does not move a calm rival off the road, and never touches the mind", () => {
    const { r, rival, heard } = duel(25);
    const { psi } = r.sys.psyche;
    run(r, 1.5, (c) => Object.assign(c, { throttle: 1, fire: true }));
    expect(heard).toContain("hit");
    expect(rival.fate).toBeNull();
    expect(r.sys.psyche.psi).toBeGreaterThanOrEqual(psi);
    r.dispose();
  });
  it("breaks crystals on the circuit", () => {
    const r = make();
    const t = r.sys.breaking.targets.find((o) => o.kind === "crystal" && r.course.along(o.s) < 0 && o.s > 100)!;
    put(r, r.player, t.s - 70, t.x, 70);
    let far = 0;
    r.bus.on("shatter", (e) => (far ||= e.s - r.player.s));
    run(r, 0.5, (c) => Object.assign(c, { fire: true }));
    expect(far).toBeGreaterThan(20);
    r.dispose();
  });
  it("fires in a steady rhythm from a fixed store", () => {
    const r = make();
    put(r, r.player, 1000, 0, 60);
    let shots = 0;
    r.bus.on("shot", () => shots++);
    run(r, 2, (c) => Object.assign(c, { throttle: 1, fire: true }));
    expect(shots).toBeGreaterThan(2 / GUN.every - 2);
    expect(shots).toBeLessThan(2 / GUN.every + 2);
    expect(r.sys.gunning.bolts).toHaveLength(GUN.most);
    r.dispose();
  });
});
