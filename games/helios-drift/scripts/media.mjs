import { mkdir } from "node:fs/promises";
import path from "node:path";
import { hooks, launch, open, serve } from "./lib.mjs";

/**
 * Takes the pictures in artifacts/media from the production build.
 * Usage: pnpm build && pnpm media [name ...]
 */
const out = path.resolve(import.meta.dirname, "../artifacts/media");
await mkdir(out, { recursive: true });
const wanted = process.argv.slice(2);
const { base, stop } = await serve();
const browser = await launch();
const { page, errors } = await open(browser, `${base}/?qa=1&seed=1977`, { width: 1600, height: 900 });
const H = (fn, arg) => hooks(page, fn, arg);

const SHOTS = {
  giant: (h) => {
    const g = h.app.game;
    h.travel("keraunos");
    h.step(0.1, false);
    const giant = () => h.app.view.world.heavens.sky.orbs.get("tempest").material.uniforms.uDir.value.clone();
    // The giant is never far from the sun in this sky, so take a time and a place with it low and the sun above the frame.
    let best = { score: -9 };
    const now = g.state.time;
    for (let i = 0; i < 120; i++) {
      g.state.time = now + i * 2;
      h.step(1 / 60);
      const dir = giant();
      const sun = g.place.sun(g.state.time);
      for (const site of g.place.planet.sites) {
        const high = sun.x * site.dir.x + sun.y * site.dir.y + sun.z * site.dir.z;
        const low = dir.dot(site.dir);
        const score = high - low - 4 * Math.abs(low - 0.3);
        if (score > best.score) best = { score, time: g.state.time, site };
      }
    }
    g.state.time = best.time;
    h.step(1 / 60);
    const to = giant();
    const { site } = best;
    h.descend(site.id);
    // Stand so that the ship is between the lens and the giant.
    const flat = to.clone().addScaledVector(g.up, -to.dot(g.up)).normalize();
    const side = flat.clone().cross(g.up);
    h.out();
    g.crew.pos.copy(g.ship.pos).addScaledVector(flat, -25).addScaledVector(side, -8).setLength(g.ship.pos.length());
    h.step(0.4, false);
    h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000));
    g.crew.pitch *= 0.55;
  },
  jungle: (h) => {
    const g = h.app.game;
    h.travel("verdance");
    h.give("horizon");
    const site = g.place.planet.sites.filter((s) => !s.guards.length)[4];
    h.hover(site.id, 42, 900);
    // Beside the ship and a little above, over the canopy.
    return { turn: 0.75, far: 2.5, high: 0.55, level: true };
  },
  crossing: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.give("horizon");
    g.sys.transit.launch("meridian", "cruise");
    g.state.ahead = [];
    h.step(3, false);
    return { turn: 0.85, far: 2.3, high: 0.55, settle: 1.5 };
  },
  orbit: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.app.view.rig.chase = true;
    const p = g.place.ports[0];
    const across = p.toward.clone().cross(p.up);
    g.ship.pos.copy(p.core).addScaledVector(p.toward, -330).addScaledVector(across, 60).addScaledVector(p.up, 30);
    h.face(p.core.clone().addScaledVector(across, -50), 360, 20);
  },
  bridge: (h) => {
    const g = h.app.game;
    h.travel("verdance");
    h.give("horizon");
    g.ship.pos.setLength(g.place.planet.radius + 7000);
    g.crew.mode = "walk";
    g.crew.pos.set(1.7, 3.2, -8.9);
    g.crew.yaw = 0.35;
    g.crew.pitch = -0.02;
  },
  hold: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.give("mule");
    g.state.ship.cargo = { titanium: 160, food: 90, components: 60 };
    g.ship.pos.setLength(g.place.planet.radius + 5000);
    g.crew.mode = "walk";
    g.crew.pos.set(0, 0, -1.4);
    g.crew.yaw = Math.PI;
    g.crew.pitch = 0.1;
  },
};

/** Puts the lens at an angle round the ship, in ship lengths from it. */
const round = (h, { turn, far, high, level }) => {
  const { rig } = h.app.view;
  const { camera } = h.app.stage;
  const V = camera.position.constructor;
  const m = camera.matrixWorld.clone();
  rig.orbit = true;
  rig.circle = () => {
    const { ship, up: sky } = h.app.game;
    const r = ship.def.radius;
    const up = level ? sky.clone() : ship.up;
    const back = ship.forward.negate();
    back.addScaledVector(up, -back.dot(up)).normalize();
    const right = new V().crossVectors(up, back);
    camera.position.copy(ship.pos).addScaledVector(back, Math.cos(turn) * far * r).addScaledVector(right, Math.sin(turn) * far * r).addScaledVector(up, high * r);
    camera.quaternion.setFromRotationMatrix(m.lookAt(camera.position, ship.pos, up));
  };
};

try {
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 90_000 });
  await page.getByRole("button", { name: "New career" }).click();
  await H((h) => {
    h.manual(true);
    h.app.change("quality", "high");
    h.app.change("hints", false);
    // Prompts and markers would lie across the subject.
    const style = document.createElement("style");
    style.textContent = ".hud .prompt, .hud > canvas { visibility: hidden !important }";
    document.head.append(style);
  });
  for (const [name, set] of Object.entries(SHOTS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await H((h) => {
      h.app.view.rig.chase = h.app.view.rig.orbit = false;
      delete h.app.view.rig.circle;
      h.app.game.state.voyage = null;
      window.__noon ??= h.app.game.state.time;
      h.app.game.state.time = window.__noon;
      h.travel("vitrea");
      h.give("dart");
    });
    const lens = await H(set);
    if (lens) await H(round, lens);
    await H((h, s) => {
      h.settle();
      // Notices from setting the scene run out before the picture.
      h.step(s, false);
      for (const p of document.querySelectorAll(".notices p")) p.remove();
      h.settle();
      h.step(1 / 60);
    }, lens?.settle ?? 7);
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86 });
    console.log(name);
  }
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
  stop();
}
