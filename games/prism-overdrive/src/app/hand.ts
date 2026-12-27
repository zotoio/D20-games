import type { HandLandmarker } from "@mediapipe/tasks-vision";
import { damp } from "@demos/core";
import { type Dot, type Reading, readHands } from "./gesture.ts";

/** Seconds between two looks at the camera, seconds without a hand before the stick centres, and before the game stops to wait. */
const EVERY = 1 / 30;
const LOOSE = 0.25;
const LOST = 1.6;
const BONES: readonly (readonly number[])[] = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17]];

/** Why the camera cannot be used, in words for the player. */
function reason(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "The browser was not allowed to use the camera.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No camera was found.";
  if (name === "NotReadableError") return "Another program is using the camera.";
  return "Hand tracking could not start here.";
}

/**
 * Steering by hand, through the player's own camera. It is off until asked for. The pictures go from the camera to a
 * model in this page and nowhere else: the page's own security policy lets it talk to no other machine.
 */
export class Hand {
  steer = 0;
  drift = false;
  /** Set when a fist is made, until someone takes it. */
  overdrive = false;
  /** Seconds since a hand was last seen. */
  away = 0;
  readonly canvas = document.createElement("canvas");
  private model: HandLandmarker | null = null;
  private stream: MediaStream | null = null;
  private readonly video = document.createElement("video");
  private last: Pick<Reading, "pinch" | "fist"> = { pinch: false, fist: false };
  private want = 0;
  private since = 0;
  private seen = -1;
  private turn = 0;

  get on(): boolean {
    return this.stream !== null;
  }
  get lost(): boolean {
    return this.on && this.away > LOST;
  }

  /** Asks for the camera. Returns null when it worked, or why not. */
  async start(): Promise<string | null> {
    const turn = ++this.turn;
    if (!navigator.mediaDevices?.getUserMedia) return "This browser offers no camera to this page.";
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 30 }, facingMode: "user" } });
      if (!this.model) {
        const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
        const mediaBase = new URL(/\/play\/(?:index\.html)?$/.test(new URL(document.baseURI).pathname) ? "../" : "./", document.baseURI);
        const files = await FilesetResolver.forVisionTasks(new URL("mediapipe/wasm", mediaBase).href);
        this.model = await HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: new URL("mediapipe/hand_landmarker.task", mediaBase).href, delegate: "CPU" },
          runningMode: "VIDEO",
          numHands: 2,
        });
      }
      this.video.muted = this.video.playsInline = true;
      this.video.srcObject = stream;
      await this.video.play();
    } catch (e) {
      for (const t of stream?.getTracks() ?? []) t.stop();
      return reason(e);
    }
    // Turned off again while it was starting.
    if (turn !== this.turn) {
      for (const t of stream.getTracks()) t.stop();
      return null;
    }
    this.stream = stream;
    this.away = 0;
    return null;
  }

  /** Lets go of the camera, which also puts its light out. */
  stop(): void {
    this.turn++;
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null;
    this.video.srcObject = null;
    this.steer = this.want = 0;
    this.drift = this.overdrive = false;
  }

  update(dt: number): void {
    const { video, model } = this;
    if (!this.on || !model) return;
    this.away += dt;
    this.since += dt;
    if (this.since >= EVERY && video.readyState >= 2 && video.currentTime !== this.seen) {
      this.since = 0;
      this.seen = video.currentTime;
      const { landmarks } = model.detectForVideo(video, performance.now());
      const r = readHands(landmarks, video.videoWidth / Math.max(1, video.videoHeight), this.last);
      this.sketch(landmarks);
      if (r) {
        this.away = 0;
        this.want = r.steer;
        this.drift = r.pinch;
        if (r.fist && !this.last.fist) this.overdrive = true;
        this.last = r;
      }
    }
    if (this.away > LOOSE) {
      this.want = 0;
      this.drift = false;
    }
    this.steer = damp(this.steer, this.want, 16, dt);
  }

  /** Draws the outline of the hands, never the picture itself. */
  private sketch(hands: readonly (readonly Dot[])[]): void {
    const { canvas } = this;
    [canvas.width, canvas.height] = [160, 120];
    const g = canvas.getContext("2d")!;
    g.strokeStyle = this.last.pinch ? "#ffc02e" : "#f4ecd8";
    g.lineWidth = 3;
    g.lineJoin = g.lineCap = "round";
    for (const h of hands)
      for (const bone of BONES) {
        g.beginPath();
        for (const i of bone) g.lineTo((1 - h[i]!.x) * canvas.width, h[i]!.y * canvas.height);
        g.stroke();
      }
  }

  dispose(): void {
    this.stop();
    this.model?.close();
    this.model = null;
  }
}
