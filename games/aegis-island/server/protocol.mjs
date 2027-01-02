import { z } from "zod";

/** Bumped whenever client and server stop understanding each other. */
export const PROTOCOL = 3;
export const WS_PATH = "/api/ws";
export const MAX_PLAYERS = 16;
export const RELAY_IDS = /** @type {const} */ (["city", "rainforest", "caves", "nexus"]);

/** Upper bounds per weapon: damage of one hit and sustained hits per second. The server enforces both. */
export const HIT_LIMITS = /** @type {const} */ ({
  pistol: { damage: 90, rate: 8, range: 180 },
  rifle: { damage: 120, rate: 13, range: 420 },
  hmg: { damage: 120, rate: 16, range: 420 },
  scatter: { damage: 600, rate: 2.2, range: 90 },
  rail: { damage: 520, rate: 1.4, range: 900 },
  flame: { damage: 40, rate: 18, range: 24 },
  arc: { damage: 500, rate: 2.5, range: 320 },
  turret: { damage: 26, rate: 14, range: 420 },
  ram: { damage: 140, rate: 2, range: 14 },
  emp: { damage: 30, rate: 1, range: 26 },
});

const num = z.number().finite();
const coord = num.min(-3000).max(3000);
const vec3 = z.tuple([coord, coord, coord]);
const unit = num.min(-1.01).max(1.01);
const angle = num.min(-20).max(20);
const id = z.string().regex(/^[a-z0-9-]{1,24}$/);
const weapon = z.enum(/** @type {[keyof typeof HIT_LIMITS]} */ (Object.keys(HIT_LIMITS)));
/** A place in one of the content tables, such as an enemy kind or state. Readers skip any they do not know. */
const index = z.number().int().min(0).max(63);
const pose = z.tuple([coord, coord, coord, unit, unit, unit, unit]);

export const clientMessage = z.discriminatedUnion("t", [
  z.strictObject({
    t: z.literal("join"),
    v: z.number().int(),
    room: z.string().regex(/^[A-Z0-9]{3,8}$/),
    name: z.string().trim().min(1).max(16).regex(/^[\p{L}\p{N} _.-]+$/u),
    seed: z.number().int().min(0).max(0xffffffff),
    pvp: z.boolean(),
  }),
  z.strictObject({
    t: z.literal("state"),
    p: vec3,
    yaw: angle,
    pitch: angle,
    w: weapon,
    /** Bit flags: 1 crouch, 2 sprint, 4 airborne, 8 aiming, 16 headlights, 32 cloaked by a cave. */
    f: z.number().int().min(0).max(255),
    veh: id.nullable(),
    vp: pose.nullable(),
    vv: num.min(-120).max(120),
  }),
  z.strictObject({ t: z.literal("shot"), w: weapon, o: vec3, e: vec3 }),
  z.strictObject({ t: z.literal("boom"), p: vec3, r: num.min(0.5).max(16), k: z.enum(["arc", "emp", "wreck"]) }),
  z.strictObject({ t: z.literal("hit"), target: id, w: weapon, dmg: num.min(0).max(400) }),
  z.strictObject({ t: z.literal("hurt"), dmg: num.min(0).max(1000) }),
  z.strictObject({ t: z.literal("heal"), hp: num.min(0).max(100), sh: num.min(0).max(150) }),
  z.strictObject({ t: z.literal("respawn"), p: vec3 }),
  z.strictObject({
    t: z.literal("ai"),
    /** [id, kind, x, y, z, yaw, health fraction, state] */
    l: z.array(z.tuple([id, index, coord, coord, coord, angle, num.min(0).max(1), index])).max(24),
  }),
  z.strictObject({ t: z.literal("aihit"), owner: id, id, dmg: num.min(0).max(400) }),
  z.strictObject({ t: z.literal("aidmg"), target: id, dmg: num.min(0).max(80) }),
  z.strictObject({ t: z.literal("aifx"), o: vec3, e: vec3 }),
  z.strictObject({ t: z.literal("veh"), id, on: z.boolean(), p: pose }),
  z.strictObject({ t: z.literal("relay"), id: z.enum(RELAY_IDS) }),
  z.strictObject({ t: z.literal("ping"), c: num }),
]);
