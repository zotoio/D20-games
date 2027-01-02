import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve, waitScreen } from "./lib.mjs";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "docs/qa");
await mkdir(outDir, { recursive: true });

const srv = await serve(5193);
const browser = await launch();

const checks = [];
const check = (name, pass, detail = "") => {
  checks.push({ name, pass: !!pass, detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  console.log(`${pass ? "ok  " : "FAIL"} ${name}  ${checks.at(-1).detail}`);
};

const allErrors = [];

function rectOverlap(a, b, tol = 2) {
  if (!a || !b) return false;
  return (
    a.left + tol < b.right &&
    a.right - tol > b.left &&
    a.top + tol < b.bottom &&
    a.bottom - tol > b.top
  );
}

async function getHudRects(page) {
  return page.evaluate(() => {
    const grab = (sel) => {
      const el = document.querySelector(sel);
      if (!el || el.hidden) return null;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return null;
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return null;
      return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const isRiding = !document.querySelector(".touch-drive")?.hidden;
    return {
      topBar: grab(".touch-top"),
      goal: grab(".goal"),
      corner: grab(".corner"),
      vitals: grab(".vitals"),
      arms: grab(isRiding ? ".ride" : ".arms"),
      actions: grab(isRiding ? ".touch-drive" : ".touch-foot"),
      fire: grab(isRiding ? ".touch-pedal-gas" : ".touch-fire"),
      stickBase: grab(".touch-stick-zone .touch-stick-base"),
      lookStick: grab(".touch-look-stick-zone"),
      compass: grab(".top"),
      radio: grab(".radio.on"),
    };
  });
}

async function assertNoHudOverlaps(page, label) {
  const r = await getHudRects(page);
  const pairs = [
    ["topBar", "goal"],
    ["topBar", "corner"],
    ["goal", "corner"],
    ["corner", "arms"],
    ["corner", "actions"],
    ["corner", "radio"],
    ["vitals", "arms"],
    ["vitals", "actions"],
    ["arms", "actions"],
    ["arms", "radio"],
    ["lookStick", "fire"],
    ["lookStick", "stickBase"],
    ["corner", "lookStick"],
  ];
  const collisions = [];
  for (const [a, b] of pairs) {
    if (rectOverlap(r[a], r[b])) {
      collisions.push({ a, b, ra: r[a], rb: r[b] });
    }
  }
  check(`${label}: HUD panels do not overlap`, collisions.length === 0, collisions.length ? collisions : { fire: r.fire, arms: r.arms, actions: r.actions, corner: r.corner });
  return r;
}

async function dispatchPointer(page, selectorOrNull, type, opts) {
  await page.evaluate(
    ([sel, evType, o]) => {
      const target = sel ? document.querySelector(sel) : document.elementFromPoint(o.x, o.y) ?? document.body;
      const ev = new PointerEvent(evType, {
        bubbles: true,
        cancelable: true,
        pointerId: o.id,
        pointerType: o.pointerType ?? "touch",
        clientX: o.x,
        clientY: o.y,
        isPrimary: o.id === 1,
        button: 0,
        buttons: evType === "pointerup" || evType === "pointercancel" ? 0 : 1,
      });
      target.dispatchEvent(ev);
    },
    [selectorOrNull, type, opts],
  );
}

async function centerOf(page, selector) {
  return page.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, selector);
}

async function runViewport(name, viewport) {
  const { ctx, page, errors } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`, {
    ...viewport,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const H = (fn, arg) => hooks(page, fn, arg);
  const tag = `${name} (${viewport.width}x${viewport.height})`;

  try {
    await waitScreen(page, "title");
    await page.getByRole("button", { name: "New Island" }).tap({ timeout: 120_000 });
    await page.fill("#seed", "1977");
    await page.getByRole("button", { name: "Land" }).tap({ timeout: 120_000 });
    await waitScreen(page, null);
    await H((h) => h.manual(true));

    // Give the player a scenic coastal view and full weapon loadout for swap/radial testing.
    await H((h) => {
      const g = h.app.game;
      g.inventory.weapons = ["rifle", "scatter", "rail", "arc"];
      g.inventory.ammo.rifle.mag = 36;
      g.inventory.ammo.rifle.reserve = 144;
      g.sys.arsenal.weapons.equip("rifle");
      h.setState({ x: -372, z: 640, yaw: 0.6, pitch: 0.05, time: 0.45, god: true });
      h.settings({ weather: "clear" });
      h.step(0.6);
    });

    const uiVisible = await page.evaluate(() => !document.querySelector(".touch-ui")?.hidden);
    check(`${tag}: touch UI auto-shows on touch device`, uiVisible);

    // Confirm no overlap on foot
    const footRects = await assertNoHudOverlaps(page, `${tag} on-foot`);
    check(
      `${tag}: FIRE button >= 72x72px`,
      footRects.fire && footRects.fire.width >= 72 && footRects.fire.height >= 72,
      footRects.fire,
    );
    const thumb = await page.evaluate(() => {
      const rect = (sel) => {
        const el = document.querySelector(sel);
        if (!el || el.hidden) return null;
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      };
      const fire = rect('[data-touch-btn="fire"]');
      const stick = rect(".touch-stick-zone .touch-stick-base");
      const lookStick = rect(".touch-look-stick-zone");
      const corner = rect(".corner");
      const ids = ["reload", "aim", "crouch", "jump", "swap", "interact"];
      const buttons = Object.fromEntries(ids.map((id) => [id, rect(`[data-touch-btn="${id}"]`)]));
      const interact = document.querySelector('[data-touch-btn="interact"]');
      if (interact) interact.hidden = false;
      const visible = [...document.querySelectorAll(".touch-foot .touch-btn")].filter((el) => !el.hidden).map((el) => {
        const r = el.getBoundingClientRect();
        return { id: el.getAttribute("data-touch-btn"), left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
      });
      return { fire, stick, lookStick, corner, buttons, visible, width: window.innerWidth, height: window.innerHeight };
    });
    const overlaps = (a, b) => a && b && a.left < b.right - 2 && a.right > b.left + 2 && a.top < b.bottom - 2 && a.bottom > b.top + 2;
    const lookX = viewport.width * 0.65;
    const lookY = viewport.height * 0.35;
    const lookHit = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return { tag: el?.className ?? "", btn: el?.closest?.("[data-touch-btn]")?.getAttribute("data-touch-btn") ?? null };
    }, { x: lookX, y: lookY });
    const sidesOk = thumb.stick && thumb.fire && thumb.lookStick && footRects.actions
      && thumb.stick.right < thumb.width * 0.45
      && thumb.fire.cx > thumb.width * 0.5
      && thumb.lookStick.cx > thumb.width * 0.5
      && Math.abs(thumb.lookStick.width - thumb.stick.width) <= 2
      && Math.abs(thumb.lookStick.height - thumb.stick.height) <= 2
      && footRects.actions.left > thumb.width * 0.5
      && thumb.visible.every((b) => b.left >= thumb.width * 0.5 && b.width >= 44 && b.height >= 44)
      && thumb.visible.every((b) => b.id === "fire" || (!overlaps(b, thumb.lookStick) && !overlaps(b, thumb.fire)));
    if (name === "landscape") {
      const arcIds = ["reload", "aim", "crouch", "jump"];
      const arcOk = arcIds.every((id) => {
        const b = thumb.buttons[id];
        if (!b || !thumb.fire) return false;
        const reach = Math.hypot(b.cx - thumb.fire.cx, b.cy - thumb.fire.cy);
        return b.width >= 44 && b.height >= 44 && b.cx > thumb.width * 0.5 && reach <= 150 && !overlaps(b, thumb.fire) && !overlaps(b, thumb.corner);
      });
      const selfHits = [];
      for (let i = 0; i < thumb.visible.length; i++) {
        for (let j = i + 1; j < thumb.visible.length; j++) {
          if (overlaps(thumb.visible[i], thumb.visible[j])) selfHits.push([thumb.visible[i].id, thumb.visible[j].id]);
        }
      }
      check(
        `${tag}: RLD ADS CRCH JMP form a right-thumb arc around FIRE`,
        !!(arcOk && sidesOk && selfHits.length === 0 && !lookHit.btn),
        { stick: thumb.stick, fire: thumb.fire, actions: footRects.actions, buttons: thumb.buttons, selfHits, lookHit },
      );
    } else {
      check(
        `${tag}: portrait keeps the stick on the left and actions on the right`,
        !!(sidesOk && !lookHit.btn),
        { stick: thumb.stick, fire: thumb.fire, actions: footRects.actions, lookHit },
      );
    }

    // Confirm floating thumbstick moves player & spawns under thumb
    const spawnX = Math.max(76, Math.round(viewport.width * 0.19));
    const spawnY = viewport.height - (name === "portrait" ? 96 : 86);
    const startPos = await H((h) => ({ x: h.app.game.player.x, z: h.app.game.player.z, yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));

    await dispatchPointer(page, ".touch-stick-zone", "pointerdown", { id: 1, x: spawnX, y: spawnY });
    await dispatchPointer(page, ".touch-stick-zone", "pointermove", { id: 1, x: spawnX, y: spawnY - 70 });
    await H((h) => h.step(0.6));
    const stickState = await H((h) => ({
      x: h.app.game.player.x,
      z: h.app.game.player.z,
      sprinting: h.app.game.player.sprinting,
      autoSprint: h.app.input.touchAutoSprint,
      stickLive: document.querySelector(".touch-stick-base")?.classList.contains("live"),
    }));
    const walked = Math.hypot(stickState.x - startPos.x, stickState.z - startPos.z);
    check(`${tag}: floating stick moves & forward push triggers sprint`, walked > 1.0 && stickState.autoSprint && stickState.stickLive, { walked: +walked.toFixed(2), autoSprint: stickState.autoSprint, sprinting: stickState.sprinting });

    // Capture on-foot screenshot while thumbstick is live & floating under thumb
    await page.screenshot({ path: path.join(outDir, `mobile-${name}-foot.png`), timeout: 120_000 });
    await dispatchPointer(page, ".touch-stick-zone", "pointerup", { id: 1, x: spawnX, y: spawnY - 70 });

    // Confirm right-half drag changes yaw & pitch
    const beforeLook = await H((h) => ({ yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));
    await dispatchPointer(page, ".touch-look-zone", "pointerdown", { id: 2, x: lookX, y: lookY });
    await dispatchPointer(page, ".touch-look-zone", "pointermove", { id: 2, x: lookX + 90, y: lookY - 45 });
    await H((h) => h.step(0.15));
    await dispatchPointer(page, ".touch-look-zone", "pointerup", { id: 2, x: lookX + 90, y: lookY - 45 });
    const afterLook = await H((h) => ({ yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));
    const dYaw = afterLook.yaw - beforeLook.yaw;
    const dPitch = afterLook.pitch - beforeLook.pitch;
    check(`${tag}: right drag changes yaw and pitch`, Math.abs(dYaw) > 0.35 && dPitch > 0.15, { dYaw: +dYaw.toFixed(3), dPitch: +dPitch.toFixed(3) });

    // Rate-based look stick: hold deflection and yaw keeps changing without further finger motion
    const lookStickCenter = await centerOf(page, ".touch-look-stick-zone");
    const beforeStickLook = await H((h) => ({ yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));
    await dispatchPointer(page, ".touch-look-stick-zone", "pointerdown", { id: 4, x: lookStickCenter.x, y: lookStickCenter.y });
    await dispatchPointer(page, ".touch-look-stick-zone", "pointermove", { id: 4, x: lookStickCenter.x + 40, y: lookStickCenter.y - 18 });
    await H((h) => h.step(0.25));
    const midStickLook = await H((h) => ({ yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));
    await H((h) => h.step(0.25));
    const afterStickLook = await H((h) => ({ yaw: h.app.game.player.yaw, pitch: h.app.game.player.pitch }));
    await dispatchPointer(page, ".touch-look-stick-zone", "pointerup", { id: 4, x: lookStickCenter.x + 40, y: lookStickCenter.y - 18 });
    const stickYaw1 = midStickLook.yaw - beforeStickLook.yaw;
    const stickYaw2 = afterStickLook.yaw - midStickLook.yaw;
    const stickPitch = afterStickLook.pitch - beforeStickLook.pitch;
    check(
      `${tag}: look stick deflection turns at a held rate`,
      Math.abs(stickYaw1) > 0.08 && Math.abs(stickYaw2) > 0.08 && stickPitch > 0.04,
      { stickYaw1: +stickYaw1.toFixed(3), stickYaw2: +stickYaw2.toFixed(3), stickPitch: +stickPitch.toFixed(3) },
    );

    // Confirm simultaneous move + look + fire (3 independent pointer IDs) AND fire-drag aims
    const fireCenter = await centerOf(page, '[data-touch-btn="fire"]');
    const beforeCombo = await H((h) => ({
      x: h.app.game.player.x,
      z: h.app.game.player.z,
      yaw: h.app.game.player.yaw,
      mag: h.app.game.inventory.ammo.rifle.mag,
    }));
    await dispatchPointer(page, ".touch-stick-zone", "pointerdown", { id: 11, x: spawnX, y: spawnY });
    await dispatchPointer(page, ".touch-stick-zone", "pointermove", { id: 11, x: spawnX + 35, y: spawnY - 55 });
    await dispatchPointer(page, ".touch-look-stick-zone", "pointerdown", { id: 12, x: lookStickCenter.x, y: lookStickCenter.y });
    await dispatchPointer(page, '[data-touch-btn="fire"]', "pointerdown", { id: 13, x: fireCenter.x, y: fireCenter.y });
    await dispatchPointer(page, ".touch-look-stick-zone", "pointermove", { id: 12, x: lookStickCenter.x - 36, y: lookStickCenter.y + 8 });
    await dispatchPointer(page, '[data-touch-btn="fire"]', "pointermove", { id: 13, x: fireCenter.x - 20, y: fireCenter.y - 10 });
    await H((h) => h.step(0.45));
    const afterCombo = await H((h) => ({
      x: h.app.game.player.x,
      z: h.app.game.player.z,
      yaw: h.app.game.player.yaw,
      mag: h.app.game.inventory.ammo.rifle.mag,
    }));
    await dispatchPointer(page, ".touch-stick-zone", "pointerup", { id: 11, x: spawnX + 35, y: spawnY - 55 });
    await dispatchPointer(page, ".touch-look-stick-zone", "pointerup", { id: 12, x: lookStickCenter.x - 36, y: lookStickCenter.y + 8 });
    await dispatchPointer(page, '[data-touch-btn="fire"]', "pointerup", { id: 13, x: fireCenter.x - 20, y: fireCenter.y - 10 });
    const comboMoved = Math.hypot(afterCombo.x - beforeCombo.x, afterCombo.z - beforeCombo.z);
    const comboYaw = Math.abs(afterCombo.yaw - beforeCombo.yaw);
    const comboFired = beforeCombo.mag - afterCombo.mag;
    check(`${tag}: simultaneous move + look + fire works`, comboMoved > 0.5 && comboYaw > 0.2 && comboFired >= 2, { moved: +comboMoved.toFixed(2), dYaw: +comboYaw.toFixed(3), shots: comboFired });

    // Confirm ADS toggle + screenshot
    const adsBtn = await centerOf(page, '[data-touch-btn="aim"]');
    await dispatchPointer(page, '[data-touch-btn="aim"]', "pointerdown", { id: 20, x: adsBtn.x, y: adsBtn.y });
    await dispatchPointer(page, '[data-touch-btn="aim"]', "pointerup", { id: 20, x: adsBtn.x, y: adsBtn.y });
    await H((h) => h.step(0.35));
    const adsVal = await H((h) => h.app.game.sys.arsenal.weapons.aim);
    check(`${tag}: ADS toggle aims weapon`, adsVal > 0.6, { aim: +adsVal.toFixed(2) });
    await page.screenshot({ path: path.join(outDir, `mobile-${name}-ads.png`), timeout: 120_000 });
    // Toggle ADS off
    await dispatchPointer(page, '[data-touch-btn="aim"]', "pointerdown", { id: 21, x: adsBtn.x, y: adsBtn.y });
    await dispatchPointer(page, '[data-touch-btn="aim"]', "pointerup", { id: 21, x: adsBtn.x, y: adsBtn.y });
    await H((h) => h.step(0.15, false));

    // Confirm crouch toggle
    const crouchBtn = await centerOf(page, '[data-touch-btn="crouch"]');
    await dispatchPointer(page, '[data-touch-btn="crouch"]', "pointerdown", { id: 22, x: crouchBtn.x, y: crouchBtn.y });
    await dispatchPointer(page, '[data-touch-btn="crouch"]', "pointerup", { id: 22, x: crouchBtn.x, y: crouchBtn.y });
    await H((h) => h.step(0.2, false));
    const crouched = await H((h) => h.app.game.player.crouching);
    check(`${tag}: CROUCH toggles crouch`, crouched);
    await dispatchPointer(page, '[data-touch-btn="crouch"]', "pointerdown", { id: 23, x: crouchBtn.x, y: crouchBtn.y });
    await dispatchPointer(page, '[data-touch-btn="crouch"]', "pointerup", { id: 23, x: crouchBtn.x, y: crouchBtn.y });
    await H((h) => h.step(0.15, false));

    // Confirm RELOAD works
    const beforeReload = await H((h) => h.app.game.inventory.ammo.rifle.mag);
    const rldBtn = await centerOf(page, '[data-touch-btn="reload"]');
    await dispatchPointer(page, '[data-touch-btn="reload"]', "pointerdown", { id: 24, x: rldBtn.x, y: rldBtn.y });
    await dispatchPointer(page, '[data-touch-btn="reload"]', "pointerup", { id: 24, x: rldBtn.x, y: rldBtn.y });
    await H((h) => h.step(2.1, false));
    const afterReload = await H((h) => h.app.game.inventory.ammo.rifle.mag);
    check(`${tag}: RELOAD refills magazine`, afterReload === 36 && afterReload > beforeReload, { before: beforeReload, after: afterReload });

    // Confirm SWAP tap cycles weapon
    const swapBtn = await centerOf(page, '[data-touch-btn="swap"]');
    await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerdown", { id: 25, x: swapBtn.x, y: swapBtn.y });
    await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerup", { id: 25, x: swapBtn.x, y: swapBtn.y });
    await H((h) => h.step(0.35, false));
    const swappedTo = await H((h) => h.app.game.sys.arsenal.weapons.current);
    check(`${tag}: SWAP tap cycles weapon`, swappedTo === "scatter", { weapon: swappedTo });

    // Confirm SWAP long-press opens radial and picks rail (bottom slice -> index 2)
    if (name === "portrait") {
      await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerdown", { id: 26, x: swapBtn.x, y: swapBtn.y });
      await page.waitForTimeout(340);
      await dispatchPointer(page, '[data-touch-btn="swap"]', "pointermove", { id: 26, x: swapBtn.x, y: swapBtn.y + 62 });
      const radialOpen = await page.evaluate(() => !document.querySelector(".touch-radial")?.hidden);
      await page.screenshot({ path: path.join(outDir, `mobile-${name}-radial.png`), timeout: 120_000 });
      await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerup", { id: 26, x: swapBtn.x, y: swapBtn.y + 62 });
      await H((h) => h.step(0.35, false));
      const radialPicked = await H((h) => h.app.game.sys.arsenal.weapons.current);
      check(`${tag}: SWAP long-press radial picks weapon`, radialOpen && radialPicked === "rail", { radialOpen, radialPicked });

      // Quick touch settings drawer screenshot
      const tuneBtn = await centerOf(page, '[data-touch-btn="tune"]');
      await dispatchPointer(page, '[data-touch-btn="tune"]', "pointerdown", { id: 27, x: tuneBtn.x, y: tuneBtn.y });
      await dispatchPointer(page, '[data-touch-btn="tune"]', "pointerup", { id: 27, x: tuneBtn.x, y: tuneBtn.y });
      await page.waitForTimeout(80);
      await page.screenshot({ path: path.join(outDir, `mobile-${name}-drawer.png`), timeout: 120_000 });
      await dispatchPointer(page, ".touch-drawer-close", "pointerdown", { id: 28, x: tuneBtn.x, y: tuneBtn.y });
    }

    // Every weapon can be reached with SWAP and fired by touch; held fire keeps the heavy gun and flamethrower going.
    await H((h) => {
      const g = h.app.game;
      g.inventory.weapons = ["pistol", "rifle", "hmg", "scatter", "rail", "flame", "arc"];
      for (const w of g.inventory.weapons) g.inventory.ammo[w].mag = Math.max(g.inventory.ammo[w].mag, 4);
      g.inventory.ammo.hmg.mag = 80;
      g.inventory.ammo.flame.mag = 90;
      h.setState({ pitch: 0.05, god: true });
      h.step(0.3, false);
    });
    await assertNoHudOverlaps(page, `${tag} seven weapons`);
    const used = {};
    for (let i = 0; i < 7; i++) {
      await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerdown", { id: 40, x: swapBtn.x, y: swapBtn.y });
      await dispatchPointer(page, '[data-touch-btn="swap"]', "pointerup", { id: 40, x: swapBtn.x, y: swapBtn.y });
      const [w, before] = await H((h) => {
        h.step(0.7, false);
        const w = h.app.game.sys.arsenal.weapons.current;
        return [w, h.app.game.inventory.ammo[w].mag];
      });
      await dispatchPointer(page, '[data-touch-btn="fire"]', "pointerdown", { id: 41, x: fireCenter.x, y: fireCenter.y });
      const after = await H((h, w) => {
        h.step(w === "hmg" || w === "flame" ? 0.8 : 0.1, false);
        return { mag: h.app.game.inventory.ammo[w].mag, drops: h.app.game.sys.wildfire.drops.length };
      }, w);
      await dispatchPointer(page, '[data-touch-btn="fire"]', "pointerup", { id: 41, x: fireCenter.x, y: fireCenter.y });
      used[w] = before - after.mag;
      if (w === "flame") check(`${tag}: hold-to-fire streams flamethrower fuel`, used[w] > 5 && after.drops > 0, { spent: used[w], drops: after.drops });
    }
    check(`${tag}: hold-to-fire spends heavy-gun belt`, used.hmg > 3, { spent: used.hmg });
    check(`${tag}: SWAP reaches and FIRE shoots all seven weapons`, Object.keys(used).length === 7 && Object.values(used).every((n) => n > 0), used);

    // Confirm Vehicle Mode switches cluster, drives, steers, and exits
    await H((h) => {
      const g = h.app.game;
      const v = g.sys.garage.vehicles.find((q) => q.id === "rover-camp");
      g.sys.garage.enter(v);
      h.step(0.2);
    });
    const driveModeVisible = await page.evaluate(() => !document.querySelector(".touch-drive")?.hidden && document.querySelector(".touch-foot")?.hidden);
    check(`${tag}: vehicle mode switches cluster`, driveModeVisible);
    const vehicleRects = await assertNoHudOverlaps(page, `${tag} vehicle`);
    if (name === "landscape") {
      check(
        `${tag}: vehicle controls stay on the right and the left stays the stick`,
        !!(vehicleRects.actions && vehicleRects.stickBase && vehicleRects.actions.left > viewport.width * 0.5 && vehicleRects.stickBase.right < viewport.width * 0.45),
        { actions: vehicleRects.actions, stick: vehicleRects.stickBase },
      );
    }

    const vStart = await H((h) => ({ x: h.app.game.player.x, z: h.app.game.player.z }));
    const gasBtn = await centerOf(page, '[data-touch-btn="gas"]');
    await dispatchPointer(page, '[data-touch-btn="gas"]', "pointerdown", { id: 30, x: gasBtn.x, y: gasBtn.y });
    await H((h) => h.step(1.2));
    const vMoved = await H((h) => ({ x: h.app.game.player.x, z: h.app.game.player.z, speed: h.app.game.sys.garage.riding?.speed ?? 0 }));
    await page.screenshot({ path: path.join(outDir, `mobile-${name}-vehicle.png`), timeout: 120_000 });
    await dispatchPointer(page, '[data-touch-btn="gas"]', "pointerup", { id: 30, x: gasBtn.x, y: gasBtn.y });
    const drivenDist = Math.hypot(vMoved.x - vStart.x, vMoved.z - vStart.z);
    check(`${tag}: vehicle GAS pedal drives forward`, drivenDist > 2 && vMoved.speed > 1, { metres: +drivenDist.toFixed(2), speed: +vMoved.speed.toFixed(2) });

    // Exit via EXIT button
    const exitBtn = await centerOf(page, '[data-touch-btn="exit"]');
    await dispatchPointer(page, '[data-touch-btn="exit"]', "pointerdown", { id: 31, x: exitBtn.x, y: exitBtn.y });
    await dispatchPointer(page, '[data-touch-btn="exit"]', "pointerup", { id: 31, x: exitBtn.x, y: exitBtn.y });
    await H((h) => h.step(0.15, false));
    const exited = await H((h) => h.app.game.sys.garage.riding === null);
    check(`${tag}: vehicle EXIT button leaves vehicle`, exited);

    // Auto-hide on physical keyboard press, then auto-show on touch
    await page.keyboard.press("KeyA");
    await H((h) => h.step(0.1, false));
    const hiddenAfterKey = await page.evaluate(() => document.querySelector(".touch-ui")?.hidden);
    await dispatchPointer(page, "#view", "pointerdown", { id: 40, x: lookX, y: lookY });
    await dispatchPointer(page, "#view", "pointerup", { id: 40, x: lookX, y: lookY });
    await H((h) => h.step(0.1, false));
    const shownAfterTouch = await page.evaluate(() => !document.querySelector(".touch-ui")?.hidden);
    check(`${tag}: auto-hides on keyboard & auto-shows on touch`, hiddenAfterKey && shownAfterTouch, { hiddenAfterKey, shownAfterTouch });

    // Measure frame timing (software renderer note recorded in JSON)
    const timing = await H((h) => {
      const t0 = performance.now();
      for (let i = 0; i < 6; i++) h.step(1 / 60, false);
      const simMs = (performance.now() - t0) / 6;
      return { simMs: +simMs.toFixed(2) };
    });
    check(`${tag}: fixed-step simulation overhead < 8ms/frame`, timing.simMs < 8, timing);

    check(`${tag}: zero console errors`, errors.length === 0, errors);
    allErrors.push(...errors);
  } finally {
    await ctx.close();
  }
}

const LAYOUTS = [[360, 800], [800, 360], [412, 915], [915, 412], [460, 1024], [1024, 460]];

async function layoutViewports() {
  const { ctx, page, errors } = await open(browser, `${srv.base}/play/?qa=1&seed=1977`, {
    width: 460,
    height: 1024,
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 1,
  });
  try {
    await waitScreen(page, "title");
    await hooks(page, (h) => {
      h.manual(true);
      h.setSeed(1977);
    });
    await waitScreen(page, null);
    await hooks(page, (h) => {
      h.setState({ x: -372, z: 640, yaw: 0.6, pitch: 0.05, time: 0.45, god: true });
      h.step(0.3, false);
    });
    for (const [width, height] of LAYOUTS) {
      await page.setViewportSize({ width, height });
      await hooks(page, (h) => h.step(0.05, false));
      const tag = `${width > height ? "landscape" : "portrait"} (${width}x${height})`;
      const l = await page.evaluate(() => {
        const rect = (sel) => {
          const el = typeof sel === "string" ? document.querySelector(sel) : sel;
          if (!el || el.hidden) return null;
          const r = el.getBoundingClientRect();
          return { id: el.dataset.touchBtn ?? sel, left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
        };
        for (const el of document.querySelectorAll(".touch-foot .touch-btn")) el.hidden = false;
        document.querySelector(".perf").textContent = "Auto · Mobile · 31 fps";
        const alert = document.querySelector(".alert");
        const label = alert.querySelector("span").getBoundingClientRect();
        const box = alert.getBoundingClientRect();
        return {
          look: rect(".touch-look-stick-zone"),
          stick: rect(".touch-stick-zone .touch-stick-base"),
          buttons: [...document.querySelectorAll(".touch-foot .touch-btn")].map(rect),
          vitals: rect(".vitals"),
          arms: rect(".arms"),
          corner: rect(".corner"),
          perf: rect(".perf"),
          alertOk: label.width > 0 && label.left >= box.left && alert.scrollWidth <= alert.clientWidth + 1,
        };
      });
      const parts = [l.look, l.stick, ...l.buttons, l.vitals, l.arms, l.corner];
      if (width > height) parts.push(l.perf);
      const hits = [];
      parts.forEach((a, i) => {
        for (const b of parts.slice(i + 1)) if (rectOverlap(a, b, 0)) hits.push(`${a.id}/${b.id}`);
      });
      const sized = l.look && l.stick && l.look.width === l.stick.width && l.look.height === l.stick.height;
      const level = width < 390 || (l.look.bottom === l.stick.bottom && l.buttons.every((b) => b.left >= l.look.right));
      check(`${tag}: look stick, buttons and HUD do not overlap`, !!(sized && level && l.alertOk && hits.length === 0), { hits, level, alertOk: l.alertOk, look: l.look });
    }
    check("layout viewports: zero console errors", errors.length === 0, errors);
    allErrors.push(...errors);
  } finally {
    await ctx.close();
  }
}

try {
  await runViewport("portrait", { width: 390, height: 844 });
  await runViewport("landscape", { width: 844, height: 390 });
  await layoutViewports();
} finally {
  await browser.close();
  srv.stop();
}

const passed = checks.filter((c) => c.pass).length;
const failed = checks.length - passed;
await writeFile(
  path.join(outDir, "mobile-touch-evidence.json"),
  `${JSON.stringify({ game: "aegis-island", renderer: "SwiftShader (software)", passed, failed, checks }, null, 2)}\n`,
);
console.log(`\n${passed}/${checks.length} passed (${failed} failed)`);
process.exit(failed ? 1 : 0);
