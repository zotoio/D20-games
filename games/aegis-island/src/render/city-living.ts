import * as THREE from "three";
import { cloneStaticGlb, loadGlb, publicAssetUrl } from "@demos/render";
import type { GLTF } from "three/addons/loaders/GLTFLoader.js";
import type { CityData, CityShop, CityStall, World } from "../world/types.ts";
import { shared, triplanar, type MaterialLibrary } from "./materials.ts";

export interface CityKitAssets {
  roofGable: GLTF | null;
  balcony: GLTF | null;
  awning: GLTF | null;
  waterTank: GLTF | null;
  chimney: GLTF | null;
  marketStall: GLTF | null;
  brazier: GLTF | null;
  wreck: GLTF | null;
  shopFront: GLTF | null;
  streetLantern: GLTF | null;
}

const kitCache: CityKitAssets = {
  roofGable: null,
  balcony: null,
  awning: null,
  waterTank: null,
  chimney: null,
  marketStall: null,
  brazier: null,
  wreck: null,
  shopFront: null,
  streetLantern: null,
};

let kitPromise: Promise<void> | null = null;

export function preloadCityKitAssets(): Promise<void> {
  if (kitPromise) return kitPromise;
  const load = async (key: keyof CityKitAssets, file: string) => {
    try {
      kitCache[key] = await loadGlb(publicAssetUrl(`assets/models/city/${file}`));
    } catch {
      kitCache[key] = null;
    }
  };
  kitPromise = Promise.all([
    load("roofGable", "city-roof-gable.glb"),
    load("balcony", "city-balcony.glb"),
    load("awning", "city-awning.glb"),
    load("waterTank", "city-water-tank.glb"),
    load("chimney", "city-chimney.glb"),
    load("marketStall", "city-market-stall.glb"),
    load("brazier", "city-brazier.glb"),
    load("wreck", "city-wreck.glb"),
    load("shopFront", "city-shop-front.glb"),
    load("streetLantern", "city-street-lantern.glb"),
  ]).then(() => undefined);
  return kitPromise;
}

export function cityKitAssets(): Readonly<CityKitAssets> {
  return kitCache;
}

function makeSignTexture(label: string, accentHex: number, bgHex: string, vertical = false): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = vertical ? 192 : 512;
  c.height = vertical ? 512 : 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const accent = `#${accentHex.toString(16).padStart(6, "0")}`;
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, c.width, c.height);
    // Subtle weathered panel border
    ctx.strokeStyle = accent;
    ctx.lineWidth = vertical ? 8 : 6;
    ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
    ctx.fillStyle = "#f7f3e8";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (vertical) {
      const chars = label.replace(/\s+/g, " ").slice(0, 14).split("");
      ctx.font = "bold 28px monospace";
      const step = (c.height - 56) / Math.max(1, chars.length);
      chars.forEach((ch, i) => ctx.fillText(ch, c.width / 2, 34 + i * step + step * 0.5));
    } else {
      ctx.font = "bold 40px system-ui, sans-serif";
      ctx.fillText(label, c.width / 2, c.height / 2 + 2, c.width - 36);
      // Warm neon tube underline
      ctx.fillStyle = accent;
      ctx.fillRect(28, c.height - 24, c.width - 56, 5);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Rich interior-parallax window backing texture so shopfronts clearly read as warm, stocked,
 * inhabited rooms (shelves, hanging lamps, jars/crates, counter glow) even from street level.
 */
function makeShopInteriorTexture(kind: CityShop["kind"], tintHex: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (ctx) {
    const tint = `#${tintHex.toString(16).padStart(6, "0")}`;
    const grd = ctx.createRadialGradient(128, 32, 8, 128, 96, 175);
    grd.addColorStop(0, "#fff8e6");
    grd.addColorStop(0.35, tint);
    grd.addColorStop(1, "#211914");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, 256, 192);
    // Warm ceiling bulb fixture
    ctx.fillStyle = "#fffde8";
    ctx.beginPath();
    ctx.arc(128, 28, 12, 0, Math.PI * 2);
    ctx.fill();
    // Back shelf rows
    ctx.fillStyle = "rgba(28,22,18,0.82)";
    for (const y of [68, 102, 134]) {
      ctx.fillRect(16, y, 224, 6);
      // Stocked items silhouetted on shelves
      for (let x = 24; x < 228; x += 22) {
        const h = 10 + ((x * 13 + y * 7) % 18);
        const colors =
          kind === "pharmacy"
            ? ["#d8f6ec", "#7ed3a8", "#f0e6c8"]
            : kind === "radio"
              ? ["#547a94", "#3b4e5a", "#4ce0f0"]
              : kind === "food"
                ? ["#d85e36", "#e0ab3c", "#6f8f48"]
                : kind === "workshop"
                  ? ["#6b7278", "#8f5f3c", "#c29242"]
                  : ["#b87a4a", "#5f8c7b", "#c9b38c"];
        ctx.fillStyle = colors[(x + y) % colors.length]!;
        ctx.fillRect(x, y - h, 14, h);
      }
      ctx.fillStyle = "rgba(28,22,18,0.82)";
    }
    // Lower wooden counter silhouette
    ctx.fillStyle = "#2b1f16";
    ctx.fillRect(0, 148, 256, 44);
    ctx.fillStyle = "rgba(255,220,165,0.22)";
    ctx.fillRect(0, 148, 256, 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeClothTexture(baseHex: number, striped = true): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (ctx) {
    const col = new THREE.Color(baseHex);
    const light = `#${col.clone().lerp(new THREE.Color(0xf6eedb), 0.72).getHexString()}`;
    const dark = `#${col.getHexString()}`;
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 128, 128);
    if (striped) {
      ctx.fillStyle = light;
      for (let x = 0; x < 128; x += 32) ctx.fillRect(x, 0, 14, 128);
    }
    // Subtle woven grime
    ctx.fillStyle = "rgba(20,16,12,0.12)";
    ctx.fillRect(0, 108, 128, 20);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

interface AnimatedSign {
  mat: THREE.MeshBasicMaterial;
  base: number;
  phase: number;
  flicker: boolean;
}

interface AnimatedSteam {
  mesh: THREE.Mesh;
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  strength: number;
}

interface AnimatedGull {
  mesh: THREE.Group;
  left: THREE.Mesh;
  right: THREE.Mesh;
  cx: number;
  cy: number;
  cz: number;
  radius: number;
  angle: number;
  speed: number;
  phase: number;
}

/**
 * Living City architectural dressing, shops, stalls, market cobbles, wires, laundry,
 * flags, neon dusk signs, steam vents & coastal gulls.
 */
export class CityLiving {
  readonly group = new THREE.Group();
  readonly counts = { buildings: 0, shops: 0, stalls: 0, wires: 0, flags: 0, gulls: 0 };
  private readonly disposables: { dispose(): void }[] = [];
  private readonly clothMats: THREE.ShaderMaterial[] = [];
  private readonly bulbMats: THREE.MeshBasicMaterial[] = [];
  private readonly interiorMats: THREE.MeshBasicMaterial[] = [];
  private readonly neonSigns: AnimatedSign[] = [];
  private readonly steam: AnimatedSteam[] = [];
  private readonly gulls: AnimatedGull[] = [];
  private readonly data: CityData | undefined;

  constructor(world: World, lib: MaterialLibrary, shadows: boolean) {
    this.data = world.cityData;
    if (!this.data) return;
    const d = this.data;
    this.counts.buildings = d.buildings.length;
    this.counts.shops = d.shops.length;
    this.counts.stalls = d.stalls.length;
    this.counts.wires = d.wires.length;
    this.counts.flags = d.flags.length;

    const kit = cityKitAssets();
    this.buildMarketCobbles(d, lib);
    this.buildArchitecture(d, lib, kit, shadows);
    this.buildShops(d, kit, shadows);
    this.buildStalls(d, kit, shadows);
    this.buildBrazierAndWreckProps(d, kit, shadows);
    this.buildWiresAndLaundry(d);
    this.buildFlags(d);
    this.buildNeonSigns(d);
    this.buildSteamVents(d);
    this.buildGulls(d);
  }

  private track<T extends { dispose(): void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private buildMarketCobbles(d: CityData, lib: MaterialLibrary): void {
    const { marketCenter: mc } = d;
    const geo = this.track(new THREE.PlaneGeometry(mc.size - 0.8, mc.size - 0.8));
    geo.rotateX(-Math.PI / 2);
    const mat = this.track(
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "city-cobble", {
        pair: lib.pair("cobble"),
        tile: 0.28,
        space: "world",
        antiTile: true,
        bump: 1.35,
        color: "diffuseColor.rgb *= 0.54;",
      }),
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(mc.x, mc.y + 0.03, mc.z);
    mesh.receiveShadow = true;
    this.group.add(mesh);

    // Subtle concentric stone apron ring around the central fire pit
    const ringGeo = this.track(new THREE.RingGeometry(1.4, 3.8, 24));
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6b655c, roughness: 0.88, metalness: 0.04 }));
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(mc.x, mc.y + 0.05, mc.z);
    ring.receiveShadow = true;
    this.group.add(ring);
  }

  private buildArchitecture(d: CityData, lib: MaterialLibrary, kit: Readonly<CityKitAssets>, shadows: boolean): void {
    // Architectural PBR materials from ComfyUI Z-Image-Turbo 2K maps (with procedural fallback!)
    const plasterMat = this.track(
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "city-plaster", {
        pair: lib.pair("plaster"),
        tile: 0.22,
        antiTile: true,
        bump: 0.9,
      }),
    );
    const brickMat = this.track(
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "city-brick", {
        pair: lib.pair("brick"),
        tile: 0.35,
        antiTile: true,
        bump: 1.15,
      }),
    );
    const corrugatedMat = this.track(
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0.8 }), "city-corrugated", {
        pair: lib.pair("corrugated"),
        tile: 0.42,
        bump: 1.1,
      }),
    );
    const woodMat = this.track(
      triplanar(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), "city-wood", {
        pair: lib.pair("painted_wood"),
        tile: 0.45,
        bump: 0.85,
      }),
    );
    const darkMetal = this.track(new THREE.MeshStandardMaterial({ color: 0x353b42, roughness: 0.56, metalness: 0.72 }));
    const grimeMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x1a1714,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );

    const boxGeo = this.track(new THREE.BoxGeometry(1, 1, 1));
    const shutterItems: { m: THREE.Matrix4; c: number }[] = [];
    const stairItems: THREE.Matrix4[] = [];
    const antennaItems: THREE.Matrix4[] = [];
    const decalItems: THREE.Matrix4[] = [];
    const wallClad: { wall: "plaster" | "brick" | "painted_wood" | "corrugated"; m: THREE.Matrix4; c: number }[] = [];
    const up = new THREE.Vector3(0, 1, 0);

    for (let i = 0; i < d.buildings.length; i++) {
      const b = d.buildings[i]!;
      const cy = Math.cos(b.yaw);
      const sy = Math.sin(b.yaw);
      const toW = (lx: number, ly: number, lz: number) =>
        new THREE.Vector3(b.x + lx * cy + lz * sy, b.y + ly, b.z - lx * sy + lz * cy);

      // Subtle architectural cladding strip over ground/lower floors to break concrete monotony
      if (b.wall !== "concrete" && b.w >= 8 && b.d >= 8) {
        const lowerH = Math.min(b.h, 8.2);
        const m = new THREE.Matrix4().compose(
          toW(0, lowerH * 0.5, 0),
          new THREE.Quaternion().setFromAxisAngle(up, b.yaw),
          new THREE.Vector3(b.w + 0.14, lowerH, b.d + 0.14),
        );
        wallClad.push({ wall: b.wall, m, c: b.tint });
      }

      // Pitched corrugated gable roof GLB for low/mid-rise buildings
      if (b.roof === "gable" && kit.roofGable) {
        const g = cloneStaticGlb(kit.roofGable, { castShadow: shadows, receiveShadow: true, envMapIntensity: 0.9 });
        g.position.set(b.x, b.y + b.h + 0.1, b.z);
        g.rotation.y = b.yaw + (b.d > b.w ? Math.PI / 2 : 0);
        const span = Math.max(b.w, b.d) / 9.2;
        const depth = Math.min(b.w, b.d) / 6.8;
        g.scale.set(span, Math.min(1.65, Math.max(0.95, depth * 0.92)), depth);
        this.group.add(g);
      } else if (b.roof === "shed") {
        // Sloped corrugated lean-to roof cap
        const sm = new THREE.Matrix4().compose(
          toW(0, b.h + 0.65, 0),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0.11, b.yaw, 0)),
          new THREE.Vector3(b.w + 0.9, 0.24, b.d + 1.1),
        );
        wallClad.push({ wall: "corrugated", m: sm, c: 0x6c777e });
      }

      // Wrought-iron balconies with planters on front/side facades
      if (kit.balcony && b.balconies > 0 && b.h >= 9) {
        const count = Math.min(b.balconies, 3);
        for (let k = 0; k < count; k++) {
          const fy = 4.6 + k * 3.8;
          if (fy > b.h - 2.4) break;
          const side = (i + k) % 2 === 0 ? 1 : -1;
          const g = cloneStaticGlb(kit.balcony, { castShadow: shadows, receiveShadow: true, envMapIntensity: 0.95 });
          g.position.copy(toW(((k - (count - 1) * 0.5) * 3.8) % (b.w * 0.45), fy, side * (b.d * 0.5 + 0.12)));
          g.rotation.y = b.yaw + (side > 0 ? 0 : Math.PI);
          g.scale.set(1.05, 1, 1);
          this.group.add(g);
        }
      }

      // Rooftop water tank GLB (skip shadows on high-altitude small props for crisp fast shadow maps)
      if (kit.waterTank && b.hasWaterTank && b.h >= 12) {
        const g = cloneStaticGlb(kit.waterTank, { castShadow: false, receiveShadow: true, envMapIntensity: 0.9 });
        g.position.copy(toW(b.w * 0.22, b.h + 0.6, -b.d * 0.18));
        g.rotation.y = b.yaw + (i % 4) * 0.4;
        g.scale.setScalar(1.05);
        this.group.add(g);
      }

      // Masonry chimney GLB
      if (kit.chimney && b.hasChimney) {
        const g = cloneStaticGlb(kit.chimney, { castShadow: false, receiveShadow: true, envMapIntensity: 0.8 });
        g.position.copy(toW(-b.w * 0.26, b.h + (b.roof === "gable" ? 1.2 : 0.4), b.d * 0.2));
        g.rotation.y = b.yaw;
        g.scale.setScalar(1.1);
        this.group.add(g);
      }

      // Exterior steel fire-escape balconies & vertical corner rails flush against facade
      if (b.hasStairs && b.h >= 11 && b.h <= 38) {
        const sz = b.d * 0.5 + 0.55;
        const levels = Math.min(3, Math.floor((b.h - 4) / 4.2));
        for (let l = 0; l < levels; l++) {
          const ly = 3.8 + l * 4.2;
          stairItems.push(
            new THREE.Matrix4().compose(toW(0, ly, sz), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(3.8, 0.14, 1.05)),
            new THREE.Matrix4().compose(toW(0, ly + 0.92, sz + 0.48), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(3.8, 0.08, 0.08)),
          );
        }
        for (const sx of [-1.85, 1.85]) {
          stairItems.push(
            new THREE.Matrix4().compose(toW(sx, 3.8 + ((levels - 1) * 4.2) * 0.5, sz + 0.48), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(0.08, Math.max(2, levels * 4.2), 0.08)),
          );
        }
      }

      // Painted wooden window shutters flanking upper bays
      const shutterColors = [0x3c6966, 0x7d3f32, 0x3b506b, 0x5c6b48, 0x877246];
      const shCol = shutterColors[i % shutterColors.length]!;
      for (let s = 0; s < Math.min(b.shutters, 4); s++) {
        const fy = 5.4 + (s % 2) * 3.6;
        if (fy > b.h - 2.0) continue;
        const fx = -b.w * 0.3 + ((s * 3.7) % Math.max(2, b.w * 0.6));
        const face = s < 2 ? 1 : -1;
        for (const wing of [-1, 1]) {
          shutterItems.push({
            m: new THREE.Matrix4().compose(
              toW(fx + wing * 0.85, fy, face * (b.d * 0.5 + 0.14)),
              new THREE.Quaternion().setFromAxisAngle(up, b.yaw),
              new THREE.Vector3(0.46, 1.55, 0.09),
            ),
            c: shCol,
          });
        }
      }

      // Tall comms antennas with crossbars
      if (b.hasAntenna) {
        const ah = 4.5 + (i % 4) * 1.8;
        antennaItems.push(
          new THREE.Matrix4().compose(toW(b.w * 0.18, b.h + 0.8 + ah * 0.5, b.d * 0.22), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(0.11, ah, 0.11)),
          new THREE.Matrix4().compose(toW(b.w * 0.18, b.h + ah * 0.72, b.d * 0.22), new THREE.Quaternion().setFromAxisAngle(up, b.yaw), new THREE.Vector3(1.6, 0.07, 0.07)),
        );
      }

      // Weathering & soot damage streaks along lower plinths & around fire-damaged corners
      if (b.damage > 0.35) {
        decalItems.push(
          new THREE.Matrix4().compose(
            toW((i % 2 === 0 ? 1 : -1) * b.w * 0.18, 1.8 + b.damage * 2.4, b.d * 0.5 + 0.1),
            new THREE.Quaternion().setFromAxisAngle(up, b.yaw),
            new THREE.Vector3(2.8 + b.damage * 2.2, 3.6 + b.damage * 3.8, 0.05),
          ),
        );
      }
    }

    // Batch cladding overlays per material
    for (const [key, mat] of [
      ["plaster", plasterMat],
      ["brick", brickMat],
      ["corrugated", corrugatedMat],
      ["painted_wood", woodMat],
    ] as const) {
      const list = wallClad.filter((x) => x.wall === key);
      if (!list.length) continue;
      const im = new THREE.InstancedMesh(boxGeo, mat, list.length);
      list.forEach((it, idx) => {
        im.setMatrixAt(idx, it.m);
        im.setColorAt(idx, new THREE.Color(it.c));
      });
      im.castShadow = shadows;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    }

    if (shutterItems.length) {
      const im = new THREE.InstancedMesh(boxGeo, woodMat, shutterItems.length);
      shutterItems.forEach((it, idx) => {
        im.setMatrixAt(idx, it.m);
        im.setColorAt(idx, new THREE.Color(it.c));
      });
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    }

    if (stairItems.length) {
      const im = new THREE.InstancedMesh(boxGeo, darkMetal, stairItems.length);
      stairItems.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.castShadow = shadows;
      im.computeBoundingSphere();
      this.group.add(im);
    }

    if (antennaItems.length) {
      const im = new THREE.InstancedMesh(boxGeo, darkMetal, antennaItems.length);
      antennaItems.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.computeBoundingSphere();
      this.group.add(im);
    }

    if (decalItems.length) {
      const im = new THREE.InstancedMesh(boxGeo, grimeMat, decalItems.length);
      decalItems.forEach((m, idx) => im.setMatrixAt(idx, m));
      im.computeBoundingSphere();
      this.group.add(im);
    }
  }

  private buildShops(d: CityData, kit: Readonly<CityKitAssets>, shadows: boolean): void {
    const winGeo = this.track(new THREE.PlaneGeometry(3.8, 2.35));
    const signGeo = this.track(new THREE.PlaneGeometry(4.4, 0.92));
    const glassMat = this.track(
      new THREE.MeshPhysicalMaterial({
        color: 0xd8eef5,
        transparent: true,
        opacity: 0.22,
        roughness: 0.08,
        metalness: 0.12,
        reflectivity: 0.85,
        clearcoat: 1.0,
      }),
    );
    const woodMat = this.track(new THREE.MeshStandardMaterial({ color: 0x6b4b32, roughness: 0.82 }));
    const metalMat = this.track(new THREE.MeshStandardMaterial({ color: 0x3b4249, roughness: 0.52, metalness: 0.68 }));
    const crateGeo = this.track(new THREE.BoxGeometry(0.65, 0.45, 0.52));
    const tableGeo = this.track(new THREE.CylinderGeometry(0.56, 0.56, 0.06, 12));
    const legGeo = this.track(new THREE.CylinderGeometry(0.04, 0.05, 0.74, 8));
    const chairGeo = this.track(new THREE.BoxGeometry(0.4, 0.06, 0.4));

    for (const shop of d.shops) {
      const root = new THREE.Group();
      root.position.set(shop.x, shop.y, shop.z);
      root.rotation.y = shop.yaw;

      // Sculpted Blender storefront frame
      if (kit.shopFront) {
        const sf = cloneStaticGlb(kit.shopFront, { castShadow: shadows, receiveShadow: true, envMapIntensity: 0.9 });
        sf.scale.set(shop.width / 5.2, 1.08, 1.05);
        root.add(sf);
      }

      // Striped awning GLB
      if (kit.awning) {
        const aw = cloneStaticGlb(kit.awning, { castShadow: shadows, receiveShadow: true });
        aw.position.set(0, 2.75, 0.35);
        aw.scale.set(shop.width / 4.2, 1.0, 1.05);
        const clothTex = this.track(makeClothTexture(shop.awningColor, true));
        aw.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            const m = o.material as THREE.MeshStandardMaterial;
            if (m?.name?.includes("Awning_Cloth")) {
              o.material = this.track(new THREE.MeshStandardMaterial({ map: clothTex, roughness: 0.88, side: THREE.DoubleSide }));
            }
          }
        });
        root.add(aw);
      }

      // Warm lit interior glimpse behind storefront glazing!
      const intTex = this.track(makeShopInteriorTexture(shop.kind, shop.interiorColor));
      const intMat = this.track(new THREE.MeshBasicMaterial({ map: intTex, color: new THREE.Color(0.95, 0.92, 0.88) }));
      this.interiorMats.push(intMat);
      const back = new THREE.Mesh(winGeo, intMat);
      back.position.set(0, 1.48, -0.02);
      back.scale.set(Math.min(1.1, shop.width / 5.2), 1.0, 1);
      root.add(back);

      // Subtle glossy Fresnel pane over interior
      const pane = new THREE.Mesh(winGeo, glassMat);
      pane.position.set(0, 1.48, 0.14);
      pane.scale.set(Math.min(1.1, shop.width / 5.2), 1.0, 1);
      root.add(pane);

      // Sloped corrugated roof cap over freestanding shopfront pavilion so it looks finished from 360 deg
      const roofCap = new THREE.Mesh(
        this.track(new THREE.BoxGeometry(shop.width + 0.4, 0.18, 2.75)),
        this.track(new THREE.MeshStandardMaterial({ color: 0x4b5359, roughness: 0.62, metalness: 0.55 })),
      );
      roofCap.position.set(0, 3.85, -1.0);
      roofCap.rotation.x = 0.08;
      roofCap.receiveShadow = true;
      root.add(roofCap);

      // Shop fascia signage canvas
      const sTex = this.track(makeSignTexture(shop.sign, shop.neonColor, "#1d2024", false));
      const sMat = this.track(new THREE.MeshBasicMaterial({ map: sTex }));
      this.neonSigns.push({ mat: sMat, base: 1.0, phase: shop.x * 0.13 + shop.z * 0.09, flicker: shop.kind === "radio" || shop.kind === "cafe" });
      const sign = new THREE.Mesh(signGeo, sMat);
      sign.position.set(0, 3.68, 0.42);
      sign.scale.set(Math.min(1.25, shop.width / 4.8), 1, 1);
      root.add(sign);

      // Hanging street lantern beside the doorway
      if (kit.streetLantern) {
        const lt = cloneStaticGlb(kit.streetLantern, { castShadow: false, receiveShadow: false });
        lt.position.set(shop.width * 0.38, 2.38, 0.95);
        lt.scale.setScalar(1.2);
        root.add(lt);
      }

      // Display goods crates outside general/food/workshop/pharmacy shops
      for (let k = -1; k <= 1; k++) {
        const cr = new THREE.Mesh(crateGeo, k === 0 ? metalMat : woodMat);
        cr.position.set(k * 0.85 - 0.9, 0.22 + (k === 0 ? 0.15 : 0), 0.95 + (k % 2) * 0.18);
        cr.rotation.y = k * 0.14;
        cr.castShadow = shadows;
        root.add(cr);
      }

      // Café bistro tables outside cafés and food shops
      if (shop.kind === "cafe" || shop.kind === "food") {
        for (const tx of [-1.4, 1.2]) {
          const top = new THREE.Mesh(tableGeo, woodMat);
          top.position.set(tx, 0.74, 2.15);
          const leg = new THREE.Mesh(legGeo, metalMat);
          leg.position.set(tx, 0.37, 2.15);
          const ch1 = new THREE.Mesh(chairGeo, woodMat);
          ch1.position.set(tx - 0.75, 0.44, 2.15);
          const ch2 = new THREE.Mesh(chairGeo, woodMat);
          ch2.position.set(tx + 0.75, 0.44, 2.15);
          root.add(top, leg, ch1, ch2);
        }
      }

      // TODO(shops): Hook interactive trade/loot UI here once vendor economy state is added in src/game.
      this.group.add(root);
    }
  }

  private buildStalls(d: CityData, kit: Readonly<CityKitAssets>, shadows: boolean): void {
    const goodsColors: Record<CityStall["goods"], number[]> = {
      produce: [0xd94b2b, 0x56963d, 0xe8a82e],
      fish: [0x82adc4, 0x5b7c8f, 0xc9d7de],
      salvage: [0x787e82, 0x99653e, 0x4b5861],
      cloth: [0xb84a32, 0x2f6b64, 0xd9a74a],
      electronics: [0x3d6678, 0x2b363d, 0x4ad6e6],
      spices: [0xd97524, 0xa83232, 0xe6c13a],
    };
    const itemGeo = this.track(new THREE.BoxGeometry(0.42, 0.22, 0.36));

    for (const st of d.stalls) {
      const g = new THREE.Group();
      g.position.set(st.x, st.y, st.z);
      g.rotation.y = st.yaw;

      if (kit.marketStall) {
        const ms = cloneStaticGlb(kit.marketStall, { castShadow: shadows, receiveShadow: true });
        const clothTex = this.track(makeClothTexture(st.canopyColor, true));
        ms.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            const m = o.material as THREE.MeshStandardMaterial;
            if (m?.name?.includes("Stall_Canopy")) {
              o.material = this.track(new THREE.MeshStandardMaterial({ map: clothTex, roughness: 0.88, side: THREE.DoubleSide }));
            }
          }
        });
        g.add(ms);
      }

      // Colorful heaped produce / salvage / spice trays on the stall table
      const pal = goodsColors[st.goods];
      for (let i = 0; i < 6; i++) {
        const im = new THREE.Mesh(itemGeo, this.track(new THREE.MeshStandardMaterial({ color: pal[i % pal.length]!, roughness: 0.72 })));
        im.position.set(-0.95 + (i % 3) * 0.92, 1.06 + (i >= 3 ? 0.14 : 0), i >= 3 ? -0.18 : 0.2);
        im.rotation.y = (i % 3) * 0.18 - 0.15;
        g.add(im);
      }

      if (st.hasLantern && kit.streetLantern) {
        const lt = cloneStaticGlb(kit.streetLantern, { castShadow: false, receiveShadow: false });
        lt.position.set(1.2, 2.02, 0.7);
        lt.scale.setScalar(1.05);
        g.add(lt);
      }
      this.group.add(g);
    }
  }

  private buildBrazierAndWreckProps(d: CityData, kit: Readonly<CityKitAssets>, shadows: boolean): void {
    const barrelGeo = this.track(new THREE.CylinderGeometry(0.32, 0.3, 0.9, 12));
    const barrelMat = this.track(new THREE.MeshStandardMaterial({ color: 0x45352d, roughness: 0.78, metalness: 0.65 }));

    for (const f of d.fires) {
      if (f.kind === "brazier" && kit.brazier) {
        const b = cloneStaticGlb(kit.brazier, { castShadow: shadows, receiveShadow: true });
        b.position.set(f.x, f.y - 0.66, f.z);
        b.scale.setScalar(f.radius * 1.45);
        this.group.add(b);
      } else if (f.kind === "cooking" && kit.brazier) {
        const b = cloneStaticGlb(kit.brazier, { castShadow: shadows, receiveShadow: true });
        b.position.set(f.x, f.y - 0.35, f.z);
        b.scale.set(f.radius * 1.5, f.radius * 0.9, f.radius * 1.5);
        this.group.add(b);
      } else if (f.kind === "barrel") {
        const m = new THREE.Mesh(barrelGeo, barrelMat);
        m.position.set(f.x, f.y - 0.45, f.z);
        m.castShadow = shadows;
        m.receiveShadow = true;
        this.group.add(m);
      } else if (f.kind === "wreck" && kit.wreck) {
        const w = cloneStaticGlb(kit.wreck, { castShadow: shadows, receiveShadow: true });
        w.position.set(f.x, f.y - 0.72, f.z);
        w.rotation.y = f.yaw;
        w.scale.setScalar(1.0);
        this.group.add(w);
      }
    }
  }

  private buildWiresAndLaundry(d: CityData): void {
    const wireMat = this.track(new THREE.LineBasicMaterial({ color: 0x1b1e22 }));
    const bulbGeo = this.track(new THREE.SphereGeometry(0.11, 7, 5));
    const bulbMat = this.track(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.75, 0.85) }));
    this.bulbMats.push(bulbMat);
    const bulbPositions: THREE.Vector3[] = [];
    const laundryColors = [0xd4c8b0, 0xb8513c, 0x3f6e78, 0xd4a448, 0x5c7356, 0x9fa8ad];

    for (let wi = 0; wi < d.wires.length; wi++) {
      const w = d.wires[wi]!;
      const pts: THREE.Vector3[] = [];
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const x = w.ax + (w.bx - w.ax) * t;
        const y = w.ay + (w.by - w.ay) * t - 4 * w.sag * t * (1 - t);
        const z = w.az + (w.bz - w.az) * t;
        pts.push(new THREE.Vector3(x, y, z));
        if (w.stringBulbs && i > 0 && i < steps && i % 2 === 0) bulbPositions.push(new THREE.Vector3(x, y - 0.12, z));
      }
      const lineGeo = this.track(new THREE.BufferGeometry().setFromPoints(pts));
      this.group.add(new THREE.Line(lineGeo, wireMat));

      if (w.laundry) {
        const clothGeo = this.track(new THREE.PlaneGeometry(0.68, 0.95, 4, 4));
        for (let k = 2; k <= steps - 2; k += 2) {
          const mat = this.track(
            new THREE.ShaderMaterial({
              uniforms: {
                uTime: shared.uTime,
                uWind: shared.uWind,
                uColor: { value: new THREE.Color(laundryColors[(wi + k) % laundryColors.length]!) },
              },
              vertexShader: /* glsl */ `
                uniform float uTime;
                uniform vec2 uWind;
                varying float vShade;
                void main() {
                  vec3 p = position;
                  float sway = (0.5 - uv.y);
                  float windMag = max(0.35, length(uWind));
                  p.z += sin(uTime * 3.1 + p.x * 2.5 + uv.y * 5.0) * 0.18 * sway * windMag;
                  p.x += cos(uTime * 2.3 + p.z * 2.2) * 0.08 * sway * windMag;
                  vShade = 0.65 + 0.35 * uv.y;
                  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
                }
              `,
              fragmentShader: /* glsl */ `
                uniform vec3 uColor;
                varying float vShade;
                void main() {
                  gl_FragColor = vec4(uColor * vShade, 1.0);
                }
              `,
              side: THREE.DoubleSide,
            }),
          );
          this.clothMats.push(mat);
          const p = pts[k]!;
          const cMesh = new THREE.Mesh(clothGeo, mat);
          cMesh.position.set(p.x, p.y - 0.5, p.z);
          cMesh.rotation.y = Math.atan2(w.bx - w.ax, w.bz - w.az) + Math.PI / 2;
          this.group.add(cMesh);
        }
      }
    }

    if (bulbPositions.length) {
      const im = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbPositions.length);
      const m = new THREE.Matrix4();
      bulbPositions.forEach((p, i) => {
        m.makeTranslation(p.x, p.y, p.z);
        im.setMatrixAt(i, m);
      });
      im.computeBoundingSphere();
      this.group.add(im);
    }
  }

  private buildFlags(d: CityData): void {
    const poleGeo = this.track(new THREE.CylinderGeometry(0.045, 0.06, 1, 6));
    const poleMat = this.track(new THREE.MeshStandardMaterial({ color: 0x3a4046, roughness: 0.5, metalness: 0.75 }));
    const clothGeo = this.track(new THREE.PlaneGeometry(1.7, 0.85, 6, 3));
    clothGeo.translate(0.85, 0, 0);

    for (const fl of d.flags) {
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(fl.x, fl.y + fl.height * 0.5, fl.z);
      pole.scale.set(1, fl.height, 1);
      this.group.add(pole);

      const mat = this.track(
        new THREE.ShaderMaterial({
          uniforms: {
            uTime: shared.uTime,
            uWind: shared.uWind,
            uColor: { value: new THREE.Color(fl.color) },
          },
          vertexShader: /* glsl */ `
            uniform float uTime;
            uniform vec2 uWind;
            varying float vShade;
            void main() {
              vec3 p = position;
              float pin = uv.x;
              float w = max(0.5, length(uWind));
              p.z += sin(uTime * 4.8 + p.x * 3.8 + uTime * 1.1) * 0.24 * pin * w;
              p.y += cos(uTime * 3.4 + p.x * 3.0) * 0.06 * pin * w;
              vShade = 0.75 + 0.25 * sin(uTime * 4.8 + p.x * 3.8);
              gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
            }
          `,
          fragmentShader: /* glsl */ `
            uniform vec3 uColor;
            varying float vShade;
            void main() {
              gl_FragColor = vec4(uColor * vShade, 1.0);
            }
          `,
          side: THREE.DoubleSide,
        }),
      );
      this.clothMats.push(mat);
      const banner = new THREE.Mesh(clothGeo, mat);
      banner.position.set(fl.x, fl.y + fl.height - 0.55, fl.z);
      banner.rotation.y = fl.yaw;
      this.group.add(banner);
    }
  }

  private buildNeonSigns(d: CityData): void {
    const vGeo = this.track(new THREE.PlaneGeometry(0.68, 2.5));
    const hGeo = this.track(new THREE.PlaneGeometry(2.8, 0.62));
    for (let i = 0; i < d.neonSigns.length; i++) {
      const s = d.neonSigns[i]!;
      const tex = this.track(makeSignTexture(s.label.slice(0, 12), s.color, "#101418", s.vertical));
      const mat = this.track(new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
      this.neonSigns.push({ mat, base: 1.0, phase: i * 1.9, flicker: i % 2 === 0 });
      const mesh = new THREE.Mesh(s.vertical ? vGeo : hGeo, mat);
      mesh.position.set(s.x, s.y + (s.vertical ? 0.5 : 0.9), s.z);
      mesh.rotation.y = s.yaw + (s.vertical ? Math.PI / 2 : 0);
      this.group.add(mesh);
    }
  }

  private buildSteamVents(d: CityData): void {
    const geo = this.track(new THREE.SphereGeometry(0.65, 8, 6));
    for (let i = 0; i < d.steamVents.length; i++) {
      const v = d.steamVents[i]!;
      for (let k = 0; k < 2; k++) {
        const mat = this.track(new THREE.MeshBasicMaterial({ color: 0xcbd4d8, transparent: true, opacity: 0.14, depthWrite: false }));
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(v.x, v.y, v.z);
        this.group.add(mesh);
        this.steam.push({ mesh, x: v.x, y: v.y, z: v.z, phase: i * 0.7 + k * 0.5, speed: 0.42 + (i % 3) * 0.08, strength: v.strength });
      }
    }
  }

  private buildGulls(d: CityData): void {
    const bodyGeo = this.track(new THREE.ConeGeometry(0.09, 0.45, 5));
    bodyGeo.rotateX(Math.PI / 2);
    const wingGeo = this.track(new THREE.BoxGeometry(0.58, 0.03, 0.18));
    wingGeo.translate(0.29, 0, 0);
    const mat = this.track(new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.7 }));

    for (let f = 0; f < d.gulls.length; f++) {
      const flock = d.gulls[f]!;
      for (let i = 0; i < flock.count; i++) {
        const g = new THREE.Group();
        const body = new THREE.Mesh(bodyGeo, mat);
        const left = new THREE.Mesh(wingGeo, mat);
        left.rotation.y = Math.PI;
        const right = new THREE.Mesh(wingGeo, mat);
        g.add(body, left, right);
        this.group.add(g);
        this.gulls.push({
          mesh: g,
          left,
          right,
          cx: flock.x,
          cy: flock.y + (i % 4) * 2.8,
          cz: flock.z,
          radius: flock.radius * (0.55 + (i % 5) * 0.16),
          angle: (i / flock.count) * Math.PI * 2 + f * 1.1,
          speed: 0.22 + (i % 4) * 0.045,
          phase: i * 1.3 + f * 2.1,
        });
      }
    }
    this.counts.gulls = this.gulls.length;
  }

  update(dt: number, night: number, cam: THREE.Vector3): void {
    if (!this.data) return;
    const t = shared.uTime.value;
    // Day/night contrast: glowing bulbs, shop interiors, and neon signs come alive at dusk & night!
    const bulbBoost = 0.75 + night * 2.35;
    for (const m of this.bulbMats) m.color.setRGB(2.2 * bulbBoost, 1.55 * bulbBoost, 0.7 * bulbBoost);
    const intBoost = 0.85 + night * 1.15;
    for (const m of this.interiorMats) m.color.setRGB(intBoost, intBoost * 0.96, intBoost * 0.9);
    for (const s of this.neonSigns) {
      const flk = s.flicker ? (Math.sin(t * 23.0 + s.phase) > 0.93 ? 0.35 : 0.92 + 0.08 * Math.sin(t * 7.0 + s.phase)) : 1.0;
      const g = (0.72 + night * 1.45) * s.base * flk;
      s.mat.color.setRGB(g, g, g);
    }

    // Distance gate steam & gulls updates slightly when very far from city
    const dist = Math.hypot(cam.x - this.data.marketCenter.x, cam.z - this.data.marketCenter.z);
    const visible = dist < 680;
    for (const st of this.steam) {
      st.mesh.visible = visible;
      if (!visible) continue;
      const p = (t * st.speed + st.phase) % 1;
      st.mesh.position.set(st.x + Math.sin(t * 1.2 + st.phase) * 0.45 * p, st.y + p * 5.2 * st.strength, st.z + p * 0.7);
      const sc = 0.35 + p * 2.2;
      st.mesh.scale.setScalar(sc);
      (st.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - p) * 0.16 * (0.65 + night * 0.35);
    }

    for (const g of this.gulls) {
      g.angle += g.speed * dt;
      const nx = g.cx + Math.cos(g.angle) * g.radius;
      const nz = g.cz + Math.sin(g.angle) * g.radius;
      const ny = g.cy + Math.sin(t * 0.7 + g.phase) * 1.8;
      g.mesh.position.set(nx, ny, nz);
      g.mesh.rotation.y = -g.angle;
      const flap = Math.sin(t * 6.5 + g.phase) * 0.55 + Math.sin(t * 1.2 + g.phase) * 0.12;
      g.left.rotation.z = -flap;
      g.right.rotation.z = flap;
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
  }
}
