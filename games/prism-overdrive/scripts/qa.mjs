// Plays the production build in a real browser and writes what it saw to artifacts/. Run `pnpm build` first.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hooks, launch, open, ready, serve } from "./lib.mjs";

const out = path.resolve(import.meta.dirname, "../artifacts");
mkdirSync(path.join(out, "qa"), { recursive: true });
const CIRCUITS = ["canyon", "mirage", "astral"];
const COMFORT = ["full", "balanced", "low"];

const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: !!pass, detail });
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
};
/** The hand model's runtime reports its start through console.error, and a reload drops what is still loading. */
const real = (errors) => errors.filter((e) => !/^INFO: Created TensorFlow Lite XNNPACK delegate|ERR_ABORTED$/.test(e));
const lit = (l) => l.black < 0.55 && l.white < 0.2 && l.mean > 0.06 && l.mean < 0.8 && l.spread > 0.06 && l.colour > 0.08;

const server = await serve();
const browser = await launch(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]);
const errors = [];
const abroad = [];

try {
  const { page, errors: e1, abroad: a1, ctx } = await open(browser, `${server.base}/play/?qa=1`);
  const see = (fn, arg) => hooks(page, fn, arg);
  const state = () => see((h) => h.getDiagnostics());
  const shot = (name) => page.screenshot({ path: path.join(out, "qa", `${name}.jpg`), type: "jpeg", quality: 82 });
  const press = (name) => page.getByRole("button", { name, exact: true }).click();

  // ---- First page ----
  await see((h) => h.step(3));
  await shot("title");
  check("first page shows a race behind the menu", lit(await see((h) => h.look())) && (await page.locator("[data-page=title]").isVisible()));
  check("camera is off until asked for", !(await state()).hand.on);
  await press("Morpho");
  check("a craft can be chosen", (await see((h) => h.app.ready.then(() => h.app.race.player.id))) === "morpho");
  const seeded = await see((h) => h.app.world.track.points[40]);
  await page.locator("#seed").fill("Lucy in the sky");
  await page.locator("#seed").press("Enter");
  await see((h) => h.app.ready);
  const reseeded = await see((h) => [h.app.world.seed, h.app.world.track.points[40]]);
  check("a word makes a road of its own", reseeded[0] !== 1968 && JSON.stringify(reseeded[1]) !== JSON.stringify(seeded), reseeded[0]);
  await page.locator("#seed").fill("");
  await page.locator("#seed").press("Enter");
  await see((h) => h.app.ready);
  await press("Halcyon");
  await see((h) => h.app.ready);

  // ---- Real keys ----
  await press("Race");
  await see((h) => h.step(1.5, false));
  check("the lights hold everyone on the grid", (await state()).phase === "grid" && (await state()).speed < 3);
  await page.keyboard.down("KeyW");
  await see((h) => h.step(4.2, false));
  const moving = await state();
  check("W drives", moving.speed > 45, moving.speed);
  const x0 = await see((h) => h.app.race.player.pose.x);
  await page.keyboard.down("ArrowRight");
  await page.keyboard.down("Space");
  await see((h) => h.step(0.4));
  const sideways = await state();
  check("Space and a direction drift", sideways.drift.on, sideways.drift);
  await page.keyboard.up("Space");
  await page.keyboard.up("ArrowRight");
  check("the arrow steers right", (await see((h) => h.app.race.player.pose.x)) > x0);
  await see((h) => { h.app.race.player.gauge = 1; });
  await page.keyboard.press("ShiftLeft");
  await see((h) => h.step(0.5));
  check("Shift spends the gauge on Overdrive", (await state()).overdrive > 0 && (await state()).gauge < 0.2);
  const hud = await page.locator(".hud").innerText();
  check("HUD shows place, lap, time, speed and tempo", /\d(st|nd|rd|th)/.test(hud.replace(/\s/g, "")) && /Lap 1\/3/.test(hud) && /\d:\d\d\.\d\d/.test(hud) && /km\/h/.test(hud) && /132 BPM/.test(hud), hud.replace(/\s+/g, " "));
  const cameras = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("KeyC");
    await see((h) => h.step(0.4));
    cameras.push((await state()).camera);
    if (cameras[i] !== "chase") await shot(`camera-${cameras[i]}`);
  }
  check("C goes round three cameras", new Set(cameras).size === 3 && cameras[2] === "chase", cameras);
  await see((h) => h.app.race.player.body.setTranslation({ x: 8, y: 1, z: -h.app.race.player.s }, true));
  await page.keyboard.press("KeyR");
  await see((h) => h.step(0.05, false));
  check("R puts the craft back on the road", Math.abs(await see((h) => h.app.race.player.pose.x)) < 1);
  await page.keyboard.up("KeyW");

  // ---- Pause and the Effects Lab ----
  await page.keyboard.press("Escape");
  const t0 = (await state()).time;
  await see((h) => h.step(1, false));
  check("Esc stops the race", (await state()).page === "pause" && (await state()).time === t0);
  await press("Effects Lab");
  const sliders = page.locator(".lab input[type=range]");
  check("the Lab has a slider for every effect", (await sliders.count()) === Object.keys((await state()).levels).length, await sliders.count());
  await page.getByLabel("Bloom").fill("0");
  await page.getByLabel("Field of view").fill("90");
  await see((h) => h.step(0.1));
  const tuned = await state();
  check("a slider acts at once", tuned.levels.bloom === 0 && tuned.levels.fov === 90);
  await press("Low Flash");
  const calm = await state();
  check("Low Flash lowers what the sliders can reach", calm.comfort === "low" && calm.levels.kaleidoscope <= 0.15 && Number(await page.getByLabel("Kaleidoscope").getAttribute("max")) <= 0.15, calm.levels);
  await press("Balanced");
  await see((h) => h.step(0.6));
  await shot("effects-lab");
  await press("Close");
  await page.keyboard.press("KeyM");
  check("M mutes", await see((h) => h.app.settings.muted));
  await page.keyboard.press("KeyM");
  await press("How to drive");
  check("help lists every key", (await page.locator(".help tbody tr").count()) === 14);
  await press("Back");

  // ---- Sound ----
  await press("Go on");
  await see((h) => {
    const { music } = h.app.audio;
    const { engine } = music;
    const { tune } = music;
    window.heard = { notes: [], sixteenth: 15 / tune.bpm };
    const play = engine.play.bind(engine);
    engine.play = (n, time, sixteenth) => {
      const root = tune.chords[Math.floor((music.step - 1) / 16) % tune.chords.length];
      const chord = [0, 2, 4].map((k) => (tune.root + tune.scale[(root + k) % tune.scale.length]) % 12);
      window.heard.notes.push({ time, fits: [n.midi, n.sub, ...(n.top?.midi ?? [])].every((m) => m === null || chord.includes(m % 12)) });
      play(n, time, sixteenth);
    };
  });
  await page.keyboard.down("KeyW");
  const sound = { on: false, bands: new Array(16).fill(0) };
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(80);
    const now = await see((h) => { h.step(0.08, false); return { on: h.app.audio.running, bands: [...h.app.audio.listener.beat.bands] }; });
    sound.on = now.on;
    sound.bands = sound.bands.map((v, b) => Math.max(v, Math.round(now.bands[b] * 100) / 100));
  }
  check("music plays and its spectrum reaches the world", sound.on && Math.max(...sound.bands) > 0.1 && sound.bands.every((v) => v >= 0 && v <= 1), sound.bands);
  await page.keyboard.up("KeyW");
  const heard = await page.evaluate(() => {
    const { notes, sixteenth } = window.heard;
    // Where each note falls between two lines of the grid, against the first of them, in milliseconds.
    const off = notes.map((n) => { const k = (n.time - notes[0].time) / sixteenth; return Math.abs(k - Math.round(k)) * sixteenth * 1000; });
    return { notes: notes.length, fits: notes.every((n) => n.fits), off: Math.round(Math.max(0, ...off) * 10) / 10 };
  });
  check("the engine plays on the track's grid, in its chords, while the game runs", heard.notes > 3 && heard.fits && heard.off <= 24, heard);

  // ---- The live looper: a loop played on real keys, the gauge it fills, the build and the drop ----
  await see((h) => { h.app.leave(); h.app.go(); h.until((a) => a.race.phase === "run", 12); });
  const meter = page.locator(".looper");
  check("an empty loop says how to start one", /Drive on the beat/.test(await meter.innerText()), await meter.innerText());
  const at = (beat) => see((h, b) => h.until((a) => a.race.sys.looping.beats >= b, 12), beat);
  const loop = () => see((h) => { const { session, gain } = h.app.race.sys.looping; const { drop, looper } = session; return { worth: Math.round(looper.grooveQuality * 100) / 100, steps: looper.shape.occupiedSteps.length, gain, gauge: h.app.race.player.gauge, phase: drop.phase, build: Math.round(drop.build * 100) / 100, drops: drop.drops }; });
  await see((h) => { h.app.race.player.gauge = 0; });
  const bar1 = Math.ceil((await see((h) => h.app.race.sys.looping.beats)) / 8) * 8;
  const GAS = [[0, 0.5], [1.5, 2.25], [3, 3.5], [4, 4.75], [5.5, 6.25], [7, 7.5]];
  const BRAKE = [[0.75, 1.25], [2.5, 2.9], [4.75, 5.25], [6.5, 6.9]];
  const moves = [...GAS.flatMap(([a, b]) => [[a, "down", "KeyW"], [b, "up", "KeyW"]]), ...BRAKE.flatMap(([a, b]) => [[a, "down", "KeyS"], [b, "up", "KeyS"]])].sort((a, b) => a[0] - b[0]);
  for (let bar = 0; bar < 3; bar++)
    for (const [beat, way, key] of moves) {
      await at(bar1 + bar * 8 + beat);
      await page.keyboard[way](key);
    }
  const jam = await loop();
  await see((h) => h.step(1 / 60));
  await shot("loop");
  check("surges and brakes on the beat become a loop that fills the gauge", jam.steps >= 5 && jam.worth > 0.4 && jam.gain > 0 && jam.gauge > 0.02 && /filling the gauge/.test(await meter.innerText()), jam);
  await see((h) => { h.until((a) => { a.race.player.gauge = 0.97; return a.race.sys.looping.session.drop.build > 0.6; }, 6); h.step(1 / 60); });
  const wound = await loop();
  await shot("build");
  await page.keyboard.press("ShiftLeft");
  await see((h) => h.step(0.3));
  const fell = await loop();
  await shot("drop");
  check("a good loop and a full gauge wind up a build, and Overdrive drops it", wound.build >= 0.6 && fell.phase === "drop" && fell.drops === wound.drops + 1 && /^Drop/.test(await meter.innerText()), { wound, fell });

  // ---- Fractal rift, kaleidoscope split, psychic offence, portal law and kinetic defence ----
  const riftRun = await see((h) => {
    h.app.leave();
    h.app.go();
    h.app.race.autopilot = true;
    h.until((a) => a.race.phase === "run", 10);
    h.app.race.player.gauge = 1;
    h.app.race.player.controls.overdrive = true;
    const seen = new Set();
    h.app.race.bus.on("dimension", ({ id }) => seen.add(id));
    h.until((a) => {
      if (a.race.course.open) a.race.sys.rifting.prolong(0.25);
      return a.race.course.open && seen.size >= 2;
    }, 28);
    h.step(0.4);
    return { open: h.app.race.course.open, dims: [...seen], look: h.look() };
  });
  await shot("rift");
  check("sustained Overdrive tears open a fractal rift across dimensions", riftRun.open && riftRun.dims.length >= 2 && lit(riftRun.look), riftRun);

  const splitRun = await see((h) => {
    const ok = h.app.race.sys.splitting.begin() || h.app.race.sys.splitting.count > 0;
    h.until((a) => a.race.sys.splitting.spread >= 0.85, 5);
    h.step(0.2);
    return { ok, ...h.getDiagnostics().split, look: h.look() };
  });
  await shot("split");
  check("kaleidoscope split opens echoes around the main craft", splitRun.count >= 4 && splitRun.spread >= 0.8 && lit(splitRun.look), splitRun);

  // Place one rival directly ahead (others far behind), press real KeyQ to hurl it off-track, then trigger retaliation warning & real KeyF kinetic defence.
  await see((h) => {
    const { race } = h.app;
    race.autopilot = false;
    race.player.overdrive = 0;
    race.crafts.slice(2).forEach((c) => {
      c.pose.run = race.player.pose.run - 160;
      c.s = race.course.wrap(c.pose.run);
      c.body.setTranslation({ x: 0, y: 0.4, z: -c.pose.run }, true);
    });
    const rival = race.crafts[1];
    rival.fate = null;
    rival.wrath = null;
    rival.grace = 0;
    rival.meets = "all";
    rival.pose.run = race.player.pose.run + 24;
    rival.s = race.course.wrap(rival.pose.run);
    rival.pose.x = race.player.pose.x;
    rival.body.setTranslation({ x: rival.pose.x, y: 0.4, z: -rival.pose.run }, true);
    race.sys.psyche.psi = 1;
    h.step(0.05, false);
    window.__qaCombat = { hurled: false, hadFate: false, calmed: false };
    race.bus.on("push", () => { window.__qaCombat.hurled = true; });
    race.bus.on("hurled", ({ craft }) => { if (craft === rival) window.__qaCombat.hadFate = true; });
    race.bus.on("calm", ({ craft }) => { if (craft === rival) window.__qaCombat.calmed = true; });
  });
  await page.keyboard.down("KeyW");
  await page.keyboard.press("KeyQ");
  await see((h) => { h.until(() => window.__qaCombat.hadFate, 3); });
  const alertText = await see((h) => {
    const { race } = h.app;
    const rival = race.crafts[1];
    rival.fate = null;
    rival.meets = "all";
    rival.pose.run = race.player.pose.run + 26;
    rival.s = race.course.wrap(rival.pose.run);
    rival.pose.x = race.player.pose.x;
    rival.body.setTranslation({ x: rival.pose.x, y: 0.4, z: -rival.pose.run }, true);
    race.sys.wrathing.enrage(rival);
    h.until(() => race.sys.wrathing.warning === rival, 8);
    h.step(0.05);
    return document.querySelector(".alert")?.textContent ?? "";
  });
  await shot("combat");
  await page.keyboard.down("KeyF");
  const combat = await see((h) => {
    const { race } = h.app;
    const rival = race.crafts[1];
    h.until(() => {
      rival.pose.run = race.player.pose.run + 22;
      rival.pose.x = race.player.pose.x;
      rival.body.setTranslation({ x: rival.pose.x, y: 0.4, z: -rival.pose.run }, true);
      return window.__qaCombat.calmed;
    }, 6);
    return { ...window.__qaCombat };
  });
  await page.keyboard.up("KeyF");
  await page.keyboard.up("KeyW");
  check("psychic push hurls a rival, retaliation warns clearly, and kinetic fire calms them", combat.hurled && combat.hadFate && /returning stronger/.test(alertText) && combat.calmed, { ...combat, alertText });

  await see((h) => {
    const { race } = h.app;
    race.perks.missile = Math.max(race.perks.missile, 60);
    race.crafts.slice(1).forEach((c, i) => {
      c.fate = null;
      c.wrath = null;
      c.grace = 0;
      c.meets = "all";
      const ahead = i === 1 ? 30 : -180;
      c.pose.run = race.player.pose.run + ahead;
      c.s = race.course.wrap(c.pose.run);
      c.pose.x = 0;
      c.body.setTranslation({ x: 0, y: 0.4, z: -c.pose.run }, true);
    });
    race.player.pose.x = 0;
    race.player.body.setTranslation({ x: 0, y: 0.4, z: -race.player.pose.run }, true);
    race.sys.psyche.psi = 1;
    h.step(0.05, false);
    window.__qaPortal = { fired: false, followedLaw: null };
    race.bus.on("missile", () => { window.__qaPortal.fired = true; });
    race.bus.on("follow", ({ law }) => { window.__qaPortal.followedLaw = law; });
  });
  await page.keyboard.press("KeyE");
  const portalRun = await see((h) => {
    const { race } = h.app;
    h.step(0.05, false);
    race.autopilot = true;
    h.until(() => {
      const p = race.sys.psyche.portals.find((x) => x.live);
      if (p) {
        race.player.pose.x = p.x;
        race.player.body.setTranslation({ x: p.x, y: 0.4, z: -race.player.pose.run }, true);
      }
      return window.__qaPortal.followedLaw !== null && race.course.open;
    }, 10);
    h.step(0.6);
    return { ...window.__qaPortal, open: race.course.open, look: h.look() };
  });
  await shot("portal-law");
  check("portal missile opens a themed portal and following changes the road's physics law", portalRun.fired && portalRun.followedLaw !== null && portalRun.open && lit(portalRun.look), portalRun);

  // ---- Tour: seamless stage continuation, between-phase shop, and reload persistence ----
  await see((h) => h.app.leave());
  await see((h) => { h.app.startTour(true); return h.app.ready; });
  const stageCheck = await see((h) => {
    const { race } = h.app;
    race.autopilot = true;
    h.until((a) => a.race.phase === "run", 10);
    // Win stage 0 seamlessly by moving the player across the finish of its final lap.
    const stage0 = race.index;
    let advanced = false;
    race.bus.on("stage", () => { advanced = true; });
    race.player.lap = race.laps - 1;
    race.player.pose.run = race.world.track.length * race.laps - 5;
    race.player.body.setTranslation({ x: 0, y: 0.4, z: -race.player.pose.run }, true);
    for (const r of race.crafts.slice(1)) {
      r.pose.run = race.player.pose.run - 120;
      r.body.setTranslation({ x: 0, y: 0.4, z: -r.pose.run }, true);
    }
    h.until(() => advanced, 6);
    return { stage0, stage1: race.index, page: h.app.page, savedStage: h.app.tour?.stage ?? -1, points: h.app.tour?.points ?? 0 };
  });
  check("winning a tour stage advances seamlessly with no loading screen", stageCheck.stage0 === 0 && stageCheck.stage1 === 1 && stageCheck.page === "race" && stageCheck.savedStage === 1 && stageCheck.points > 0, stageCheck);

  // Clear the rest of Phase 1 into the Shop, buy Portal Missile / Hull upgrade, and verify reload persistence.
  await see((h) => {
    h.app.tour = { ...h.app.tour, phase: 1, stage: 0, points: 2500, bonus: 4, shop: true };
    localStorage.setItem("prism-overdrive/tour", JSON.stringify(h.app.tour));
    h.app.openShop();
    return h.app.ready;
  });
  await see((h) => h.step(0.2));
  await shot("shop");
  const bought = await see((h) => {
    const before = h.app.tour.points;
    h.app.buyUpgrade("missile");
    h.app.buyUpgrade("engine");
    return { page: h.app.page, before, after: h.app.tour.points, missile: h.app.tour.levels.missile, engine: h.app.tour.levels.engine };
  });
  check("between-phase shop spends points and bonus on ship and psychic upgrades", bought.page === "shop" && bought.after < bought.before && bought.missile === 1 && bought.engine === 1, bought);
  await page.reload();
  await ready(page);
  const resumed = await see((h) => h.getDiagnostics().tour);
  check("tour phase, purse and purchased upgrades persist across reload", resumed && resumed.phase === 1 && resumed.shop === true && resumed.levels.missile === 1 && resumed.levels.engine === 1, resumed);
  await page.evaluate(() => localStorage.removeItem("prism-overdrive/tour"));
  await page.reload();
  await ready(page);

  await see((h) => h.app.leave());
  const quick = await see(async (h) => {
    for (const c of ["astral", "mirage", "astral", "mirage"]) h.app.pickCircuit(c);
    await h.app.ready;
    h.step(0.1);
    return [h.app.settings.circuit, h.app.world.id, h.app.race.world.id];
  });
  check("choosing circuits quickly ends on the last one", quick.every((c) => c === "mirage"), quick);

  // ---- Every circuit, every comfort preset, in a drift and in Overdrive ----
  const pictures = {};
  const most = { calls: 0, triangles: 0 };
  for (const circuit of CIRCUITS) {
    await see((h, c) => h.enter(c), circuit);
    for (const comfort of COMFORT) {
      await see((h, c) => { h.comfort(c); h.race(true); h.until((a) => a.race.player.drift.on && a.race.player.drift.tier >= 1, 40); }, comfort);
      const drift = await see((h) => ({ ...h.look(), tier: h.getDiagnostics().drift.tier }));
      await shot(`${circuit}-${comfort}-drift`);
      await see((h) => { h.app.race.player.gauge = 1; h.until((a) => a.race.player.overdrive > 0 && a.race.player.overdriveFull - a.race.player.overdrive > 1, 30); });
      const over = await see((h) => ({ ...h.look(), overdrive: h.getDiagnostics().overdrive }));
      await shot(`${circuit}-${comfort}-overdrive`);
      const drawn = await state();
      for (const k of ["calls", "triangles"]) most[k] = Math.max(most[k], drawn[k]);
      pictures[`${circuit}/${comfort}`] = { drift, over };
      check(`${circuit}, ${comfort}: a drift is neither black nor white`, lit(drift) && drift.tier > 0, drift);
      check(`${circuit}, ${comfort}: Overdrive is neither black nor white`, lit(over) && over.overdrive > 0, over);
      await see((h) => h.app.leave());
    }
  }

  // ---- What the lens may and may not do ----
  const lens = await see((h) => {
    const gl = h.app.stage.renderer.getContext();
    h.comfort("full");
    h.race(true);
    h.step(6, false);
    h.step(0.1);
    const grab = () => {
      h.app.view.frame(1, 0, { pulse: 0, bass: 0.5, mid: 0.5, high: 0.5, bands: new Float32Array(16).fill(0.5) }, h.app.settings);
      const [w, k] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const px = new Uint8Array(w * k * 4);
      gl.readPixels(0, 0, w, k, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return { px, w, k };
    };
    const set = (v) => { for (const id of ["kaleidoscope", "aberration", "vignette"]) h.app.setLevel(id, v); };
    set(0);
    const a = grab();
    set(1);
    const b = grab();
    const c = h.app.stage.centre;
    let [mid, edge, nm, ne] = [0, 0, 0, 0];
    for (let y = 0; y < a.k; y += 3)
      for (let x = 0; x < a.w; x += 3) {
        const i = (y * a.w + x) * 4;
        const d = Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]);
        const r = Math.hypot((x / a.w - c.x) * (a.w / a.k), y / a.k - c.y);
        if (r < 0.2) { mid += d; nm++; }
        else if (r > 0.75) { edge += d; ne++; }
      }
    h.comfort("balanced");
    return { middle: Math.round((mid / nm) * 10) / 10, edge: Math.round((edge / ne) * 10) / 10 };
  });
  check("the lens bends the rim and leaves the sightline alone", lens.middle < 3 && lens.edge > lens.middle * 6, lens);

  /** How far a beat swings the mean relative luminance, with the picture otherwise still. WCAG calls 0.1 a flash. */
  const flicker = (comfort) =>
    see((h, c) => {
      h.comfort(c);
      const { app } = h;
      const { view, stage } = app;
      const gl = stage.renderer.getContext();
      const seen = [];
      for (let i = 0; i < 8; i++) {
        const pulse = i % 4 === 0 ? 1 : 0;
        const beat = { pulse, bass: pulse, mid: pulse, high: pulse, bands: new Float32Array(16).fill(pulse) };
        view.frame(1, 1 / 60, beat, app.settings);
        const [w, k] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const px = new Uint8Array(w * k * 4);
        gl.readPixels(0, 0, w, k, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let sum = 0;
        const lin = (v) => (v / 255) ** 2.2;
        for (let j = 0; j < px.length; j += 4 * 13) sum += lin(px[j]) * 0.2126 + lin(px[j + 1]) * 0.7152 + lin(px[j + 2]) * 0.0722;
        seen.push(sum / (px.length / 52));
      }
      return Math.round((Math.max(...seen.slice(1)) - Math.min(...seen.slice(1))) * 10000) / 10000;
    }, comfort);
  const flash = { full: await flicker("full"), balanced: await flicker("balanced"), low: await flicker("low") };
  check("a beat hardly changes the brightness, and in Low Flash not at all", flash.full < 0.1 && flash.balanced < flash.full && flash.low < 0.005, flash);
  await see((h) => { h.comfort("balanced"); h.app.leave(); });

  // ---- The graphics card's memory ----
  const count = () => see((h) => { h.step(0.5, false); h.step(0.1); const d = h.getDiagnostics(); return { circuit: d.circuit, geometries: d.geometries, textures: d.textures, programs: d.programs }; });
  const tour = async () => {
    const seen = [];
    for (const c of CIRCUITS) {
      await see((h, id) => h.enter(id), c);
      seen.push(await count());
    }
    return seen;
  };
  await tour();
  const [one, two] = [await tour(), await tour()];
  check("changing circuits gives all memory back", JSON.stringify(one) === JSON.stringify(two), two);
  const races = [];
  for (let i = 0; i < 4; i++) {
    await see((h) => h.race(true));
    races.push(await count());
  }
  check("starting again gives all memory back", JSON.stringify(races[1]) === JSON.stringify(races[3]), races[3]);
  const cost = await see((h) => { const t = performance.now(); h.step(3, false); return { "script ms a frame": Math.round((performance.now() - t) / 1.8) / 100 }; });
  Object.assign(cost, most);
  check("a frame stays within its budget", cost.calls < 420 && cost.triangles < 1_400_000 && cost["script ms a frame"] < 8, cost);

  // ---- To the flag, and back tomorrow ----
  await see((h) => h.app.leave());
  await see((h) => h.enter("canyon"));
  await see((h) => { h.race(false); h.app.race.autopilot = true; h.until((a) => a.race.player.lap >= 1, 90); h.app.race.autopilot = false; h.app.race.sys.standings.best.time = 25.5; });
  const kept = await see((h) => { h.app.race.autopilot = true; const done = h.until((a) => a.page === "results", 160); h.step(0.2); return { done, laps: h.app.race.player.laps.length }; });
  await shot("results");
  check("three laps end on the results", kept.done && kept.laps === 3 && (await page.locator(".results li").count()) === 7, kept);
  // A lap that the computer drove is not a record, so one is written by a player's own key presses being stood in for.
  await see((h) => {
    const { race } = h.app;
    race.autopilot = false;
    race.sys.standings.best = { time: 30.25, path: Array.from({ length: 1200 }, (_, i) => (i % 4 ? 0.5 : i * 2)) };
    race.bus.emit("lap", { craft: race.player, lap: 3, time: 30.25, best: true });
  });
  await page.reload();
  await ready(page);
  check("the best lap is there after a reload", /Best lap 0:30\.25/.test(await page.locator(".facts").innerText()), await page.locator(".facts").innerText());
  await press("Race");
  await see((h) => { h.app.race.autopilot = true; h.step(9); });
  check("its ghost joins the race", await see((h) => h.app.race.ghost !== null && h.app.view.ghost.model.object.visible));
  await page.evaluate(() => { localStorage.setItem("prism-overdrive/settings", '{"comfort":"<img src=x onerror=alert(1)>"}'); localStorage.setItem("prism-overdrive/laps", "[{}]"); });
  await page.reload();
  await ready(page);
  check("broken storage is thrown away", (await state()).comfort === "balanced" && /No lap here yet/.test(await page.locator(".facts").innerText()));

  // ---- Hand steering, with a camera that shows a test card ----
  await press("Steer with your hand");
  await page.waitForFunction(() => !window.__GAME_TEST_HOOKS__.app.hand.busy, null, { timeout: 60_000 });
  const camera = (await state()).hand;
  check("hand steering starts on its own model", camera.on && !camera.trouble, camera);
  await see((h) => { h.race(false); h.step(3.4, false); h.step(2.5, false); });
  check("the race waits when no hand is seen", (await state()).page === "pause" && /out of sight/.test(await page.locator(".pause").innerText()));
  await press("Leave the race");
  await press("Stop hand steering");
  check("the camera is let go", await see((h) => !h.app.hands.on && !h.app.hands.stream));
  errors.push(...real(e1));
  abroad.push(...a1);
  await ctx.close();

  // ---- Someone without a camera, who asked for less motion, on a small screen ----
  const bare = await launch();
  const small = await open(bare, `${server.base}/play/?qa=1`, { width: 390, height: 780, reducedMotion: "reduce" });
  check("less motion starts on Low Flash", (await hooks(small.page, (h) => h.getDiagnostics())).comfort === "low");
  await small.page.getByRole("button", { name: "Steer with your hand" }).click();
  await small.page.waitForFunction(() => !window.__GAME_TEST_HOOKS__.app.hand.busy, null, { timeout: 60_000 });
  check("no camera is explained and harms nothing", /No camera|not allowed|could not/.test(await small.page.locator(".camera").innerText()), await small.page.locator(".camera span").innerText());
  check("the first page fits a phone", await small.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await small.page.getByRole("button", { name: "Race", exact: true }).click();
  await hooks(small.page, (h) => h.step(5));
  check("the loop fits a phone", await small.page.evaluate(() => { const r = document.querySelector(".looper").getBoundingClientRect(); return r.width > 40 && r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  await small.page.screenshot({ path: path.join(out, "qa", "phone.jpg"), type: "jpeg", quality: 82 });
  errors.push(...real(small.errors));
  abroad.push(...small.abroad);
  await bare.close();

  check("the console is clean", errors.length === 0, errors);
  check("nothing was asked of any other machine", abroad.length === 0, abroad);
  writeFileSync(path.join(out, "evidence.json"), `${JSON.stringify({ checks, pictures, flash, lens, cost }, null, 2)}\n`);
} finally {
  await browser.close();
  server.stop();
}
const failed = checks.filter((c) => !c.pass).length;
console.log(failed ? `${failed} of ${checks.length} checks failed` : `all ${checks.length} checks passed`);
process.exit(failed ? 1 : 0);
