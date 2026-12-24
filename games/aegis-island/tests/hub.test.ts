import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachHub } from "../server/hub.mjs";
import { PROTOCOL, WS_PATH } from "../server/protocol.mjs";

let server: http.Server;
let hub: ReturnType<typeof attachHub>;
let url: string;
beforeAll(async () => {
  server = http.createServer();
  hub = attachHub(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}${WS_PATH}`;
});
afterAll(() => {
  for (const ws of hub.wss.clients) ws.terminate();
  server.close();
});

type Msg = Record<string, any>;
class Client {
  readonly ws = new WebSocket(url);
  readonly inbox: Msg[] = [];
  closed = 0;
  private waiting: (() => void)[] = [];
  constructor() {
    this.ws.on("message", (d) => this.wake(() => this.inbox.push(JSON.parse(String(d)))));
    this.ws.on("close", (c) => this.wake(() => (this.closed = c)));
    this.ws.on("error", () => {});
  }
  private wake(f: () => void) {
    f();
    this.waiting.splice(0).forEach((w) => w());
  }
  async until<T>(f: () => T | undefined | false): Promise<T> {
    for (;;) {
      const v = f();
      if (v) return v;
      await new Promise<void>((r) => this.waiting.push(r));
    }
  }
  next = (t: string, ok: (m: Msg) => boolean = () => true) => this.until(() => this.inbox.find((m) => m.t === t && ok(m)));
  send = (m: unknown) => this.ws.send(typeof m === "string" ? m : JSON.stringify(m));
  async open() {
    if (this.ws.readyState !== WebSocket.OPEN) await new Promise((r) => this.ws.once("open", r));
  }
  async join(room: string, name: string, pvp = true, seed = 5) {
    await this.open();
    this.send({ t: "join", v: PROTOCOL, room, name, seed, pvp });
    return this.next("welcome");
  }
  state = (x: number) => this.send({ t: "state", p: [x, 5, 0], yaw: 0, pitch: 0, w: "rifle", f: 0, veh: null, vp: null, vv: 0 });
}

const pair = async (room: string, pvp = true) => {
  const a = new Client();
  const b = new Client();
  const wa = await a.join(room, "Ada", pvp, 77);
  const wb = await b.join(room, "Bo", !pvp, 99);
  a.state(0);
  b.state(10);
  await a.next("snap", (m) => m.l.length === 2);
  return { a, b, ida: wa.id as string, idb: wb.id as string, wb };
};

describe("multiplayer hub", () => {
  it("shares the first player's seed and rules with everyone who joins", async () => {
    const { a, wb } = await pair("SEED");
    expect(wb.seed).toBe(77);
    expect(wb.pvp).toBe(true);
    expect((await a.next("joined")).name).toBe("Bo");
  });

  it("relays gunfire, vehicles and relay progress, and frees the seat when a driver leaves", async () => {
    const { a, b, ida } = await pair("SHARE");
    a.send({ t: "shot", w: "rifle", o: [0, 1, 0], e: [9, 1, 0] });
    expect((await b.next("shot")).id).toBe(ida);
    a.send({ t: "veh", id: "rover-camp", on: true, p: [0, 1, 0, 0, 0, 0, 1] });
    expect((await b.next("veh")).driver).toBe(ida);
    b.send({ t: "veh", id: "rover-camp", on: true, p: [9, 1, 0, 0, 0, 0, 1] });
    await b.next("veh", (m) => m.driver === ida && m.p[0] === 0);
    a.send({ t: "relay", id: "nexus" });
    a.send({ t: "relay", id: "city" });
    expect((await b.next("relay")).id).toBe("city");
    a.ws.close();
    await b.next("veh", (m) => m.driver === null);
    await b.next("left");
  });

  it("caps damage and fire rate no matter what a client claims", async () => {
    const { a, b, idb } = await pair("FAIR");
    await new Promise((r) => setTimeout(r, 2600));
    for (let i = 0; i < 3; i++) a.send({ t: "hit", target: idb, w: "rail", dmg: 400 });
    const hp = await b.next("hp");
    expect(hp.hp).toBe(0);
    expect((await a.next("kill")).id).toBe(idb);
    a.send({ t: "relay", id: "caves" });
    await b.next("relay");
    expect(b.inbox.filter((m) => m.t === "hp")).toHaveLength(1);
  });

  it("ignores player damage when the room is co-op", async () => {
    const { a, b, idb } = await pair("COOP", false);
    await new Promise((r) => setTimeout(r, 2600));
    a.send({ t: "hit", target: idb, w: "rail", dmg: 100 });
    a.send({ t: "relay", id: "city" });
    await b.next("relay");
    expect(b.inbox.some((m) => m.t === "hp")).toBe(false);
  });

  it("drops teleports", async () => {
    const { a, b, ida } = await pair("WARP");
    a.state(2500);
    a.send({ t: "relay", id: "city" });
    await b.next("relay");
    const count = b.inbox.length;
    await b.until(() => b.inbox.length > count + 2);
    const last = b.inbox.filter((m) => m.t === "snap").at(-1)!;
    expect(last.l.find((r: unknown[]) => r[0] === ida)[1]).toBe(0);
  });

  it("answers junk with an error and then hangs up", async () => {
    const c = new Client();
    await c.join("JUNK", "Cy");
    for (let i = 0; i < 14; i++) c.send(i % 2 ? "{nope" : { t: "state", p: ["x"] });
    await c.next("error");
    expect(await c.until(() => c.closed)).toBe(4002);
  });

  it("refuses oversized frames, bad names and other protocol versions", async () => {
    const big = new Client();
    await big.join("BIG", "Dee");
    big.send("x".repeat(20_000));
    expect(await big.until(() => big.closed)).toBe(1009);
    const old = new Client();
    await old.open();
    old.send({ t: "join", v: PROTOCOL, room: "OLD", name: "<b>hi</b>", seed: 1, pvp: true });
    await old.next("error", (m) => m.code === "bad-message");
    old.send({ t: "join", v: PROTOCOL + 1, room: "OLD", name: "Eve", seed: 1, pvp: true });
    expect(await old.until(() => old.closed)).toBe(4003);
  });
});
