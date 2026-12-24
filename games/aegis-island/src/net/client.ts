import { z } from "zod";
import { PROTOCOL, RELAY_IDS, WS_PATH } from "../../server/protocol.mjs";

const n = z.number().finite();
const v3 = z.tuple([n, n, n]);
const pose = z.tuple([n, n, n, n, n, n, n]);
const card = z.object({ id: z.string().max(24), name: z.string().max(16), kills: n, deaths: n });
const vehicle = z.object({ id: z.string().max(24), driver: z.string().max(24).nullable(), p: pose });

/** The server is trusted more than a peer, but peers' data passes through it, so shapes are checked here too. */
const serverMessage = z.discriminatedUnion("t", [
  z.object({ t: z.literal("welcome"), id: z.string(), room: z.string(), seed: n, pvp: z.boolean(), players: z.array(card), relays: z.array(z.enum(RELAY_IDS)), vehicles: z.array(vehicle) }),
  z.object({ t: z.literal("joined"), ...card.shape }),
  z.object({ t: z.literal("left"), id: z.string() }),
  z.object({ t: z.literal("snap"), l: z.array(z.tuple([z.string(), n, n, n, n, n, z.string(), n, z.string().nullable(), pose.nullable(), n, n, n])).max(16) }),
  z.object({ t: z.literal("shot"), id: z.string(), w: z.string(), o: v3, e: v3 }),
  z.object({ t: z.literal("boom"), id: z.string(), p: v3, r: n, k: z.enum(["arc", "emp", "wreck"]) }),
  z.object({ t: z.literal("hp"), hp: n, sh: n, by: z.string().nullable() }),
  z.object({ t: z.literal("kill"), id: z.string(), by: z.string().nullable(), score: z.array(card) }),
  z.object({ t: z.literal("spawn"), hp: n, sh: n }),
  z.object({ t: z.literal("ai"), id: z.string(), l: z.array(z.tuple([z.string(), n, n, n, n, n, n, n])).max(24) }),
  z.object({ t: z.literal("aihit"), by: z.string(), id: z.string(), dmg: n }),
  z.object({ t: z.literal("aifx"), o: v3, e: v3 }),
  z.object({ t: z.literal("veh"), ...vehicle.shape }),
  z.object({ t: z.literal("relay"), id: z.enum(RELAY_IDS), by: z.string() }),
  z.object({ t: z.literal("pong"), c: n }),
  z.object({ t: z.literal("error"), code: z.string() }),
]);
export type ServerMessage = z.infer<typeof serverMessage>;
export type Welcome = Extract<ServerMessage, { t: "welcome" }>;
export type Card = z.infer<typeof card>;

export interface JoinOptions {
  room: string;
  name: string;
  seed: number;
  pvp: boolean;
}

export type LinkState = "connecting" | "online" | "retrying" | "offline";

const RETRIES = [500, 1500, 3000, 6000, 10000];
const CONNECT_TIMEOUT = 6000;

/** One WebSocket to the island hub, with reconnects. After the last retry the game carries on alone. */
export class NetClient {
  state: LinkState = "connecting";
  id = "";
  ping = 0;
  onMessage: (m: ServerMessage) => void = () => undefined;
  onState: (s: LinkState) => void = () => undefined;
  private ws: WebSocket | null = null;
  private attempt = 0;
  private closed = false;
  private retry = 0;
  private beat = 0;
  private readonly join: JoinOptions;

  constructor(join: JoinOptions) {
    this.join = join;
  }

  static url(): string {
    const u = new URL(WS_PATH, location.origin);
    u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
    return u.href;
  }

  /** Resolves with the room's state, or rejects if the hub cannot be reached at all. */
  connect(): Promise<Welcome> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(NetClient.url());
      } catch {
        reject(new Error("The multiplayer server could not be reached."));
        return;
      }
      this.ws = ws;
      const fail = (text: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        ws.close();
        reject(new Error(text));
      };
      const timer = setTimeout(() => fail("The multiplayer server did not answer."), CONNECT_TIMEOUT);
      ws.onopen = () => ws.send(JSON.stringify({ t: "join", v: PROTOCOL, ...this.join }));
      ws.onerror = () => fail("The multiplayer server could not be reached.");
      ws.onclose = () => {
        fail("The multiplayer server closed the connection.");
        if (this.ws === ws && this.state === "online") this.lost();
      };
      ws.onmessage = (e) => {
        let raw: unknown;
        try {
          raw = JSON.parse(String(e.data));
        } catch {
          return;
        }
        const r = serverMessage.safeParse(raw);
        if (!r.success) return;
        const m = r.data;
        if (m.t === "welcome" && !settled) {
          settled = true;
          clearTimeout(timer);
          this.id = m.id;
          this.attempt = 0;
          this.set("online");
          window.clearInterval(this.beat);
          this.beat = window.setInterval(() => this.send({ t: "ping", c: Math.round(performance.now()) }), 5000);
          resolve(m);
          return;
        }
        if (m.t === "error" && !settled) {
          fail(m.code === "room-full" ? "That room is full." : m.code === "version" ? "This page is out of date. Reload it to play online." : m.code === "server-full" ? "The server is full." : "The room refused the connection.");
          return;
        }
        if (m.t === "pong") this.ping = performance.now() - m.c;
        else this.onMessage(m);
      };
    });
  }

  private set(s: LinkState): void {
    this.state = s;
    this.onState(s);
  }

  private lost(): void {
    window.clearInterval(this.beat);
    if (this.closed) return;
    const wait = RETRIES[this.attempt++];
    if (wait === undefined) {
      this.set("offline");
      return;
    }
    this.set("retrying");
    this.retry = window.setTimeout(() => {
      this.connect().then((w) => this.onMessage(w), () => this.lost());
    }, wait);
  }

  send(m: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN && this.state === "online" && this.ws.bufferedAmount < 256 * 1024) this.ws.send(JSON.stringify(m));
  }

  close(): void {
    this.closed = true;
    window.clearTimeout(this.retry);
    window.clearInterval(this.beat);
    this.state = "offline";
    this.ws?.close();
    this.ws = null;
  }
}
