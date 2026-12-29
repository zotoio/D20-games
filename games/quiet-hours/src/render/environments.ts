import * as THREE from "three";
import type { MechanicId } from "../content/index.ts";
import { type CharcoalSharedUniforms, createInkEdgeMaterial, createPaperSkyMaterial, createWaterMaterial } from "./shaders.ts";
import { disposeObjectTree, makeCoastalHouse3D, makeLantern3D, makeSketchPart } from "./sketch-kit.ts";

export type EnvironmentId =
  | "title_jetty"
  | "harbour_cafe"
  | "bus_kerb"
  | "printworks_hall"
  | "rainy_terrace"
  | "stairwell_hall"
  | "switchboard_office"
  | "wet_alley"
  | "ink_archive"
  | "mirror_quay"
  | "salt_flat"
  | "sea_cave"
  | "warehouse_jetty"
  | "sea_headland_lighthouse"
  | "kitchen_interior"
  | "rooftop_garden";

export const CHAPTER_ENVIRONMENT: Readonly<Record<MechanicId, EnvironmentId>> = {
  booked_floor: "harbour_cafe",
  split_shift: "harbour_cafe",
  drifting_stop: "bus_kerb",
  choir_of_machines: "printworks_hall",
  misheard_street: "rainy_terrace",
  wrong_lyric_weather: "rainy_terrace",
  peeled_number: "rainy_terrace",
  one_digit: "rainy_terrace",
  missing_stair: "stairwell_hall",
  switchboard_city: "switchboard_office",
  you_are_the_smell: "wet_alley",
  ink_ground: "ink_archive",
  symmetry_thief: "mirror_quay",
  salt_and_silence: "salt_flat",
  echo_cartographer: "sea_cave",
  tide_ledger: "warehouse_jetty",
  unreliable_lighthouse: "sea_headland_lighthouse",
  borrowed_hours: "kitchen_interior",
  local_gravity_garden: "rooftop_garden",
};

export interface EnvironmentRig {
  readonly id: EnvironmentId;
  readonly root: THREE.Group;
  readonly skyMat: THREE.ShaderMaterial;
  readonly waterMat: THREE.ShaderMaterial | null;
  update(time: number, warmth: number, vignette: number, reducedMotion: boolean): void;
  dispose(): void;
}

/** Helper to draw clean architectural ink grid/plank lines along a surface. */
function makeInkLines(
  shared: CharcoalSharedUniforms,
  segments: THREE.Vector3[],
  opacity = 0.35,
): THREE.LineSegments {
  const geo = new THREE.BufferGeometry().setFromPoints(segments);
  const ord = new Float32Array(segments.length);
  for (let i = 0; i < segments.length; i++) ord[i] = i / Math.max(1, segments.length - 1);
  geo.setAttribute("aOrder", new THREE.BufferAttribute(ord, 1));
  return new THREE.LineSegments(geo, createInkEdgeMaterial(shared, { opacity }));
}

function makeSky(shared: CharcoalSharedUniforms): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = createPaperSkyMaterial(shared);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(92, 24, 16), mat);
  mesh.userData.skipEdgePass = true;
  return { mesh, mat };
}

function makeSea(shared: CharcoalSharedUniforms, y = -0.7, size = 170): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = createWaterMaterial(shared);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 48, 48), mat);
  mesh.rotation.x = -Math.PI * 0.5;
  mesh.position.y = y;
  mesh.userData.skipEdgePass = true;
  return { mesh, mat };
}

function makePlankFloor(shared: CharcoalSharedUniforms, w: number, d: number, zCenter: number, color = "#a88d6e"): THREE.Group {
  const g = new THREE.Group();
  const floor = makeSketchPart(shared, new THREE.BoxGeometry(w, 0.2, d), {
    color,
    wash: 0.78,
    hatchScale: 34,
    edgeOpacity: 0.5,
  });
  floor.position.set(0, -0.1, zCenter);
  g.add(floor);
  const segs: THREE.Vector3[] = [];
  for (let x = -w * 0.45; x <= w * 0.45; x += 0.65) {
    segs.push(new THREE.Vector3(x, 0.015, zCenter - d * 0.48), new THREE.Vector3(x, 0.015, zCenter + d * 0.48));
  }
  g.add(makeInkLines(shared, segs, 0.34));
  return g;
}

function makePendantLamp(shared: CharcoalSharedUniforms, x: number, y: number, z: number, cordLen = 1.1): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const cord = makeSketchPart(shared, new THREE.CylinderGeometry(0.012, 0.012, cordLen, 5), {
    color: "#22252b",
    wash: 0.95,
    noEdge: true,
  });
  cord.position.y = cordLen * 0.5;
  const shade = makeSketchPart(shared, new THREE.ConeGeometry(0.32, 0.18, 12, 1, true), {
    color: "#3e4e44",
    wash: 0.9,
    doubleSide: true,
  });
  shade.position.y = 0.06;
  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 8, 8),
    new THREE.MeshBasicMaterial({ color: "#ffe7a8" }),
  );
  bulb.position.y = -0.02;
  bulb.userData.skipEdgePass = true;
  g.add(cord, shade, bulb);
  return g;
}

function makeStreetLamp(shared: CharcoalSharedUniforms, x: number, z: number, h = 3.6): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const base = makeSketchPart(shared, new THREE.CylinderGeometry(0.11, 0.2, 0.45, 8), { color: "#2c3038", wash: 0.92 });
  base.position.y = 0.22;
  const post = makeSketchPart(shared, new THREE.CylinderGeometry(0.045, 0.075, h, 8), { color: "#2c3038", wash: 0.92 });
  post.position.y = h * 0.5 + 0.2;
  const lamp = makeLantern3D(shared, "#ffd884", 1.15);
  lamp.position.y = h + 0.36;
  g.add(base, post, lamp);
  return g;
}

function makeFernPot(shared: CharcoalSharedUniforms, x: number, y: number, z: number, scale = 1): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  const pot = makeSketchPart(shared, new THREE.CylinderGeometry(0.24 * scale, 0.16 * scale, 0.38 * scale, 10), {
    color: "#a86b4c",
    wash: 0.88,
  });
  pot.position.y = 0.19 * scale;
  g.add(pot);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const frond = makeSketchPart(shared, new THREE.ConeGeometry(0.12 * scale, 0.52 * scale, 5), {
      color: i % 2 === 0 ? "#5a7c58" : "#6b8e64",
      wash: 0.86,
    });
    frond.position.set(Math.cos(a) * 0.14 * scale, 0.5 * scale, Math.sin(a) * 0.14 * scale);
    frond.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
    g.add(frond);
  }
  return g;
}

function makeArchedWindowWall(shared: CharcoalSharedUniforms, w: number, h: number, z: number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(0, 0, z);
  // Lower wainscot dado wall
  const dado = makeSketchPart(shared, new THREE.BoxGeometry(w, 1.35, 0.35), { color: "#5e4c3e", wash: 0.88 });
  dado.position.y = 0.68;
  g.add(dado);
  // Pillars flanking 3 tall mullioned windows overlooking misty harbour
  for (const px of [-w * 0.44, -w * 0.16, w * 0.16, w * 0.44]) {
    const pil = makeSketchPart(shared, new THREE.BoxGeometry(0.88, h, 0.42), { color: "#d8cebe", wash: 0.78 });
    pil.position.set(px, h * 0.5, 0);
    g.add(pil);
  }
  // Upper lintel beam
  const beam = makeSketchPart(shared, new THREE.BoxGeometry(w, 0.75, 0.45), { color: "#4e4036", wash: 0.88 });
  beam.position.y = h - 0.3;
  g.add(beam);
  // Mullion grid bars across each window opening
  for (const wx of [-w * 0.3, 0, w * 0.3]) {
    const barV = makeSketchPart(shared, new THREE.BoxGeometry(0.06, h - 1.8, 0.08), { color: "#2d3036", wash: 0.94 });
    barV.position.set(wx, 1.35 + (h - 1.8) * 0.5, 0);
    const barH = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.28, 0.06, 0.08), { color: "#2d3036", wash: 0.94 });
    barH.position.set(wx, 2.75, 0);
    const pane = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 0.26, h - 1.85),
      new THREE.MeshBasicMaterial({ color: "#dfe8ea", transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }),
    );
    pane.position.set(wx, 1.35 + (h - 1.8) * 0.5, 0);
    pane.userData.skipEdgePass = true;
    g.add(barV, barH, pane);
  }
  return g;
}

/** Builds a richly distinct 3D environment matching each chapter's true physical place in Saltmere. */
export function buildEnvironment(id: EnvironmentId, shared: CharcoalSharedUniforms): EnvironmentRig {
  const root = new THREE.Group();
  const { mesh: skyMesh, mat: skyMat } = makeSky(shared);
  root.add(skyMesh);
  let waterMat: THREE.ShaderMaterial | null = null;
  let updateFn: (time: number, reducedMotion: boolean) => void = () => {};

  if (id === "title_jetty") {
    const sea = makeSea(shared, -0.65);
    waterMat = sea.mat;
    root.add(sea.mesh);
    // Weathered timber jetty running straight toward the foggy dawn lighthouse
    root.add(makePlankFloor(shared, 4.4, 24, -6.5, "#8f7a62"));
    for (let z = 1; z >= -14; z -= 3.0) {
      for (const side of [-1, 1]) {
        const post = makeSketchPart(shared, new THREE.CylinderGeometry(0.11, 0.14, 1.85, 8), { color: "#4e4136", wash: 0.9 });
        post.position.set(side * 2.1, 0.35, z);
        root.add(post);
      }
      const rail = makeSketchPart(shared, new THREE.CylinderGeometry(0.032, 0.032, 3.0, 5), { color: "#3b322b", wash: 0.9 });
      rail.rotation.x = Math.PI * 0.5;
      rail.position.set(-2.1, 0.95, z - 1.5);
      const railR = rail.clone();
      railR.position.x = 2.1;
      root.add(rail, railR);
    }
    const lampPost = makeStreetLamp(shared, 2.05, -7.2, 3.2);
    root.add(lampPost);
    // Distant silhouetted coastal cottages anchored on low basalt stone islets
    for (const [hx, hz, s, rc] of [
      [-12, -16, 1.35, "#5a636d"],
      [-9, -21, 1.1, "#6b544c"],
      [13, -18, 1.25, "#4e625c"],
    ] as const) {
      const islet = makeSketchPart(shared, new THREE.CylinderGeometry(2.1 * s, 2.75 * s, 1.15, 7), {
        color: "#43474e",
        wash: 0.9,
      });
      islet.position.set(hx, -0.78, hz);
      const h = makeCoastalHouse3D(shared, 2.2 * s, 3.0 * s, 1.9 * s, rc, "#e7dfd1");
      h.position.set(hx, -0.25, hz);
      h.rotation.y = hx < 0 ? 0.45 : -0.45;
      root.add(islet, h);
    }
    // Distant sea headland lighthouse on low rock plinth
    const lhRock = makeSketchPart(shared, new THREE.CylinderGeometry(2.4, 3.6, 1.4, 7), {
      color: "#3f434a",
      wash: 0.9,
    });
    lhRock.position.set(5.5, -0.75, -28);
    root.add(lhRock);
    const lh = makeSketchPart(shared, new THREE.CylinderGeometry(0.55, 1.15, 7.6, 12), { color: "#3d444e", wash: 0.65 });
    lh.position.set(5.5, 3.1, -28);
    const lhLamp = makeLantern3D(shared, "#ffd884", 1.7);
    lhLamp.position.set(5.5, 7.2, -28);
    root.add(lh, lhLamp);
  } else if (id === "harbour_cafe") {
    const sea = makeSea(shared, -1.3);
    waterMat = sea.mat;
    root.add(sea.mesh);
    // Warm enclosed coastal café interior!
    root.add(makePlankFloor(shared, 14, 15, -4.5, "#9c7e62"));
    root.add(makeArchedWindowWall(shared, 13.5, 5.2, -10.4));
    // Side walls with warm dado wainscoting
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.4, 5.2, 15), { color: "#dcd2c0", wash: 0.78 });
      wall.position.set(side * 6.4, 2.6, -4.5);
      const dado = makeSketchPart(shared, new THREE.BoxGeometry(0.48, 1.35, 15), { color: "#5c4a3c", wash: 0.88 });
      dado.position.set(side * 6.35, 0.68, -4.5);
      root.add(wall, dado);
    }
    // Timber rafter ceiling beams
    for (const rz of [-1.5, -4.2, -6.9, -9.2]) {
      const beam = makeSketchPart(shared, new THREE.BoxGeometry(13.2, 0.28, 0.34), { color: "#4e3e30", wash: 0.9 });
      beam.position.set(0, 4.95, rz);
      root.add(beam);
    }
    // Wooden café service counter along left wall
    const counter = makeSketchPart(shared, new THREE.BoxGeometry(1.1, 1.08, 4.4), { color: "#5e4634", wash: 0.9 });
    counter.position.set(-5.6, 0.54, -5.8);
    root.add(counter);
    // Hanging brass pendant lamps
    for (const [px, pz] of [
      [-2.2, -4.6],
      [2.2, -4.6],
      [0, -7.2],
    ] as const) {
      root.add(makePendantLamp(shared, px, 3.85, pz, 1.1));
    }
    // Potted ferns framing the back windows
    root.add(makeFernPot(shared, -4.6, 0, -9.4, 1.25));
    root.add(makeFernPot(shared, 4.6, 0, -9.4, 1.25));
  } else if (id === "bus_kerb") {
    // Foggy coastal cliffside road & tarmac lay-by!
    const ground = makeSketchPart(shared, new THREE.BoxGeometry(36, 0.3, 30), { color: "#c2bead", wash: 0.65 });
    ground.position.set(0, -0.15, -8);
    root.add(ground);
    // Curved dark tarmac road strip
    const road = makeSketchPart(shared, new THREE.BoxGeometry(34, 0.08, 4.8), { color: "#4c5158", wash: 0.88 });
    road.position.set(0, 0.04, -3.2);
    root.add(road);
    // Dashed centre line markings
    for (let x = -14; x <= 14; x += 2.6) {
      const dash = makeSketchPart(shared, new THREE.BoxGeometry(1.1, 0.02, 0.14), { color: "#ede6d6", wash: 0.9, noEdge: true });
      dash.position.set(x, 0.09, -3.2);
      root.add(dash);
    }
    // Mossy stone retaining wall & timber fence behind bus shelter
    const wall = makeSketchPart(shared, new THREE.BoxGeometry(28, 0.95, 0.65), { color: "#72726c", wash: 0.84 });
    wall.position.set(0, 0.48, -9.2);
    root.add(wall);
    for (let x = -10; x <= 10; x += 2.5) {
      const post = makeSketchPart(shared, new THREE.BoxGeometry(0.14, 1.15, 0.14), { color: "#5c4a3c", wash: 0.9 });
      post.position.set(x, 1.1, -9.2);
      root.add(post);
    }
    const rail = makeSketchPart(shared, new THREE.BoxGeometry(22, 0.1, 0.08), { color: "#5c4a3c", wash: 0.9 });
    rail.position.set(0, 1.5, -9.2);
    root.add(rail);
    root.add(makeStreetLamp(shared, -4.4, -5.6, 3.8));
    root.add(makeStreetLamp(shared, 4.8, -5.6, 3.8));
  } else if (id === "printworks_hall") {
    // Vaulted industrial letterpress factory interior!
    root.add(makePlankFloor(shared, 15, 16, -5, "#5c544e"));
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.5, 6.2, 16), { color: "#9e8e80", wash: 0.82 });
      wall.position.set(side * 6.8, 3.1, -5);
      root.add(wall);
    }
    const backWall = makeSketchPart(shared, new THREE.BoxGeometry(14.2, 6.2, 0.5), { color: "#8a7b6e", wash: 0.85 });
    backWall.position.set(0, 3.1, -11.4);
    root.add(backWall);
    // Overhead steel roof trusses
    for (const tz of [-2.2, -5.2, -8.2]) {
      const chord = makeSketchPart(shared, new THREE.BoxGeometry(13.6, 0.24, 0.24), { color: "#32363e", wash: 0.94 });
      chord.position.set(0, 5.2, tz);
      root.add(chord);
    }
    // Factory enamel pendant shades
    for (const px of [-3, 0, 3]) {
      root.add(makePendantLamp(shared, px, 4.1, -5.8, 1.1));
    }
    // Paper ream stacks along back wall
    for (const sx of [-4.8, 4.8]) {
      const stack = makeSketchPart(shared, new THREE.BoxGeometry(1.4, 1.85, 1.1), { color: "#f0e8d8", wash: 0.82 });
      stack.position.set(sx, 0.92, -9.2);
      root.add(stack);
    }
  } else if (id === "rainy_terrace") {
    // Sloping cobblestone coastal terraced lane — sea glimpsed past flanking gables!
    const sea = makeSea(shared, -1.2);
    waterMat = sea.mat;
    root.add(sea.mesh);
    const cobbles = makeSketchPart(shared, new THREE.BoxGeometry(18, 0.24, 24), { color: "#8f8b84", wash: 0.78, hatchScale: 24 });
    cobbles.position.set(0, -0.12, -8);
    root.add(cobbles);
    // Cobblestone lane ink joint grid
    const segs: THREE.Vector3[] = [];
    for (let z = 2; z >= -18; z -= 1.0) {
      segs.push(new THREE.Vector3(-8, 0.02, z), new THREE.Vector3(8, 0.02, z));
    }
    for (let x = -7; x <= 7; x += 1.4) {
      segs.push(new THREE.Vector3(x, 0.02, 2), new THREE.Vector3(x, 0.02, -18));
    }
    root.add(makeInkLines(shared, segs, 0.36));
    // Stone raised kerbs framing lane sides
    for (const side of [-1, 1]) {
      const kerb = makeSketchPart(shared, new THREE.BoxGeometry(1.2, 0.18, 22), { color: "#bab3a6", wash: 0.8 });
      kerb.position.set(side * 6.0, 0.09, -8);
      root.add(kerb);
      // Flanking side terrace cottages framing the street canyon
      const fh = makeCoastalHouse3D(shared, 2.4, 3.8, 2.2, "#465058", "#e5dccd");
      fh.position.set(side * 6.8, 0.1, -4.5);
      fh.rotation.y = side * -Math.PI * 0.5;
      root.add(fh);
    }
    root.add(makeStreetLamp(shared, -4.7, -3.5, 3.8));
    root.add(makeStreetLamp(shared, 4.7, -3.5, 3.8));
  } else if (id === "stairwell_hall") {
    // Narrow enclosed cottage timber stairwell!
    root.add(makePlankFloor(shared, 8.5, 14, -5.5, "#8a6e52"));
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.35, 6.4, 14), { color: "#ded4c4", wash: 0.8 });
      wall.position.set(side * 3.8, 3.2, -5.5);
      const dado = makeSketchPart(shared, new THREE.BoxGeometry(0.42, 1.25, 14), { color: "#5c4a3c", wash: 0.88 });
      dado.position.set(side * 3.76, 0.62, -5.5);
      root.add(wall, dado);
    }
    const back = makeSketchPart(shared, new THREE.BoxGeometry(8.2, 6.4, 0.35), { color: "#d4c8b6", wash: 0.82 });
    back.position.set(0, 3.2, -10.8);
    root.add(back);
    root.add(makePendantLamp(shared, 0, 4.6, -6.4, 1.4));
  } else if (id === "switchboard_office") {
    // Panelled oak harbour telephone exchange office!
    root.add(makePlankFloor(shared, 11.5, 12, -4.5, "#7c6048"));
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.35, 4.8, 12), { color: "#c9b69a", wash: 0.84 });
      wall.position.set(side * 5.2, 2.4, -4.5);
      const dado = makeSketchPart(shared, new THREE.BoxGeometry(0.42, 1.45, 12), { color: "#4e3c2e", wash: 0.9 });
      dado.position.set(side * 5.16, 0.72, -4.5);
      root.add(wall, dado);
    }
    const back = makeSketchPart(shared, new THREE.BoxGeometry(10.8, 4.8, 0.35), { color: "#bda98e", wash: 0.84 });
    back.position.set(0, 2.4, -8.2);
    root.add(back);
    const ceiling = makeSketchPart(shared, new THREE.BoxGeometry(11.5, 0.25, 12), { color: "#e6dfd0", wash: 0.72 });
    ceiling.position.set(0, 4.85, -4.5);
    root.add(ceiling);
    root.add(makePendantLamp(shared, -1.8, 3.85, -5.0, 0.95));
    root.add(makePendantLamp(shared, 1.8, 3.85, -5.0, 0.95));
  } else if (id === "wet_alley") {
    // Narrow damp cobbled coastal lane leading to glowing kitchen window!
    const lane = makeSketchPart(shared, new THREE.BoxGeometry(9.5, 0.2, 18), { color: "#686e74", wash: 0.86 });
    lane.position.set(0, -0.1, -6);
    root.add(lane);
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.8, 5.4, 16), { color: "#7b7874", wash: 0.82 });
      wall.position.set(side * 4.8, 2.7, -5.5);
      root.add(wall);
    }
    root.add(makeStreetLamp(shared, -3.6, -4.5, 3.6));
  } else if (id === "ink_archive") {
    // Infinite cotton-paper drafting void with receding charcoal grid & framing archive bookshelves!
    const paper = makeSketchPart(shared, new THREE.BoxGeometry(40, 0.05, 40), { color: "#f3ede0", wash: 0.15, noEdge: true });
    paper.position.set(0, -0.05, -8);
    root.add(paper);
    const gridSegs: THREE.Vector3[] = [];
    for (let x = -14; x <= 14; x += 1.5) {
      gridSegs.push(new THREE.Vector3(x, 0.01, 4), new THREE.Vector3(x, 0.01, -22));
    }
    for (let z = 4; z >= -22; z -= 1.5) {
      gridSegs.push(new THREE.Vector3(-14, 0.01, z), new THREE.Vector3(14, 0.01, z));
    }
    root.add(makeInkLines(shared, gridSegs, 0.26));
    // Tall timber archive bookcases framing left & right edges
    for (const side of [-1, 1]) {
      const shelf = makeSketchPart(shared, new THREE.BoxGeometry(1.1, 4.4, 4.6), { color: "#5e4a38", wash: 0.85 });
      shelf.position.set(side * 6.4, 2.2, -7.2);
      root.add(shelf);
    }
  } else if (id === "mirror_quay") {
    // Flooded calm mirror quay right beneath Mara's feet!
    const sea = makeSea(shared, -0.25);
    waterMat = sea.mat;
    root.add(sea.mesh);
    // Low wet stone dock edge behind Mara
    const pier = makeSketchPart(shared, new THREE.BoxGeometry(11, 0.45, 4.2), { color: "#767470", wash: 0.82 });
    pier.position.set(0, -0.18, 1.6);
    root.add(pier);
    for (const px of [-4.4, 4.4]) {
      const piling = makeSketchPart(shared, new THREE.CylinderGeometry(0.24, 0.26, 2.4, 8), { color: "#4e4036", wash: 0.9 });
      piling.position.set(px, 0.5, -5.8);
      root.add(piling);
    }
  } else if (id === "salt_flat") {
    // Vast cracked pale salt pan stretching to the horizon!
    const pan = makeSketchPart(shared, new THREE.BoxGeometry(80, 0.16, 80), { color: "#efe9dc", wash: 0.35, hatchScale: 42 });
    pan.position.set(0, -0.08, -14);
    root.add(pan);
    // Driftwood marker stakes
    for (const [sx, sz, h] of [
      [-5.2, -4.5, 1.4],
      [-6.5, -9.2, 1.9],
      [5.6, -8.5, 1.2],
    ] as const) {
      const stake = makeSketchPart(shared, new THREE.CylinderGeometry(0.06, 0.09, h, 6), { color: "#8c7a68", wash: 0.85 });
      stake.position.set(sx, h * 0.5, sz);
      stake.rotation.z = 0.08;
      root.add(stake);
    }
  } else if (id === "sea_cave") {
    // Dramatic vaulted basalt sea cave with hanging stalactites & subterranean tidal pool!
    const sea = makeSea(shared, -0.38);
    waterMat = sea.mat;
    root.add(sea.mesh);
    // Dark arched cavern ribs forming vault ceiling
    for (let i = 0; i < 4; i++) {
      const z = -1.5 - i * 3.0;
      const arch = makeSketchPart(shared, new THREE.TorusGeometry(5.8 - i * 0.25, 0.95, 7, 16, Math.PI), {
        color: "#3e4248",
        wash: 0.9,
      });
      arch.position.set(0, 0.2, z);
      root.add(arch);
    }
    // Faceted basalt stalactites
    for (const [sx, sy, sz, h] of [
      [-2.8, 4.9, -4.5, 1.5],
      [2.2, 5.1, -6.2, 1.8],
      [-0.6, 5.4, -7.8, 1.4],
      [3.4, 4.4, -3.6, 1.2],
    ] as const) {
      const st = makeSketchPart(shared, new THREE.ConeGeometry(0.38, h, 6), { color: "#34383e", wash: 0.92 });
      st.rotation.x = Math.PI;
      st.position.set(sx, sy - h * 0.4, sz);
      root.add(st);
    }
  } else if (id === "warehouse_jetty") {
    // Timber harbour warehouse wharf over rising sea with barrels & overhead gantry!
    const sea = makeSea(shared, -0.45);
    waterMat = sea.mat;
    root.add(sea.mesh);
    root.add(makePlankFloor(shared, 11.5, 11.5, -3.5, "#80664e"));
    // Wooden barrels
    for (const [bx, bz] of [
      [-4.1, -4.2],
      [-4.5, -5.1],
      [4.2, -4.6],
    ] as const) {
      const barrel = makeSketchPart(shared, new THREE.CylinderGeometry(0.36, 0.34, 0.88, 12), { color: "#6a4c36", wash: 0.9 });
      barrel.position.set(bx, 0.44, bz);
      root.add(barrel);
    }
    // Overhead hoist beam
    const postL = makeSketchPart(shared, new THREE.BoxGeometry(0.34, 5.2, 0.34), { color: "#4e3e30", wash: 0.9 });
    postL.position.set(-4.2, 2.6, -6.2);
    const postR = postL.clone();
    postR.position.x = 4.2;
    const cross = makeSketchPart(shared, new THREE.BoxGeometry(8.9, 0.34, 0.38), { color: "#4e3e30", wash: 0.9 });
    cross.position.set(0, 5.1, -6.2);
    root.add(postL, postR, cross);
  } else if (id === "sea_headland_lighthouse") {
    // TRUE OPEN-SEA COASTAL HEADLAND: ZERO plaza, ZERO arches, ZERO bunting, ZERO land under boats!
    const sea = makeSea(shared, -0.25, 220);
    waterMat = sea.mat;
    root.add(sea.mesh);

    // Foreground weathered timber lookout pier / breakwall rail directly in front of Mara
    root.add(makePlankFloor(shared, 9.2, 4.6, 2.2, "#78624c"));
    const railBeam = makeSketchPart(shared, new THREE.BoxGeometry(9.0, 0.14, 0.18), { color: "#4e3e30", wash: 0.9 });
    railBeam.position.set(0, 0.96, 0.05);
    root.add(railBeam);
    for (const rx of [-3.6, -1.8, 0, 1.8, 3.6]) {
      const post = makeSketchPart(shared, new THREE.BoxGeometry(0.18, 1.05, 0.18), { color: "#423428", wash: 0.92 });
      post.position.set(rx, 0.48, 0.05);
      root.add(post);
    }

    // Craggy basalt rock headland island rising straight out of the ocean waves!
    const island = new THREE.Group();
    island.position.set(0, -0.2, -13.5);
    for (const [rx, ry, rz, rad, sy, col] of [
      [0, 0.5, 0, 3.8, 0.42, "#3f4248"],
      [-2.4, 0.35, 1.1, 2.1, 0.38, "#4b4e54"],
      [2.6, 0.25, 0.8, 1.85, 0.36, "#45484e"],
      [-0.9, 0.85, -0.8, 2.4, 0.48, "#383b40"],
      [1.2, 0.65, -1.1, 2.0, 0.44, "#3e4146"],
    ] as const) {
      const rock = makeSketchPart(shared, new THREE.DodecahedronGeometry(rad, 1), {
        color: col,
        wash: 0.92,
      });
      rock.scale.set(1.15, sy, 0.95);
      rock.position.set(rx, ry, rz);
      island.add(rock);
    }
    // Chalky surf foam rings lapping around the headland base
    const foam = new THREE.Mesh(
      new THREE.RingGeometry(3.8, 4.9, 32),
      new THREE.MeshBasicMaterial({ color: "#f2ece0", transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }),
    );
    foam.rotation.x = -Math.PI * 0.5;
    foam.position.y = 0.04;
    foam.userData.skipEdgePass = true;
    island.add(foam);

    // Tiny keeper's cottage clinging beside the lighthouse on the headland rock
    const keeper = makeCoastalHouse3D(shared, 1.65, 1.45, 1.3, "#3e4852", "#e8dfd0");
    keeper.position.set(-2.3, 0.88, 0.4);
    keeper.rotation.y = 0.28;
    island.add(keeper);

    // Distant sculpted coastal basalt sea stacks & rocky islets anchored in surf (zero flat buckets!)
    for (const [sx, sz, baseR, h, rotY] of [
      [-11.8, -22, 2.35, 3.6, 0.4],
      [13.4, -24, 2.65, 4.1, -0.5],
      [-20.5, -33, 3.0, 4.6, 0.2],
    ] as const) {
      const crag = new THREE.Group();
      crag.position.set(sx, -0.18, sz);
      crag.rotation.y = rotY;
      // Broad dark basalt base shelf submerged cleanly into the ocean
      const baseRock = makeSketchPart(shared, new THREE.DodecahedronGeometry(baseR, 1), {
        color: "#434850",
        wash: 0.84,
        alwaysDrawn: true,
      });
      baseRock.scale.set(1.28, 0.36, 0.82);
      baseRock.position.y = 0.22;
      // Mid stepped rock shoulder
      const midRock = makeSketchPart(shared, new THREE.DodecahedronGeometry(baseR * 0.68, 1), {
        color: "#4e535c",
        wash: 0.8,
        alwaysDrawn: true,
      });
      midRock.scale.set(0.95, h * 0.26, 0.72);
      midRock.position.set(-baseR * 0.12, h * 0.28, 0.1);
      // Tapered ridge peak silhouette
      const peak = makeSketchPart(shared, new THREE.DodecahedronGeometry(baseR * 0.42, 0), {
        color: "#3b4048",
        wash: 0.82,
        alwaysDrawn: true,
      });
      peak.scale.set(0.75, h * 0.34, 0.65);
      peak.position.set(baseR * 0.14, h * 0.56, -0.15);
      // Secondary flanking tooth rock
      const tooth = makeSketchPart(shared, new THREE.DodecahedronGeometry(baseR * 0.45, 1), {
        color: "#494e56",
        wash: 0.8,
        alwaysDrawn: true,
      });
      tooth.scale.set(0.85, h * 0.18, 0.72);
      tooth.position.set(baseR * 0.62, h * 0.16, 0.28);
      // Lapping white surf collar around the stack base
      const stackFoam = new THREE.Mesh(
        new THREE.RingGeometry(baseR * 0.92, baseR * 1.28, 22),
        new THREE.MeshBasicMaterial({ color: "#f2ece0", transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
      );
      stackFoam.rotation.x = -Math.PI * 0.5;
      stackFoam.position.y = 0.08;
      stackFoam.userData.skipEdgePass = true;
      crag.add(baseRock, midRock, peak, tooth, stackFoam);
      root.add(crag);
    }

    root.add(island);
    updateFn = (t, rm) => {
      const s = 1 + Math.sin(t * 1.4) * (rm ? 0.01 : 0.055);
      foam.scale.set(s, s, 1);
    };
  } else if (id === "kitchen_interior") {
    // Intimate evening cottage kitchen with plank walls, hearth, dusk window & copper pots!
    root.add(makePlankFloor(shared, 10, 10, -4.5, "#8f6e50"));
    for (const side of [-1, 1]) {
      const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.32, 4.4, 10), { color: "#e8dfd0", wash: 0.82 });
      wall.position.set(side * 4.6, 2.2, -4.5);
      const dado = makeSketchPart(shared, new THREE.BoxGeometry(0.38, 1.15, 10), { color: "#5e6a60", wash: 0.86 });
      dado.position.set(side * 4.56, 0.58, -4.5);
      root.add(wall, dado);
    }
    const back = makeSketchPart(shared, new THREE.BoxGeometry(9.6, 4.4, 0.32), { color: "#e4daca", wash: 0.82 });
    back.position.set(0, 2.2, -8.8);
    root.add(back);
    // Warm dusk window off to the right so Nora & the wall clock sit cleanly on warm plaster!
    const win = makeSketchPart(shared, new THREE.BoxGeometry(2.1, 1.85, 0.12), {
      color: "#6e8298",
      emissive: "#d9a24e",
      emissiveStrength: 0.18,
      wash: 0.88,
    });
    win.position.set(2.65, 2.4, -8.6);
    const mullionV = makeSketchPart(shared, new THREE.BoxGeometry(0.08, 1.9, 0.18), { color: "#3d352e", wash: 0.92 });
    mullionV.position.set(2.65, 2.4, -8.56);
    const mullionH = makeSketchPart(shared, new THREE.BoxGeometry(2.16, 0.08, 0.18), { color: "#3d352e", wash: 0.92 });
    mullionH.position.set(2.65, 2.4, -8.56);
    root.add(win, mullionV, mullionH);
    // Hanging copper rack over left wall
    for (let i = 0; i < 3; i++) {
      const pan = makeSketchPart(shared, new THREE.CylinderGeometry(0.24, 0.24, 0.08, 14), { color: "#c47d4e", wash: 0.9 });
      pan.rotation.x = Math.PI * 0.5;
      pan.position.set(-2.6 + i * 0.62, 2.65, -8.5);
      root.add(pan);
    }
    root.add(makePendantLamp(shared, 0, 3.65, -4.8, 0.85));
  } else if (id === "rooftop_garden") {
    // Quiet coastal rooftop terrace at dawn with parapet, pergola beams, herb planters & distant rooftops!
    const sea = makeSea(shared, -2.5);
    waterMat = sea.mat;
    root.add(sea.mesh);
    // Terracotta tile rooftop deck
    const deck = makeSketchPart(shared, new THREE.BoxGeometry(12.5, 0.4, 12.5), { color: "#ccb69e", wash: 0.72, hatchScale: 30 });
    deck.position.set(0, -0.2, -4.5);
    root.add(deck);
    // Low stone parapet wall
    const parapet = makeSketchPart(shared, new THREE.BoxGeometry(12.8, 0.95, 0.48), { color: "#d8cec0", wash: 0.8 });
    parapet.position.set(0, 0.48, -9.8);
    root.add(parapet);
    // Overhead timber pergola framing sunrise sky
    for (const px of [-4.6, 4.6]) {
      const post = makeSketchPart(shared, new THREE.BoxGeometry(0.28, 4.2, 0.28), { color: "#5e4a38", wash: 0.9 });
      post.position.set(px, 2.1, -6.4);
      root.add(post);
    }
    for (let z = -3.8; z >= -8.8; z -= 1.25) {
      const beam = makeSketchPart(shared, new THREE.BoxGeometry(10.2, 0.16, 0.18), { color: "#6a523e", wash: 0.88 });
      beam.position.set(0, 4.25, z);
      root.add(beam);
    }
    // Terracotta herb planters along parapet
    root.add(makeFernPot(shared, -3.4, 0, -8.8, 1.15));
    root.add(makeFernPot(shared, 3.4, 0, -8.8, 1.15));
    // Distant silhouetted coastal roofs below
    for (const [rx, rz, rc] of [
      [-9.5, -16, "#5a636d"],
      [9.5, -16, "#6b544c"],
    ] as const) {
      const h = makeCoastalHouse3D(shared, 3.0, 2.8, 2.4, rc, "#ded4c4");
      h.position.set(rx, -2.5, rz);
      root.add(h);
    }
  }

  return {
    id,
    root,
    skyMat,
    waterMat,
    update(time, warmth, vignette, reducedMotion) {
      skyMat.uniforms.uWarmth!.value = warmth;
      skyMat.uniforms.uVignette!.value = vignette;
      updateFn(time, reducedMotion);
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}
