import * as THREE from "three";
import type { App } from "../app/app.ts";
import { oceanMix } from "../audio/ocean-mix.ts";
import { BIOME_IDS, type BiomeId } from "../content/biomes.ts";
import { SETTING_IDS, defOf, type Settings } from "../content/settings/index.ts";
import { SPECIES_BY_ID, speciesOf } from "../content/species/index.ts";
import type { Action } from "../game/input.ts";
import { oceanScene } from "../game/ocean-scene.ts";
import { objective } from "../game/objective.ts";
import type { SaveData } from "../game/save.ts";
import { biomeAt } from "../world/sample.ts";
import { HackPanel } from "../ui/screens/hack.ts";

/** Automation surface for scripts/qa.mjs. Loaded only in development or with ?qa=1. */
export function installHooks(app: App): void {
  const game = () => {
    if (!app.game) throw new Error("no run in progress");
    return app.game;
  };
  const hooks = {
    app,
    /** Takes over the clock. Frames then only happen through step(). */
    manual(on: boolean) {
      app.manual = on;
    },
    setSeed(seed: number, mode: "story" | "skirmish" = "story", chaos = false) {
      app.newIsland(seed, mode, chaos);
    },
    setState(s: { x?: number; y?: number; z?: number; yaw?: number; pitch?: number; hp?: number; time?: number; god?: boolean }) {
      const g = game();
      const p = g.player;
      if (s.x !== undefined && s.z !== undefined) p.place(s.x, s.y ?? g.stage.collision.groundAt(s.x, s.z, 1e4, 0), s.z, s.yaw ?? p.yaw);
      if (s.yaw !== undefined) p.yaw = s.yaw;
      if (s.pitch !== undefined) p.pitch = s.pitch;
      if (s.hp !== undefined) p.hp = s.hp;
      if (s.time !== undefined) g.stage.sky.time = s.time;
      if (s.god) p.invulnerable = 1e6;
    },
    /** Changes settings the way the settings screen does. */
    settings(patch: Partial<Settings>) {
      app.change({ ...app.settings(), ...patch }, true);
      return app.settings();
    },
    /** Every setting with its default and the furthest values it can take. */
    settingLimits: () => SETTING_IDS.map((id) => {
      const d = defOf(id);
      return { id, def: d.def, values: d.kind === "range" ? [d.min, d.max] : d.kind === "toggle" ? [!d.def] : d.options.map((o) => o[0]) };
    }),
    speciesIds: Object.fromEntries(BIOME_IDS.map((b) => [b, speciesOf(b).map((s) => s.id)])) as Record<BiomeId, string[]>,
    /** A field guide portrait as a data URL. */
    portrait: (species: string, variant: number, w = 300, h = 200) => {
      const g = game();
      const genome = g.sys.fauna.wildlife.genome(SPECIES_BY_ID.get(species)!, variant);
      return { name: genome.name, image: g.stage.portrait(genome, w, h).toDataURL() };
    },
    /** Puts animals in the world at a point. Returns how many arrived. */
    spawn(species: string, x: number, z: number, count = 1, variant?: number) {
      const g = game();
      const s = SPECIES_BY_ID.get(species)!;
      const c = g.stage.collision;
      const cave = s.habitat === "cave" || s.habitat === "caveAir";
      return g.sys.fauna.wildlife.introduce(s, { x, y: c.groundAt(x, z, cave ? g.player.y + 2 : 1e4, 0), z }, count, variant);
    },
    creatures: () => game().sys.fauna.wildlife.list.map((c) => ({ species: c.species.id, key: c.genome.key, name: c.genome.name, mood: c.mood, x: c.x, y: c.y, z: c.z, h: c.h, hp: c.hp, alive: c.alive })),
    hold(a: Action, on: boolean) {
      app.input.simulate(a, on);
    },
    /** Runs frames without drawing, then draws the last one and waits for the GPU. */
    step(seconds: number, draw = true) {
      const n = Math.max(1, Math.round(seconds * 60));
      for (let i = 1; i <= n; i++) {
        app.draw = draw && i === n;
        app.frame(1 / 60);
      }
      app.draw = true;
      const gl = app.renderer.getContext();
      if (draw) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    /** Renders a material-ID pass over viewScene and returns exact glove/sleeve/weapon screen-area % plus 2D hand boxes. */
    measureViewmodelCoverage() {
      const g = game();
      const stage = g.stage;
      const renderer = app.renderer;
      const scene = stage.viewScene;
      const cam = stage.viewCamera;
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const rw = Math.max(120, Math.round(vw >= vh ? 480 : 195));
      const rh = Math.max(120, Math.round((rw * vh) / vw));

      const idTarget = new THREE.WebGLRenderTarget(rw, rh, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: true,
        stencilBuffer: false,
      });

      const idMats = {
        gloveL: new THREE.MeshBasicMaterial({ color: 0x00ff00, toneMapped: false }),
        gloveR: new THREE.MeshBasicMaterial({ color: 0x00ffff, toneMapped: false }),
        sleeveL: new THREE.MeshBasicMaterial({ color: 0x0000ff, toneMapped: false }),
        sleeveR: new THREE.MeshBasicMaterial({ color: 0xff00ff, toneMapped: false }),
        weapon: new THREE.MeshBasicMaterial({ color: 0xff0000, toneMapped: false }),
      };

      const savedMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
      const handSideOf = (obj: THREE.Object3D): "L" | "R" | null => {
        let cur: THREE.Object3D | null = obj;
        while (cur) {
          if (cur.name === "Hand_L" || cur.name === "Armature_L" || cur.name === "Sleeve_L" || cur.name === "Cuff_L" || cur.name === "WristCap_L") return "L";
          if (cur.name === "Hand_R" || cur.name === "Armature_R" || cur.name === "Sleeve_R" || cur.name === "Cuff_R" || cur.name === "WristCap_R") return "R";
          cur = cur.parent;
        }
        return null;
      };
      const isGloveMat = (m: THREE.Material | THREE.Material[]): boolean => {
        const list = Array.isArray(m) ? m : [m];
        return list.some((x) => {
          const n = x?.name ?? "";
          return n.includes("GloveLeather") || n.includes("GloveCarbon") || n.includes("GloveStitch") || n.includes("GloveFabric");
        });
      };

      scene.updateMatrixWorld(true);
      cam.updateMatrixWorld(true);
      scene.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        const side = handSideOf(obj);
        savedMats.set(obj, obj.material);
        if (side === "L") obj.material = isGloveMat(obj.material) ? idMats.gloveL : idMats.sleeveL;
        else if (side === "R") obj.material = isGloveMat(obj.material) ? idMats.gloveR : idMats.sleeveR;
        else obj.material = idMats.weapon;
      });

      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      const prevTone = renderer.toneMapping;
      const prevOutput = renderer.outputColorSpace;
      const prevClear = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();

      renderer.toneMapping = THREE.NoToneMapping;
      renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
      renderer.setClearColor(0x000000, 1);
      renderer.autoClear = true;
      renderer.setRenderTarget(idTarget);
      renderer.clear();
      renderer.render(scene, cam);

      const pixels = new Uint8Array(rw * rh * 4);
      renderer.readRenderTargetPixels(idTarget, 0, 0, rw, rh, pixels);

      // Restore renderer & scene state identically
      renderer.setRenderTarget(prevTarget);
      renderer.toneMapping = prevTone;
      renderer.outputColorSpace = prevOutput;
      renderer.setClearColor(prevClear, prevAlpha);
      renderer.autoClear = prevAutoClear;
      for (const [mesh, mat] of savedMats) mesh.material = mat;
      for (const m of Object.values(idMats)) m.dispose();
      idTarget.dispose();

      let gL = 0, gR = 0, sL = 0, sR = 0, wp = 0;
      let occupied = 0;
      let centerOccupied = 0;
      const cx0 = Math.floor(rw * 0.175);
      const cx1 = Math.ceil(rw * 0.825);
      const cy0 = Math.floor(rh * 0.175);
      const cy1 = Math.ceil(rh * 0.825);
      const centerTotal = Math.max(1, (cx1 - cx0) * (cy1 - cy0));
      const boxes = {
        L: { minX: rw, minY: rh, maxX: -1, maxY: -1, pixels: 0 },
        R: { minX: rw, minY: rh, maxX: -1, maxY: -1, pixels: 0 },
      };
      for (let py = 0; py < rh; py++) {
        const sy = rh - 1 - py; // flip WebGL bottom-up row to CSS top-down
        for (let px = 0; px < rw; px++) {
          const i = (py * rw + px) * 4;
          const r = pixels[i], gr = pixels[i + 1], b = pixels[i + 2];
          if (r === 0 && gr === 0 && b === 0) continue;
          occupied++;
          if (px >= cx0 && px < cx1 && sy >= cy0 && sy < cy1) centerOccupied++;
          if (r > 180 && b < 100) {
            wp++;
          } else if (gr > 180 && b < 100) {
            gL++;
            const bx = boxes.L;
            bx.pixels++;
            if (px < bx.minX) bx.minX = px;
            if (px > bx.maxX) bx.maxX = px;
            if (sy < bx.minY) bx.minY = sy;
            if (sy > bx.maxY) bx.maxY = sy;
          } else if (gr > 180 && b > 180) {
            gR++;
            const bx = boxes.R;
            bx.pixels++;
            if (px < bx.minX) bx.minX = px;
            if (px > bx.maxX) bx.maxX = px;
            if (sy < bx.minY) bx.minY = sy;
            if (sy > bx.maxY) bx.maxY = sy;
          } else if (b > 180 && r < 100 && gr < 100) {
            sL++;
          } else if (b > 180 && r > 180) {
            sR++;
          }
        }
      }

      const total = rw * rh;
      const pct = (n: number) => Number(((n * 100) / total).toFixed(2));
      const normBox = (bx: typeof boxes.L) =>
        bx.pixels > 0
          ? {
              x: Number(((bx.minX / rw) * vw).toFixed(1)),
              y: Number(((bx.minY / rh) * vh).toFixed(1)),
              w: Number((((bx.maxX - bx.minX + 1) / rw) * vw).toFixed(1)),
              h: Number((((bx.maxY - bx.minY + 1) / rh) * vh).toFixed(1)),
              visible: true,
            }
          : { x: 0, y: 0, w: 0, h: 0, visible: false };

      return {
        resolution: `${vw}x${vh}`,
        sampleSize: `${rw}x${rh}`,
        weaponFov: Number(cam.fov.toFixed(1)),
        glovePct: pct(gL + gR),
        gloveLeftPct: pct(gL),
        gloveRightPct: pct(gR),
        sleevePct: pct(sL + sR),
        sleeveLeftPct: pct(sL),
        sleeveRightPct: pct(sR),
        weaponPct: pct(wp),
        coveragePct: pct(occupied),
        centerClearPct: Number((100 - (centerOccupied * 100) / centerTotal).toFixed(2)),
        boxL: normBox(boxes.L),
        boxR: normBox(boxes.R),
      };
    },
    measureFingerContacts() {
      const g = game();
      const rig = g.sys.arsenal.weapons;
      const root =
        g.stage.viewScene.getObjectByName(`weapon-${rig.current}`) ??
        g.stage.viewCamera.getObjectByName(`weapon-${rig.current}`) ??
        g.stage.viewScene;
      const names = [
        ["L", "Index", "GripSocket_L"],
        ["L", "Middle", "GripSocket_L"],
        ["L", "Ring", "GripSocket_L"],
        ["L", "Little", "GripSocket_L"],
        ["L", "Thumb", "GripSocket_L"],
        ["R", "Index", "GripSocket_R"],
        ["R", "Middle", "GripSocket_R"],
        ["R", "Ring", "GripSocket_R"],
        ["R", "Little", "GripSocket_R"],
        ["R", "Thumb", "GripSocket_R"],
      ] as const;
      root.updateMatrixWorld(true);
      const weaponMeshes: THREE.Mesh[] = [];
      root.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh) || !obj.visible) return;
        let cur: THREE.Object3D | null = obj;
        let hand = false;
        while (cur) {
          if (cur.name === "Hand_L" || cur.name === "Hand_R" || cur.name === "Armature_L" || cur.name === "Armature_R") {
            hand = true;
            break;
          }
          cur = cur.parent;
        }
        if (!hand) weaponMeshes.push(obj);
      });
      const nearestWeapon = (point: THREE.Vector3): number => {
        let best = 99;
        const vertex = new THREE.Vector3();
        for (const mesh of weaponMeshes) {
          const pos = mesh.geometry.getAttribute("position");
          if (!pos) continue;
          const step = Math.max(1, Math.floor(pos.count / 80));
          for (let i = 0; i < pos.count; i += step) {
            vertex.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
            const d = vertex.distanceTo(point);
            if (d < best) best = d;
          }
        }
        return best;
      };
      const fingers: Record<string, { dist: number; contact: boolean; penetrating: boolean }> = {};
      for (const [side, finger, socketName] of names) {
        const tipName = finger === "Thumb" ? `Thumb_Tip_${side}` : `${finger}_Tip_${side}`;
        const tip = root.getObjectByName(tipName);
        const socket = root.getObjectByName(socketName);
        if (!tip || !socket) {
          fingers[`${side}_${finger}`] = { dist: 99, contact: false, penetrating: false };
          continue;
        }
        const tipW = tip.getWorldPosition(new THREE.Vector3());
        const dist = nearestWeapon(tipW);
        const indexed = side === "R" && finger === "Index";
        fingers[`${side}_${finger}`] = {
          dist: Number(dist.toFixed(4)),
          contact: indexed ? dist < 0.12 : dist < 0.045,
          penetrating: dist < 0.006,
        };
      }
      const palmSeat = (side: "L" | "R", socketName: string) => {
        const palm = root.getObjectByName(`Palm_${side}`);
        const socket = root.getObjectByName(socketName);
        if (!palm || !socket) return { dist: 99, seated: false };
        const dist = palm.getWorldPosition(new THREE.Vector3()).distanceTo(socket.getWorldPosition(new THREE.Vector3()));
        return { dist: Number(dist.toFixed(4)), seated: dist < 0.035 };
      };
      return {
        weapon: rig.current,
        fingers,
        palms: { L: palmSeat("L", "GripSocket_L"), R: palmSeat("R", "GripSocket_R") },
      };
    },
    /** Draws/hides 2D screen-space debug bounding boxes per hand + live coverage % badge. */
    debugHands(on: boolean, label = "") {
      document.getElementById("qa-hand-debug")?.remove();
      if (!on) return null;
      const cov = hooks.measureViewmodelCoverage();
      const overlay = document.createElement("div");
      overlay.id = "qa-hand-debug";
      overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:99999;font-family:monospace;";
      const addBox = (b: typeof cov.boxL, color: string, title: string) => {
        if (!b.visible) return;
        const el = document.createElement("div");
        el.style.cssText = `position:fixed;left:${b.x}px;top:${b.y}px;width:${Math.max(4, b.w)}px;height:${Math.max(4, b.h)}px;border:2px solid ${color};box-sizing:border-box;`;
        const tag = document.createElement("div");
        tag.textContent = title;
        tag.style.cssText = `position:absolute;left:0;top:-20px;background:${color};color:#000;font-size:11px;font-weight:700;padding:1px 5px;white-space:nowrap;`;
        el.appendChild(tag);
        overlay.appendChild(el);
      };
      addBox(cov.boxL, "#22ff66", `Hand_L glove ${cov.gloveLeftPct}%`);
      addBox(cov.boxR, "#22e6ff", `Hand_R glove ${cov.gloveRightPct}%`);
      const hud = document.createElement("div");
      hud.textContent = `${label ? `${label} | ` : ""}${cov.resolution} fov=${cov.weaponFov}° | glove=${cov.glovePct}% (L ${cov.gloveLeftPct}% / R ${cov.gloveRightPct}%) | sleeve=${cov.sleevePct}% | wpn=${cov.weaponPct}%`;
      hud.style.cssText = "position:fixed;left:12px;top:12px;background:rgba(0,0,0,0.82);color:#fff;font-size:12px;font-weight:600;padding:6px 10px;border:1px solid rgba(255,255,255,0.28);border-radius:4px;";
      overlay.appendChild(hud);
      document.body.appendChild(overlay);
      return cov;
    },
    /** The open relay breach, if there is one. */
    hack: () => (app.screens.view instanceof HackPanel ? app.screens.view : null),
    save: (): SaveData => game().snapshot(),
    oceanAt(x: number, z: number, y?: number, yaw = 0) {
      if (!app.stage) throw new Error("no island loaded");
      const world = app.stage.world;
      const ground = y ?? app.stage.collision.groundAt(x, z, 1e4, 0);
      const biome = biomeAt(world, x, z);
      const scene = oceanScene(world, x, ground, z, yaw, biome);
      const mix = oceanMix({ sea: scene.sea, under: 0, engineEnergy: 0, transientDuck: 0, voiceActive: false, occlusion: scene.seaOcclusion });
      return { ...scene, x, z, y: ground, gain: mix.gain, cutoffHz: mix.cutoffHz, biome };
    },
    getDiagnostics() {
      const g = app.game;
      const i = app.renderer.info;
      return {
        screen: app.screen,
        seed: app.stage?.world.seed ?? null,
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        calls: i.render.calls,
        triangles: i.render.triangles,
        objects: app.stage?.objectCounts ?? null,
        pointerLocked: app.input.locked,
        audio: app.audio.running,
        ocean: app.audio.oceanDebug(),
        vehicleAudio: app.audio.vehicleDebug(),
        sky: app.stage && { time: app.stage.sky.time, day: app.stage.sky.day, night: app.stage.sky.night, phase: app.stage.sky.phase, kind: app.stage.climate.kind, wet: app.stage.climate.wet, ...app.stage.climate.now },
        game: g && {
          x: g.player.x, y: g.player.y, z: g.player.z, yaw: g.player.yaw, hp: g.player.hp, shield: g.player.shield, alive: g.player.alive, biome: g.sys.surroundings.biome, under: g.stage.under,
          riding: g.sys.garage.riding?.id ?? null, speed: g.sys.garage.riding?.speed ?? g.player.speed, enemies: g.sys.machines.list.map((e) => [e.id, e.state, Math.round(e.hp)]), bots: g.sys.skirmish.bots.filter((b) => b.alive).length, alert: g.story.alert, relays: [...g.story.relays], prompt: g.sys.interaction.prompt?.text ?? null, objective: objective(g).title,
          creatures: g.sys.fauna.wildlife.list.length, watching: g.sys.guide.watching?.genome.key ?? null, guide: [...g.sys.guide.entries], carry: g.combat.carry, sight: g.combat.sight, grip: g.combat.grip,
          net: g.net && { state: g.net.client.state, remotes: [...g.net.remotes.values()].map((r) => ({ name: r.name, x: r.x, y: r.y, z: r.z, alive: r.alive, riding: r.vehicle?.id ?? null })), mirrors: g.net.mirrors.size },
        },
      };
    },
  };
  Object.assign(window, { __GAME_TEST_HOOKS__: hooks });
}
