import * as THREE from "three";
import {
  type CharcoalMeshOptions,
  type CharcoalSharedUniforms,
  createCharcoalMeshMaterial,
  createInkEdgeMaterial,
} from "./shaders.ts";

export interface SketchObjectMeta {
  kind: "target" | "action" | "choice" | "portal";
  index?: number;
  actionId?: string;
  choiceId?: string;
  simClick?: readonly [number, number];
  label?: string;
}

/** Adds vertex attribute `aOrder` [0..1] along line segments so edges sketch stroke-by-stroke. */
function buildOrderedEdges(geo: THREE.BufferGeometry, threshold = 24): THREE.BufferGeometry {
  const edges = new THREE.EdgesGeometry(geo, threshold);
  const pos = edges.getAttribute("position");
  const count = pos.count;
  const order = new Float32Array(count);
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const span = Math.max(0.001, maxY - minY);
  for (let i = 0; i < count; i += 2) {
    const yAvg = (pos.getY(i) + pos.getY(i + 1)) * 0.5;
    const base = Math.min(0.95, Math.max(0, (yAvg - minY) / span) * 0.8 + (i / Math.max(1, count)) * 0.2);
    order[i] = base;
    order[i + 1] = Math.min(1, base + 0.04);
  }
  edges.setAttribute("aOrder", new THREE.BufferAttribute(order, 1));
  return edges;
}

/** Creates a charcoal-shaded 3D mesh paired with stroke-by-stroke self-drawing ink edges. */
export function makeSketchPart(
  shared: CharcoalSharedUniforms,
  geo: THREE.BufferGeometry,
  opts: CharcoalMeshOptions & { edgeColor?: string; edgeOpacity?: number; edgeThreshold?: number; noEdge?: boolean },
): THREE.Group {
  const group = new THREE.Group();
  const mat = createCharcoalMeshMaterial(shared, opts);
  const mesh = new THREE.Mesh(geo, mat);
  group.add(mesh);
  if (!opts.noEdge) {
    const eGeo = buildOrderedEdges(geo, opts.edgeThreshold ?? 24);
    const eMat = createInkEdgeMaterial(shared, {
      color: opts.edgeColor ?? "#252930",
      opacity: opts.edgeOpacity ?? 0.82,
    });
    const lines = new THREE.LineSegments(eGeo, eMat);
    lines.renderOrder = 2;
    group.add(lines);
  }
  return group;
}

export function tagInteractable(obj: THREE.Object3D, meta: SketchObjectMeta): void {
  obj.userData.sketchInteract = meta;
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.userData.sketchInteract = meta;
    }
  });
}

export function setDrawProgressRecursive(root: THREE.Object3D, progress: number): void {
  const p = Math.max(0, Math.min(1, progress));
  root.traverse((obj) => {
    const mat = (obj as THREE.Mesh | THREE.LineSegments).material;
    if (mat instanceof THREE.ShaderMaterial) {
      if (mat.uniforms.uDrawProgress) {
        mat.uniforms.uDrawProgress.value = p;
      }
    }
  });
}

export function setHoverRecursive(root: THREE.Object3D, hover: number): void {
  root.traverse((obj) => {
    const mat = (obj as THREE.Mesh | THREE.LineSegments).material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uHover) {
      mat.uniforms.uHover.value = hover;
    }
  });
}

export function setBloomRecursive(root: THREE.Object3D, bloom: number): void {
  root.traverse((obj) => {
    const mat = (obj as THREE.Mesh | THREE.LineSegments).material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uBloom) {
      mat.uniforms.uBloom.value = bloom;
    }
  });
}

export function setPartColorRecursive(root: THREE.Object3D, hex: string): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh && obj.material instanceof THREE.ShaderMaterial && obj.material.uniforms.uBaseColor) {
      obj.material.uniforms.uBaseColor.value.set(hex);
    }
  });
}

/** Creates a diegetic painted cotton-paper plaque texture (zero CSS UI boxes!). */
export function makePaperSignMesh(
  text: string,
  opts?: { width?: number; height?: number; bg?: string; ink?: string; subtext?: string; accent?: string },
): THREE.Mesh {
  const cw = 384;
  const ch = opts?.subtext ? 164 : 128;
  const canvas = document.createElement("canvas");
  canvas.width = cw;
  canvas.height = ch;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    drawPaperSignCanvas(ctx, cw, ch, text, opts);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(opts?.width ?? 1.6, opts?.height ?? 0.62), mat);
  mesh.userData.signCanvas = canvas;
  mesh.userData.signTex = tex;
  mesh.userData.signText = `${text}|${opts?.subtext ?? ""}|${opts?.bg ?? ""}|${opts?.accent ?? ""}`;
  return mesh;
}

export function updatePaperSignMesh(
  mesh: THREE.Mesh,
  text: string,
  opts?: { bg?: string; ink?: string; subtext?: string; accent?: string },
): void {
  const key = `${text}|${opts?.subtext ?? ""}|${opts?.bg ?? ""}|${opts?.accent ?? ""}`;
  if (mesh.userData.signText === key) return;
  mesh.userData.signText = key;
  const canvas = mesh.userData.signCanvas as HTMLCanvasElement | undefined;
  const tex = mesh.userData.signTex as THREE.CanvasTexture | undefined;
  if (!canvas || !tex) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawPaperSignCanvas(ctx, canvas.width, canvas.height, text, opts);
  tex.needsUpdate = true;
}

function drawPaperSignCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  opts?: { bg?: string; ink?: string; subtext?: string; accent?: string },
): void {
  const ink = opts?.ink ?? "#22262d";
  const accent = opts?.accent ?? "rgba(42, 46, 54, 0.65)";

  // Soft feathered cotton-paper wash halo (zero rigid rectangular card border!)
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.12, w * 0.5, h * 0.5, w * 0.48);
  grad.addColorStop(0, opts?.bg ?? "rgba(248, 242, 230, 0.88)");
  grad.addColorStop(0.75, opts?.bg ? opts.bg.replace(/0\.\d+\)$/, "0.62)") : "rgba(248, 242, 230, 0.58)");
  grad.addColorStop(1, "rgba(248, 242, 230, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Hand-drawn charcoal underline brush stroke
  ctx.strokeStyle = accent;
  ctx.lineWidth = opts?.accent ? 4.5 : 2.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.18, h - 18);
  ctx.quadraticCurveTo(w * 0.5, h - 12, w * 0.82, h - 19);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let fontPx = opts?.subtext ? 34 : 40;
  ctx.font = `700 ${fontPx}px "Barlow Condensed", sans-serif`;
  while (fontPx > 20 && ctx.measureText(text).width > w - 42) {
    fontPx -= 2;
    ctx.font = `700 ${fontPx}px "Barlow Condensed", sans-serif`;
  }
  ctx.fillText(text, w * 0.5, opts?.subtext ? h * 0.39 : h * 0.5, w - 36);
  if (opts?.subtext) {
    ctx.fillStyle = accent;
    ctx.font = `600 22px "IBM Plex Mono", monospace`;
    ctx.fillText(opts.subtext, w * 0.5, h * 0.69, w - 36);
  }
}

/** Disposes every geometry, material, and texture beneath a 3D group cleanly. */
export function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const asAny = obj as THREE.Mesh | THREE.LineSegments | THREE.Points;
    if (asAny.geometry && typeof asAny.geometry.dispose === "function") {
      asAny.geometry.dispose();
    }
    const disposeMat = (m: THREE.Material) => {
      if (m instanceof THREE.MeshBasicMaterial && m.map) {
        m.map.dispose();
      }
      if (m instanceof THREE.SpriteMaterial && m.map) {
        m.map.dispose();
      }
      m.dispose();
    };
    if (Array.isArray(asAny.material)) {
      for (const m of asAny.material) disposeMat(m);
    } else if (asAny.material && typeof asAny.material.dispose === "function") {
      disposeMat(asAny.material);
    }
  });
}

// --- Everyday animated Saltmere 3D props ---

export function makeLantern3D(shared: CharcoalSharedUniforms, color = "#ffd178", scale = 1): THREE.Group {
  const g = new THREE.Group();
  const cap = makeSketchPart(shared, new THREE.ConeGeometry(0.14 * scale, 0.1 * scale, 6), {
    color: "#383c44",
    wash: 0.85,
  });
  cap.position.y = 0.18 * scale;
  const glass = makeSketchPart(shared, new THREE.CylinderGeometry(0.095 * scale, 0.08 * scale, 0.22 * scale, 6), {
    color,
    emissive: color,
    emissiveStrength: 0.65,
    wash: 0.9,
    opacity: 0.92,
  });
  glass.position.y = 0.04 * scale;
  const base = makeSketchPart(shared, new THREE.CylinderGeometry(0.11 * scale, 0.12 * scale, 0.05 * scale, 6), {
    color: "#383c44",
    wash: 0.85,
  });
  base.position.y = -0.09 * scale;
  g.add(cap, glass, base);
  return g;
}

export function makeCoastalHouse3D(
  shared: CharcoalSharedUniforms,
  w = 2.0,
  h = 2.8,
  d = 1.8,
  roofColor = "#424a52",
  wallColor = "#ede5d7",
): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.BoxGeometry(w, h, d), {
    color: wallColor,
    wash: 0.82,
  });
  body.position.y = h * 0.5;
  const roof = makeSketchPart(shared, new THREE.ConeGeometry(w * 0.78, h * 0.52, 4), {
    color: roofColor,
    wash: 0.85,
  });
  roof.rotation.y = Math.PI * 0.25;
  roof.position.y = h + h * 0.25;
  const chimney = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.16, h * 0.38, w * 0.16), {
    color: "#524c48",
    wash: 0.85,
  });
  chimney.position.set(w * 0.28, h + h * 0.28, -d * 0.15);
  const door = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.3, h * 0.38, 0.08), {
    color: "#56705c",
    wash: 0.85,
  });
  door.position.set(0, h * 0.19, d * 0.51);
  const win = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.34, w * 0.34, 0.08), {
    color: "#f2cc7e",
    emissive: "#f2c66d",
    emissiveStrength: 0.28,
    wash: 0.9,
  });
  win.position.set(0, h * 0.62, d * 0.51);
  g.add(body, roof, chimney, door, win);
  return g;
}

export function makeTeaCup3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const saucer = makeSketchPart(shared, new THREE.CylinderGeometry(0.16 * scale, 0.11 * scale, 0.03 * scale, 10), {
    color: "#eee6d8",
    wash: 0.82,
  });
  const cup = makeSketchPart(shared, new THREE.CylinderGeometry(0.1 * scale, 0.075 * scale, 0.12 * scale, 10), {
    color: "#f4ede0",
    wash: 0.86,
  });
  cup.position.y = 0.07 * scale;
  const tea = makeSketchPart(shared, new THREE.CylinderGeometry(0.086 * scale, 0.086 * scale, 0.02 * scale, 10), {
    color: "#9a6b48",
    wash: 0.95,
    noEdge: true,
  });
  tea.position.y = 0.12 * scale;
  g.add(saucer, cup, tea);
  return g;
}

export function makeKettle3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.SphereGeometry(0.22 * scale, 10, 8), {
    color: "#c89756",
    wash: 0.88,
  });
  body.scale.set(1, 0.82, 1);
  body.position.y = 0.18 * scale;
  const spout = makeSketchPart(shared, new THREE.CylinderGeometry(0.032 * scale, 0.055 * scale, 0.22 * scale, 7), {
    color: "#b88646",
    wash: 0.88,
  });
  spout.rotation.z = -0.85;
  spout.position.set(0.22 * scale, 0.22 * scale, 0);
  const lid = makeSketchPart(shared, new THREE.CylinderGeometry(0.09 * scale, 0.11 * scale, 0.06 * scale, 8), {
    color: "#a87a3d",
    wash: 0.88,
  });
  lid.position.y = 0.36 * scale;
  g.add(body, spout, lid);
  return g;
}

export function makeHarbourCat3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.SphereGeometry(0.18 * scale, 9, 8), { color: "#2d3038", wash: 0.9 });
  body.scale.set(1.3, 0.82, 0.85);
  body.position.y = 0.16 * scale;
  const head = makeSketchPart(shared, new THREE.SphereGeometry(0.12 * scale, 9, 8), { color: "#2d3038", wash: 0.9 });
  head.position.set(0.18 * scale, 0.31 * scale, 0);
  const earL = makeSketchPart(shared, new THREE.ConeGeometry(0.04 * scale, 0.09 * scale, 4), { color: "#2d3038", wash: 0.9 });
  earL.position.set(0.18 * scale, 0.43 * scale, 0.06 * scale);
  const earR = earL.clone();
  earR.position.z = -0.06 * scale;
  const tail = makeSketchPart(shared, new THREE.CylinderGeometry(0.024 * scale, 0.028 * scale, 0.34 * scale, 6), {
    color: "#2d3038",
    wash: 0.9,
  });
  tail.name = "tail";
  tail.position.set(-0.24 * scale, 0.28 * scale, 0);
  tail.rotation.z = 0.6;
  g.add(body, head, earL, earR, tail);
  return g;
}

export function makeWetDog3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.BoxGeometry(0.54 * scale, 0.26 * scale, 0.24 * scale), {
    color: "#7c6854",
    wash: 0.86,
  });
  body.position.y = 0.26 * scale;
  const head = makeSketchPart(shared, new THREE.BoxGeometry(0.22 * scale, 0.2 * scale, 0.2 * scale), {
    color: "#88725c",
    wash: 0.86,
  });
  head.position.set(0.32 * scale, 0.38 * scale, 0);
  const snout = makeSketchPart(shared, new THREE.BoxGeometry(0.14 * scale, 0.1 * scale, 0.12 * scale), {
    color: "#6b5948",
    wash: 0.88,
  });
  snout.position.set(0.46 * scale, 0.35 * scale, 0);
  const legGeo = new THREE.BoxGeometry(0.07 * scale, 0.2 * scale, 0.07 * scale);
  for (const [lx, lz] of [
    [-0.18, 0.08],
    [-0.18, -0.08],
    [0.18, 0.08],
    [0.18, -0.08],
  ] as const) {
    const leg = makeSketchPart(shared, legGeo.clone(), { color: "#6a5848", wash: 0.86 });
    leg.position.set(lx * scale, 0.1 * scale, lz * scale);
    g.add(leg);
  }
  const tail = makeSketchPart(shared, new THREE.CylinderGeometry(0.025 * scale, 0.03 * scale, 0.26 * scale, 6), {
    color: "#7c6854",
    wash: 0.86,
  });
  tail.name = "tail";
  tail.position.set(-0.32 * scale, 0.38 * scale, 0);
  tail.rotation.z = 0.8;
  g.add(body, head, snout, tail);
  return g;
}

export function makeWoodenBoat3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const hull = makeSketchPart(shared, new THREE.BoxGeometry(1.1 * scale, 0.28 * scale, 0.52 * scale), {
    color: "#6f5340",
    wash: 0.88,
  });
  hull.position.y = 0.14 * scale;
  const cabin = makeSketchPart(shared, new THREE.BoxGeometry(0.36 * scale, 0.3 * scale, 0.34 * scale), {
    color: "#ebe2d3",
    wash: 0.86,
  });
  cabin.position.set(-0.12 * scale, 0.42 * scale, 0);
  const mast = makeSketchPart(shared, new THREE.CylinderGeometry(0.02 * scale, 0.026 * scale, 0.72 * scale, 6), {
    color: "#383430",
    wash: 0.9,
  });
  mast.position.set(0.24 * scale, 0.56 * scale, 0);
  const flag = makeSketchPart(shared, new THREE.PlaneGeometry(0.24 * scale, 0.12 * scale), {
    color: "#c86c4c",
    wash: 0.9,
    doubleSide: true,
  });
  flag.position.set(0.36 * scale, 0.84 * scale, 0);
  const lamp = makeLantern3D(shared, "#ffd67e", 0.38 * scale);
  lamp.position.set(0.24 * scale, 0.65 * scale, 0);
  g.add(hull, cabin, mast, flag, lamp);
  return g;
}

export function makeCloud3D(shared: CharcoalSharedUniforms, color = "#b4c0cc", scale = 1): THREE.Group {
  const g = new THREE.Group();
  for (const [cx, cy, cz, r] of [
    [-0.58, 0, 0, 0.44],
    [0, 0.18, 0.05, 0.58],
    [0.58, 0.02, -0.04, 0.46],
    [0.22, -0.06, -0.24, 0.38],
    [-0.24, -0.05, 0.22, 0.36],
  ] as const) {
    const puff = makeSketchPart(shared, new THREE.IcosahedronGeometry(r * scale, 1), {
      color,
      wash: 0.84,
      edgeOpacity: 0.55,
      edgeThreshold: 28,
    });
    puff.position.set(cx * scale, cy * scale, cz * scale);
    g.add(puff);
  }
  return g;
}

export function makePocketWatch3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const rim = makeSketchPart(shared, new THREE.CylinderGeometry(0.78 * scale, 0.78 * scale, 0.14 * scale, 20), {
    color: "#c2944f",
    wash: 0.88,
  });
  rim.rotation.x = Math.PI * 0.5;
  const face = makeSketchPart(shared, new THREE.CylinderGeometry(0.68 * scale, 0.68 * scale, 0.16 * scale, 20), {
    color: "#f5eedf",
    wash: 0.9,
  });
  face.rotation.x = Math.PI * 0.5;
  const crown = makeSketchPart(shared, new THREE.CylinderGeometry(0.11 * scale, 0.11 * scale, 0.18 * scale, 8), {
    color: "#b48440",
    wash: 0.9,
  });
  crown.position.y = 0.84 * scale;
  const handLong = makeSketchPart(shared, new THREE.BoxGeometry(0.045 * scale, 0.52 * scale, 0.03 * scale), {
    color: "#22262e",
    wash: 0.95,
  });
  handLong.name = "handLong";
  handLong.position.set(0, 0.22 * scale, 0.1 * scale);
  const handPivot = new THREE.Group();
  handPivot.name = "minuteHand";
  handPivot.add(handLong);
  const hourLong = makeSketchPart(shared, new THREE.BoxGeometry(0.065 * scale, 0.34 * scale, 0.03 * scale), {
    color: "#9a4f3d",
    wash: 0.95,
  });
  hourLong.position.set(0, 0.14 * scale, 0.12 * scale);
  const hourPivot = new THREE.Group();
  hourPivot.name = "hourHand";
  hourPivot.add(hourLong);
  g.add(rim, face, crown, handPivot, hourPivot);
  return g;
}

export function makeTownsfolk3D(
  shared: CharcoalSharedUniforms,
  coatColor = "#4e5662",
  scarfColor = "#b86b4e",
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();
  const coat = makeSketchPart(shared, new THREE.ConeGeometry(0.32 * scale, 1.05 * scale, 8), {
    color: coatColor,
    wash: 0.88,
  });
  coat.position.y = 0.54 * scale;
  const scarf = makeSketchPart(shared, new THREE.TorusGeometry(0.18 * scale, 0.055 * scale, 6, 10), {
    color: scarfColor,
    wash: 0.92,
  });
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 1.04 * scale;
  const head = makeSketchPart(shared, new THREE.SphereGeometry(0.18 * scale, 10, 8), {
    color: "#f2e7d6",
    wash: 0.88,
  });
  head.position.y = 1.24 * scale;
  const hair = makeSketchPart(shared, new THREE.SphereGeometry(0.19 * scale, 10, 8), {
    color: "#2a2d34",
    wash: 0.92,
  });
  hair.scale.set(1, 0.72, 1);
  hair.position.set(0, 1.3 * scale, -0.04 * scale);
  g.add(coat, scarf, head, hair);
  return g;
}

export function makeWashingLine3D(
  shared: CharcoalSharedUniforms,
  x1: number,
  x2: number,
  y: number,
  z: number,
  count = 6,
): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const x = x1 + (x2 - x1) * t;
    const sag = Math.sin(t * Math.PI) * 0.42;
    pts.push(new THREE.Vector3(x, y - sag, z));
  }
  const ropeGeo = new THREE.BufferGeometry().setFromPoints(pts);
  const ropeOrder = new Float32Array(pts.length);
  for (let i = 0; i < pts.length; i++) ropeOrder[i] = i / Math.max(1, pts.length - 1);
  ropeGeo.setAttribute("aOrder", new THREE.BufferAttribute(ropeOrder, 1));
  const rope = new THREE.Line(ropeGeo, createInkEdgeMaterial(shared, { opacity: 0.72 }));
  g.add(rope);
  const colors = ["#ede4d3", "#8ea4b5", "#c89078", "#dfd6c4", "#7e9684"];
  for (let i = 0; i < count; i++) {
    const t = (i + 1) / (count + 1);
    const x = x1 + (x2 - x1) * t;
    const sag = Math.sin(t * Math.PI) * 0.42;
    const cloth = makeSketchPart(shared, new THREE.PlaneGeometry(0.42, 0.56), {
      color: colors[i % colors.length]!,
      wash: 0.85,
      doubleSide: true,
    });
    cloth.name = `cloth_${i}`;
    cloth.position.set(x, y - sag - 0.28, z);
    g.add(cloth);
  }
  return g;
}

export function makeChoicePlinth3D(
  shared: CharcoalSharedUniforms,
  label: string,
  icon: string,
  accent: string,
  meta: SketchObjectMeta,
): THREE.Group {
  const g = new THREE.Group();
  const base = makeSketchPart(shared, new THREE.CylinderGeometry(0.44, 0.56, 0.88, 6), {
    color: "#ddd4c4",
    wash: 0.82,
  });
  base.position.y = 0.44;
  const lantern = makeLantern3D(shared, accent, 0.92);
  lantern.position.y = 1.1;
  const sign = makePaperSignMesh(`${icon} ${label}`, {
    width: 1.5,
    height: 0.46,
    accent,
  });
  sign.position.set(0, 1.56, 0);
  g.add(base, lantern, sign);
  tagInteractable(g, meta);
  return g;
}
