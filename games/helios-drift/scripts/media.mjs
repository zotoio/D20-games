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
    const to = h.app.view.world.heavens.sky.orbs.get("tempest").material.uniforms.uDir.value;
    const site = [...g.place.planet.sites].sort((a, b) => Math.abs(to.dot(a.dir) - 0.34) - Math.abs(to.dot(b.dir) - 0.34))[0];
    h.descend(site.id);
    // Stand so that the ship is between the lens and the giant.
    const flat = to.clone().addScaledVector(g.up, -to.dot(g.up)).normalize();
    const side = flat.clone().cross(g.up);
    h.out();
    g.crew.pos.copy(g.ship.pos).addScaledVector(flat, -24).addScaledVector(side, -9).setLength(g.ship.pos.length());
    h.step(0.4, false);
    h.lookAt(g.eye().pos.clone().addScaledVector(to, 1000));
    g.crew.pitch *= 0.55;
  },
  jungle: (h) => {
    const g = h.app.game;
    h.travel("verdance");
    const site = g.place.planet.sites.find((s) => s.kind === "flat") ?? g.place.planet.sites[0];
    h.descend(site.id);
    h.out(22);
  },
  crossing: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.give("horizon");
    g.sys.transit.launch("meridian", "cruise");
    g.state.ahead = [];
    h.app.view.rig.chase = true;
    h.step(3, false);
  },
  orbit: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.app.view.rig.chase = true;
    const p = g.place.ports[0];
    h.face(p.core.clone(), 900, 90);
  },
  bridge: (h) => {
    const g = h.app.game;
    h.travel("verdance");
    h.give("horizon");
    g.ship.pos.setLength(g.place.planet.radius + 7000);
    h.stand("helm");
  },
  hold: (h) => {
    const g = h.app.game;
    h.travel("vitrea");
    h.give("mule");
    g.state.ship.cargo = { titanium: 160, food: 90, components: 60 };
    h.stand("cargo");
    g.crew.yaw += Math.PI - 0.5;
    g.crew.pitch = 0;
  },
};

try {
  await page.waitForFunction(() => window.__GAME_TEST_HOOKS__.app.view.ready, null, { timeout: 90_000 });
  await page.getByRole("button", { name: "New career" }).click();
  await H((h) => {
    h.manual(true);
    h.app.change("quality", "high");
    h.app.change("hints", false);
  });
  for (const [name, set] of Object.entries(SHOTS)) {
    if (wanted.length && !wanted.includes(name)) continue;
    await H((h) => {
      h.app.view.rig.chase = false;
      h.travel("vitrea");
      h.give("dart");
    });
    await H(set);
    await H((h) => {
      h.settle();
      // Notices from setting the scene run out before the picture.
      h.step(7, false);
      h.step(1 / 60);
    });
    await page.screenshot({ path: path.join(out, `${name}.jpg`), type: "jpeg", quality: 86 });
    console.log(name);
  }
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  await browser.close();
  stop();
}
