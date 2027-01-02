import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

/** Capture Act 1 story stills and a short subtitled clip. */
const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "docs/qa/story");
await mkdir(out, { recursive: true });

const srv = await serve(Number(process.env.STORY_PORT ?? 5198));
const browser = await launch();
const { page } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`, { width: 1280, height: 720 });
const H = (fn, arg) => hooks(page, fn, arg);
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 78, timeout: 120_000 });

const nearNpc = async (id, dx, dz) => {
  await H(
    (h, [npcId, xOff, zOff]) => {
      const n = h.app.game.sys.scenery.npcs.find((q) => q.id === npcId);
      h.setState({ x: n.x + xOff, z: n.z + zOff, y: n.y + 0.2, yaw: Math.atan2(xOff, zOff), pitch: 0, god: true });
      h.step(0.4);
    },
    [id, dx, dz],
  );
};

try {
  await waitScreen(page, "title");
  await page.getByRole("button", { name: "New Island" }).click();
  await page.fill("#seed", "1977");
  await page.getByRole("button", { name: "Land" }).click({ timeout: 120_000 });
  await waitScreen(page, null);
  await H((h) => {
    h.manual(true);
    h.settings({ quality: "ultra", weather: "clear" });
    h.step(0.4);
  });
  await shot("01-landfall-goal");

  await nearNpc("okafor", 1.8, 1.4);
  await page.keyboard.press("e");
  await H((h) => h.step(0.5));
  await shot("02-okafor-briefing");
  for (let i = 0; i < 6 && (await H((h) => h.app.screen)) === "dialogue"; i++) {
    await page.keyboard.press("1");
    await H((h) => h.step(0.08, false));
  }
  await H((h) => h.step(0.3));
  await shot("03-camp-relay-orders");

  await H((h) => {
    const t = h.app.game.sys.scenery.terminals.find((q) => q.site.id === "log-bunk");
    h.setState({ x: t.site.x + 1.2, z: t.site.z + 1.1, y: t.site.y + 0.2, yaw: Math.atan2(1.2, 1.1), pitch: 0 });
    h.step(0.3);
  });
  await page.keyboard.press("e");
  await H((h) => h.step(0.4));
  await shot("04-bunk-ledger");
  await page.keyboard.press("Escape");
  await H((h) => h.step(0.2));

  await nearNpc("okafor", 1.8, 1.4);
  await page.keyboard.press("e");
  await H((h) => h.step(0.4));
  await shot("05-okafor-bunk-choice");
  await page.keyboard.press("2");
  await H((h) => h.step(0.3));

  await nearNpc("rourke", 1.6, 1.2);
  await page.keyboard.press("e");
  await H((h) => h.step(0.5));
  await shot("06-rourke-contradiction");

  const frames = path.join(out, "frames");
  await mkdir(frames, { recursive: true });
  let frame = 0;
  const grab = async () => {
    await page.screenshot({ path: path.join(frames, `f${String(frame).padStart(3, "0")}.jpg`), type: "jpeg", quality: 70, timeout: 120_000 });
    frame++;
  };

  // 20 s at 2 fps: keep NPC subtitles on screen for the whole clip.
  for (let i = 0; i < 8; i++) {
    await H((h) => h.step(0.5));
    await grab();
  }
  await page.keyboard.press("Escape");
  await H((h) => h.step(0.2));
  await nearNpc("okafor", 1.8, 1.4);
  await page.keyboard.press("e");
  await H((h) => h.step(0.4));
  for (let i = 0; i < 12; i++) {
    await H((h) => h.step(0.5));
    await grab();
  }
  await page.keyboard.press("Escape");
  await H((h) => h.step(0.2));
  await H((h) => {
    const t = h.app.game.sys.scenery.terminals.find((q) => q.site.id === "log-bunk");
    h.setState({ x: t.site.x + 1.2, z: t.site.z + 1.1, y: t.site.y + 0.2, yaw: Math.atan2(1.2, 1.1), pitch: 0 });
    h.step(0.3);
  });
  await page.keyboard.press("e");
  await H((h) => h.step(0.3));
  for (let i = 0; i < 10; i++) {
    await H((h) => h.step(0.5));
    await grab();
  }
  await page.keyboard.press("Escape");
  await nearNpc("rourke", 1.6, 1.2);
  await page.keyboard.press("e");
  await H((h) => h.step(0.4));
  for (let i = 0; i < 10; i++) {
    await H((h) => h.step(0.5));
    await grab();
  }

  await writeFile(path.join(out, "capture-log.json"), JSON.stringify({ seed: 1977, shots: 6, frames: frame, seconds: frame / 2 }, null, 2));
} finally {
  await browser.close();
  srv.stop();
}
