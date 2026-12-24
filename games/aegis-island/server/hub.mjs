import { randomBytes } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { HIT_LIMITS, MAX_PLAYERS, PROTOCOL, WS_PATH, clientMessage } from "./protocol.mjs";

const MAX_CONNECTIONS = 128;
const MAX_ROOMS = 40;
const SNAP_MS = 66;
const JOIN_TIMEOUT_MS = 10_000;
const MSGS_PER_SECOND = 90;
const MSG_BURST = 180;
/** Fastest legal travel is a boosting skiff; anything beyond this is dropped, not relayed. */
const MAX_SPEED = 75;
const RESPAWN_MS = 2500;
const SPAWN_SHIELD_MS = 2500;

/**
 * @typedef {object} Player
 * @property {string} id
 * @property {string} name
 * @property {WebSocket} ws
 * @property {number} hp
 * @property {number} sh
 * @property {number} kills
 * @property {number} deaths
 * @property {number} diedAt
 * @property {number} spawnedAt
 * @property {any} state
 * @property {number} stateAt
 * @property {number} strikes
 * @property {Map<string, { tokens: number, at: number }>} hits
 *
 * @typedef {object} Room
 * @property {string} code
 * @property {number} seed
 * @property {boolean} pvp
 * @property {Map<string, Player>} players
 * @property {Set<string>} relays
 * @property {Map<string, { driver: string | null, p: number[] }>} vehicles
 */

/** Attaches the multiplayer hub to an HTTP server. Upgrades on other paths are left to their owners. @param {import("node:http").Server} httpServer */
export function attachHub(httpServer) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024, perMessageDeflate: false });
  /** @type {Map<string, Room>} */
  const rooms = new Map();

  httpServer.on("upgrade", (req, socket, head) => {
    const path = (req.url ?? "").split("?")[0];
    if (path !== WS_PATH) return;
    if (wss.clients.size >= MAX_CONNECTIONS) {
      socket.end("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => connect(ws));
  });

  const timer = setInterval(() => {
    for (const room of rooms.values()) snapshot(room);
  }, SNAP_MS);
  timer.unref();

  const alive = new WeakSet();
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.has(ws)) {
        ws.terminate();
        continue;
      }
      alive.delete(ws);
      ws.ping();
    }
  }, 20_000);
  heartbeat.unref();

  httpServer.on("close", () => {
    clearInterval(timer);
    clearInterval(heartbeat);
    wss.close();
  });

  /** @param {WebSocket} ws @param {unknown} msg */
  const send = (ws, msg) => {
    // A client that cannot keep up loses frames instead of growing an unbounded buffer here.
    if (ws.readyState === WebSocket.OPEN && ws.bufferedAmount < 512 * 1024) ws.send(JSON.stringify(msg));
  };
  /** @param {Room} room @param {unknown} msg @param {string} [except] */
  const cast = (room, msg, except) => {
    for (const p of room.players.values()) if (p.id !== except) send(p.ws, msg);
  };

  /** @param {Room} room */
  function snapshot(room) {
    if (room.players.size < 2) return;
    const list = [];
    for (const p of room.players.values()) {
      if (!p.state) continue;
      const s = p.state;
      list.push([p.id, s.p[0], s.p[1], s.p[2], s.yaw, s.pitch, s.w, s.f, s.veh, s.vp, s.vv, Math.round(p.hp), Math.round(p.sh)]);
    }
    cast(room, { t: "snap", l: list });
  }

  /** @param {Player} p */
  const card = (p) => ({ id: p.id, name: p.name, kills: p.kills, deaths: p.deaths });

  /** @param {Room} room @param {Player} victim @param {number} dmg @param {string | null} by */
  function damage(room, victim, dmg, by) {
    const now = Date.now();
    if (victim.hp <= 0 || now - victim.spawnedAt < SPAWN_SHIELD_MS) return;
    const absorbed = Math.min(victim.sh, dmg);
    victim.sh -= absorbed;
    victim.hp = Math.max(0, victim.hp - (dmg - absorbed));
    send(victim.ws, { t: "hp", hp: victim.hp, sh: victim.sh, by });
    if (victim.hp > 0) return;
    victim.deaths++;
    victim.diedAt = now;
    const killer = by && by !== victim.id ? room.players.get(by) : undefined;
    if (killer) killer.kills++;
    cast(room, { t: "kill", id: victim.id, by: killer?.id ?? null, score: [...room.players.values()].map(card) });
  }

  /** Token bucket per weapon, so a modified client cannot exceed real fire rates. @param {Player} p @param {keyof typeof HIT_LIMITS} w */
  function hitAllowed(p, w) {
    const { rate } = HIT_LIMITS[w];
    const now = Date.now();
    const b = p.hits.get(w) ?? { tokens: rate, at: now };
    b.tokens = Math.min(Math.max(2, rate), b.tokens + ((now - b.at) / 1000) * rate);
    b.at = now;
    p.hits.set(w, b);
    if (b.tokens < 1) return false;
    b.tokens--;
    return true;
  }

  /** @param {WebSocket} ws */
  function connect(ws) {
    /** @type {Room | null} */
    let room = null;
    /** @type {Player | null} */
    let me = null;
    let tokens = MSG_BURST;
    let at = Date.now();
    let bad = 0;
    alive.add(ws);
    ws.on("pong", () => alive.add(ws));
    ws.on("error", () => ws.terminate());
    const joinTimer = setTimeout(() => {
      if (!me) ws.close(4001, "join timeout");
    }, JOIN_TIMEOUT_MS);

    ws.on("message", (data, isBinary) => {
      const now = Date.now();
      tokens = Math.min(MSG_BURST, tokens + ((now - at) / 1000) * MSGS_PER_SECOND);
      at = now;
      if (tokens < 1) {
        if (++bad > 200) ws.close(4008, "rate limit");
        return;
      }
      tokens--;
      let raw;
      try {
        raw = isBinary ? null : JSON.parse(data.toString());
      } catch {
        raw = null;
      }
      const parsed = clientMessage.safeParse(raw);
      if (!parsed.success) {
        if (++bad > 12) ws.close(4002, "bad message");
        else send(ws, { t: "error", code: "bad-message" });
        return;
      }
      const m = parsed.data;
      if (m.t === "ping") {
        send(ws, { t: "pong", c: m.c });
        return;
      }
      if (m.t === "join") {
        if (me) return;
        if (m.v !== PROTOCOL) {
          send(ws, { t: "error", code: "version" });
          ws.close(4003, "version");
          return;
        }
        let r = rooms.get(m.room);
        if (!r) {
          if (rooms.size >= MAX_ROOMS) {
            send(ws, { t: "error", code: "server-full" });
            ws.close(4004, "server full");
            return;
          }
          r = { code: m.room, seed: m.seed, pvp: m.pvp, players: new Map(), relays: new Set(), vehicles: new Map() };
          rooms.set(m.room, r);
        }
        if (r.players.size >= MAX_PLAYERS) {
          send(ws, { t: "error", code: "room-full" });
          ws.close(4005, "room full");
          return;
        }
        clearTimeout(joinTimer);
        me = { id: `p${randomBytes(4).toString("hex")}`, name: m.name, ws, hp: 100, sh: 50, kills: 0, deaths: 0, diedAt: 0, spawnedAt: now, state: null, stateAt: 0, strikes: 0, hits: new Map() };
        room = r;
        r.players.set(me.id, me);
        send(ws, {
          t: "welcome",
          id: me.id,
          room: r.code,
          seed: r.seed,
          pvp: r.pvp,
          players: [...r.players.values()].map(card),
          relays: [...r.relays],
          vehicles: [...r.vehicles].map(([id, v]) => ({ id, driver: v.driver, p: v.p })),
        });
        cast(r, { t: "joined", ...card(me) }, me.id);
        return;
      }
      if (!me || !room) return;
      handle(room, me, m, now);
    });

    ws.on("close", () => {
      clearTimeout(joinTimer);
      if (!me || !room) return;
      room.players.delete(me.id);
      for (const [id, v] of room.vehicles) {
        if (v.driver !== me.id) continue;
        v.driver = null;
        cast(room, { t: "veh", id, driver: null, p: v.p });
      }
      cast(room, { t: "left", id: me.id });
      if (room.players.size === 0) rooms.delete(room.code);
    });
  }

  /** @param {Room} room @param {Player} me @param {any} m @param {number} now */
  function handle(room, me, m, now) {
    switch (m.t) {
      case "state": {
        if (me.hp <= 0) return;
        if (me.state) {
          const [x, y, z] = me.state.p;
          const d = Math.hypot(m.p[0] - x, m.p[1] - y, m.p[2] - z);
          const dt = Math.max(0.05, (now - me.stateAt) / 1000);
          if (d > 6 + dt * MAX_SPEED && ++me.strikes < 12) return;
        }
        me.strikes = 0;
        me.state = m;
        me.stateAt = now;
        if (m.veh && m.vp) {
          const v = room.vehicles.get(m.veh);
          if (v?.driver === me.id) v.p = m.vp;
        }
        return;
      }
      case "shot":
        if (me.hp > 0) cast(room, { t: "shot", id: me.id, w: m.w, o: m.o, e: m.e }, me.id);
        return;
      case "boom":
        cast(room, { t: "boom", id: me.id, p: m.p, r: m.r, k: m.k }, me.id);
        return;
      case "hit": {
        const victim = room.players.get(m.target);
        if (!room.pvp || !victim || victim === me || me.hp <= 0 || !me.state || !victim.state) return;
        const w = /** @type {keyof typeof HIT_LIMITS} */ (m.w);
        const lim = HIT_LIMITS[w];
        const d = Math.hypot(me.state.p[0] - victim.state.p[0], me.state.p[1] - victim.state.p[1], me.state.p[2] - victim.state.p[2]);
        if (d > lim.range + 10 || !hitAllowed(me, w)) return;
        damage(room, victim, Math.min(m.dmg, lim.damage), me.id);
        return;
      }
      case "hurt":
        damage(room, me, m.dmg, null);
        return;
      case "heal":
        if (me.hp <= 0) return;
        me.hp = Math.min(100, Math.max(me.hp, m.hp));
        me.sh = Math.min(150, Math.max(me.sh, m.sh));
        return;
      case "respawn":
        if (me.hp > 0 || now - me.diedAt < RESPAWN_MS) return;
        me.hp = 100;
        me.sh = 50;
        me.spawnedAt = now;
        me.state = null;
        send(me.ws, { t: "spawn", hp: me.hp, sh: me.sh });
        return;
      case "ai":
        cast(room, { t: "ai", id: me.id, l: m.l }, me.id);
        return;
      case "aihit": {
        const owner = room.players.get(m.owner);
        if (owner && owner !== me) send(owner.ws, { t: "aihit", by: me.id, id: m.id, dmg: m.dmg });
        return;
      }
      case "aidmg": {
        const victim = room.players.get(m.target);
        if (victim && victim !== me) damage(room, victim, m.dmg, null);
        return;
      }
      case "aifx":
        cast(room, { t: "aifx", o: m.o, e: m.e }, me.id);
        return;
      case "veh": {
        if (!room.vehicles.has(m.id) && room.vehicles.size >= 24) return;
        const v = room.vehicles.get(m.id) ?? { driver: null, p: m.p };
        if (v.driver && v.driver !== me.id) {
          send(me.ws, { t: "veh", id: m.id, driver: v.driver, p: v.p });
          return;
        }
        v.driver = m.on ? me.id : null;
        v.p = m.p;
        room.vehicles.set(m.id, v);
        cast(room, { t: "veh", id: m.id, driver: v.driver, p: v.p });
        return;
      }
      case "relay":
        if (room.relays.has(m.id) || (m.id === "nexus" && room.relays.size < 3)) return;
        room.relays.add(m.id);
        cast(room, { t: "relay", id: m.id, by: me.id });
        return;
      default:
    }
  }

  return { wss, rooms };
}
