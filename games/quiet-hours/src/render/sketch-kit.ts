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
  dragMode?: "scent" | "beam";
  label?: string;
}

/** Adds vertex attribute `aOrder` [0..1] along line segments so edges sketch stroke-by-stroke. */
export function buildOrderedEdges(geo: THREE.BufferGeometry, threshold = 24): THREE.BufferGeometry {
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
    const base = Math.min(0.95, Math.max(0, (yAvg - minY) / span) * 0.72 + (i / Math.max(1, count)) * 0.28);
    order[i] = base;
    order[i + 1] = Math.min(1, base + 0.045);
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
    const eGeo = buildOrderedEdges(geo, opts.edgeThreshold ?? 22);
    const eMat = createInkEdgeMaterial(shared, {
      color: opts.edgeColor ?? "#1e2229",
      opacity: opts.edgeOpacity ?? 0.88,
      alwaysDrawn: opts.alwaysDrawn,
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
    if (child instanceof THREE.Mesh || child instanceof THREE.LineSegments) {
      child.userData.sketchInteract = meta;
    }
  });
}

export function setDrawProgressRecursive(root: THREE.Object3D, progress: number): void {
  const p = Math.max(0, Math.min(1, progress));
  root.traverse((obj) => {
    const mat = (obj as THREE.Mesh | THREE.LineSegments).material;
    if (mat instanceof THREE.ShaderMaterial && mat.uniforms.uDrawProgress) {
      mat.uniforms.uDrawProgress.value = p;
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

/** Creates a delicate, uncluttered hand-inked parchment plaque (excluded from normal edge pass). */
export function makePaperSignMesh(
  text: string,
  opts?: { width?: number; height?: number; bg?: string; ink?: string; subtext?: string; accent?: string },
): THREE.Mesh {
  const cw = 384;
  const ch = opts?.subtext ? 148 : 112;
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
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(opts?.width ?? 1.45, opts?.height ?? 0.5), mat);
  mesh.userData.skipEdgePass = true;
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
  const ink = opts?.ink ?? "#20242c";
  const accent = opts?.accent ?? "rgba(42, 46, 54, 0.55)";

  // Feathered elliptical wash wisp — reads like ink directly on cotton paper!
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.08, w * 0.5, h * 0.5, w * 0.46);
  grad.addColorStop(0, opts?.bg ?? "rgba(247, 241, 229, 0.86)");
  grad.addColorStop(0.68, opts?.bg ? opts.bg.replace(/0\.\d+\)$/, "0.52)") : "rgba(247, 241, 229, 0.5)");
  grad.addColorStop(1, "rgba(247, 241, 229, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle single charcoal brush underline
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h - 18);
  ctx.quadraticCurveTo(w * 0.5, h - 11, w * 0.78, h - 19);
  ctx.stroke();

  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let fontPx = opts?.subtext ? 34 : 38;
  ctx.font = `700 ${fontPx}px "Barlow Condensed", sans-serif`;
  while (fontPx > 20 && ctx.measureText(text).width > w - 48) {
    fontPx -= 2;
    ctx.font = `700 ${fontPx}px "Barlow Condensed", sans-serif`;
  }
  ctx.fillText(text, w * 0.5, opts?.subtext ? h * 0.38 : h * 0.48, w - 42);
  if (opts?.subtext) {
    ctx.fillStyle = accent;
    ctx.font = `600 20px "IBM Plex Mono", monospace`;
    ctx.fillText(opts.subtext, w * 0.5, h * 0.68, w - 42);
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

// --- Detailed storybook coastal 3D props ---

/** Vintage 6-strut caged brass harbour lantern with domed louver cap, base rim, seeded glass & teardrop flame! */
export function makeLantern3D(
  shared: CharcoalSharedUniforms,
  color = "#ffd178",
  scale = 1,
  alwaysDrawn = false,
): THREE.Group {
  const g = new THREE.Group();

  // Stepped flared brass base
  const basePts = [
    new THREE.Vector2(0.0, -0.14 * scale),
    new THREE.Vector2(0.13 * scale, -0.14 * scale),
    new THREE.Vector2(0.12 * scale, -0.1 * scale),
    new THREE.Vector2(0.095 * scale, -0.075 * scale),
    new THREE.Vector2(0.0, -0.075 * scale),
  ];
  const base = makeSketchPart(shared, new THREE.LatheGeometry(basePts, 12), {
    color: "#3f3830",
    wash: 0.92,
    alwaysDrawn,
  });

  // Glowing warm glass cylinder
  const glass = makeSketchPart(shared, new THREE.CylinderGeometry(0.09 * scale, 0.08 * scale, 0.21 * scale, 10), {
    color,
    emissive: color,
    emissiveStrength: 0.72,
    wash: 0.85,
    opacity: 0.78,
    noEdge: true,
    alwaysDrawn,
  });
  glass.position.y = 0.03 * scale;
  glass.traverse((c) => {
    c.userData.skipEdgePass = true;
  });

  // Sculpted glowing teardrop flame core inside glass
  const flamePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.034 * scale, 0.025 * scale),
    new THREE.Vector2(0.026 * scale, 0.07 * scale),
    new THREE.Vector2(0.0, 0.12 * scale),
  ];
  const flame = new THREE.Mesh(
    new THREE.LatheGeometry(flamePts, 10),
    new THREE.MeshBasicMaterial({ color: "#fff2c2" }),
  );
  flame.name = "flameCore";
  flame.position.y = -0.03 * scale;
  flame.userData.skipEdgePass = true;

  // 6 slender brass corner cage struts
  const strutGeo = new THREE.CylinderGeometry(0.008 * scale, 0.008 * scale, 0.24 * scale, 5);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const strut = makeSketchPart(shared, strutGeo.clone(), {
      color: "#6e5432",
      wash: 0.94,
      alwaysDrawn,
    });
    strut.position.set(Math.cos(ang) * 0.096 * scale, 0.03 * scale, Math.sin(ang) * 0.096 * scale);
    g.add(strut);
  }
  strutGeo.dispose();

  // Mid brass guard band ring
  const midRing = makeSketchPart(shared, new THREE.TorusGeometry(0.096 * scale, 0.008 * scale, 5, 14), {
    color: "#7a5e36",
    wash: 0.94,
    alwaysDrawn,
  });
  midRing.rotation.x = Math.PI * 0.5;
  midRing.position.y = 0.03 * scale;

  // Domed louvered brass roof cap & finial ring
  const capPts = [
    new THREE.Vector2(0.135 * scale, 0.13 * scale),
    new THREE.Vector2(0.125 * scale, 0.145 * scale),
    new THREE.Vector2(0.085 * scale, 0.195 * scale),
    new THREE.Vector2(0.05 * scale, 0.225 * scale),
    new THREE.Vector2(0.052 * scale, 0.255 * scale),
    new THREE.Vector2(0.022 * scale, 0.285 * scale),
    new THREE.Vector2(0.0, 0.29 * scale),
  ];
  const cap = makeSketchPart(shared, new THREE.LatheGeometry(capPts, 12), {
    color: "#3f3830",
    wash: 0.92,
    alwaysDrawn,
  });

  const ring = makeSketchPart(shared, new THREE.TorusGeometry(0.032 * scale, 0.007 * scale, 5, 12), {
    color: "#8c6d3e",
    wash: 0.95,
    alwaysDrawn,
  });
  ring.position.y = 0.315 * scale;

  g.add(base, glass, flame, midRing, cap, ring);
  return g;
}

/** Detailed Saltmere coastal cottage with stone plinth, eaves, shutters, mullion windows & chimney pot. */
export function makeCoastalHouse3D(
  shared: CharcoalSharedUniforms,
  w = 2.0,
  h = 2.8,
  d = 1.8,
  roofColor = "#424a52",
  wallColor = "#ede5d7",
): THREE.Group {
  const g = new THREE.Group();

  // Stone foundation plinth
  const plinth = makeSketchPart(shared, new THREE.BoxGeometry(w * 1.04, 0.32, d * 1.04), {
    color: "#6e6c68",
    wash: 0.85,
  });
  plinth.position.y = 0.16;

  // Plaster main walls
  const body = makeSketchPart(shared, new THREE.BoxGeometry(w, h, d), {
    color: wallColor,
    wash: 0.82,
  });
  body.position.y = h * 0.5 + 0.18;

  // Pitched gabled slate roof with overhanging eaves
  const roofShape = new THREE.Shape();
  const rw = w * 0.6;
  const rh = h * 0.52;
  roofShape.moveTo(-rw, 0);
  roofShape.lineTo(0, rh);
  roofShape.lineTo(rw, 0);
  roofShape.closePath();
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: d * 1.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  roofGeo.translate(0, 0, -d * 0.57);
  const roof = makeSketchPart(shared, roofGeo, { color: roofColor, wash: 0.88 });
  roof.position.y = h + 0.16;

  // Stone chimney & clay pot
  const chimney = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.18, h * 0.44, w * 0.18), {
    color: "#524c48",
    wash: 0.88,
  });
  chimney.position.set(w * 0.28, h + h * 0.34, -d * 0.18);
  const pot = makeSketchPart(shared, new THREE.CylinderGeometry(w * 0.055, w * 0.07, 0.32, 8), {
    color: "#9a5d46",
    wash: 0.9,
  });
  pot.position.set(w * 0.28, h + h * 0.59, -d * 0.18);

  // Recessed panelled door + stone doorstep + frame
  const doorstep = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.44, 0.14, 0.38), {
    color: "#7b766e",
    wash: 0.84,
  });
  doorstep.position.set(0, 0.07, d * 0.56);
  const doorFrame = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.36, h * 0.42, 0.1), {
    color: "#383430",
    wash: 0.9,
  });
  doorFrame.position.set(0, h * 0.21 + 0.14, d * 0.51);
  const door = makeSketchPart(shared, new THREE.BoxGeometry(w * 0.3, h * 0.39, 0.06), {
    color: "#4a6456",
    wash: 0.88,
  });
  door.position.set(0, h * 0.2 + 0.14, d * 0.54);

  // Warm upper mullioned window with timber shutters & sill
  const winW = w * 0.38;
  const winH = w * 0.36;
  const winY = h * 0.72 + 0.14;
  const win = makeSketchPart(shared, new THREE.BoxGeometry(winW, winH, 0.07), {
    color: "#f2cd82",
    emissive: "#f0c264",
    emissiveStrength: 0.36,
    wash: 0.92,
  });
  win.position.set(0, winY, d * 0.52);
  const sill = makeSketchPart(shared, new THREE.BoxGeometry(winW * 1.18, 0.08, 0.2), {
    color: "#4e4942",
    wash: 0.9,
  });
  sill.position.set(0, winY - winH * 0.54, d * 0.55);
  // Window mullions
  const mv = makeSketchPart(shared, new THREE.BoxGeometry(0.035, winH, 0.04), { color: "#2d3036", wash: 0.95 });
  mv.position.set(0, winY, d * 0.56);
  const mh = makeSketchPart(shared, new THREE.BoxGeometry(winW, 0.035, 0.04), { color: "#2d3036", wash: 0.95 });
  mh.position.set(0, winY, d * 0.56);
  // Flanking timber shutters
  for (const side of [-1, 1]) {
    const sh = makeSketchPart(shared, new THREE.BoxGeometry(winW * 0.34, winH * 1.02, 0.05), {
      color: "#46585c",
      wash: 0.88,
    });
    sh.position.set(side * (winW * 0.68), winY, d * 0.54);
    g.add(sh);
  }

  g.add(plinth, body, roof, chimney, pot, doorstep, doorFrame, door, win, sill, mv, mh);
  return g;
}

/** Graceful round café bistro table with turned pedestal, splayed feet & bevelled top. */
export function makeCafeTable3D(shared: CharcoalSharedUniforms, radius = 0.62): THREE.Group {
  const g = new THREE.Group();
  const top = makeSketchPart(shared, new THREE.CylinderGeometry(radius, radius * 0.96, 0.065, 20), {
    color: "#e6dac4",
    wash: 0.82,
  });
  top.position.y = 0.78;
  const rim = makeSketchPart(shared, new THREE.TorusGeometry(radius * 0.98, 0.022, 6, 20), {
    color: "#5c4636",
    wash: 0.9,
  });
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.77;

  // Turned cast-iron pedestal column
  const colPts = [
    new THREE.Vector2(0.0, 0.06),
    new THREE.Vector2(0.11, 0.06),
    new THREE.Vector2(0.06, 0.22),
    new THREE.Vector2(0.045, 0.58),
    new THREE.Vector2(0.08, 0.7),
    new THREE.Vector2(0.0, 0.75),
  ];
  const col = makeSketchPart(shared, new THREE.LatheGeometry(colPts, 10), {
    color: "#383a40",
    wash: 0.92,
  });

  // 3 splayed feet
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const foot = makeSketchPart(shared, new THREE.BoxGeometry(0.32, 0.055, 0.065), {
      color: "#32343a",
      wash: 0.92,
    });
    foot.rotation.y = a;
    foot.rotation.z = -0.22;
    foot.position.set(Math.cos(a) * 0.16, 0.06, -Math.sin(a) * 0.16);
    g.add(foot);
  }
  g.add(top, rim, col);
  return g;
}

/** Curved bentwood café chair with slatted seat & arched backrest. */
export function makeCafeChair3D(shared: CharcoalSharedUniforms): THREE.Group {
  const g = new THREE.Group();
  const seat = makeSketchPart(shared, new THREE.CylinderGeometry(0.22, 0.21, 0.045, 14), {
    color: "#765a42",
    wash: 0.88,
  });
  seat.position.y = 0.46;
  for (const [lx, lz] of [
    [-0.14, 0.13],
    [0.14, 0.13],
    [-0.14, -0.13],
    [0.14, -0.13],
  ] as const) {
    const leg = makeSketchPart(shared, new THREE.CylinderGeometry(0.018, 0.014, 0.46, 6), {
      color: "#4a382a",
      wash: 0.92,
    });
    leg.position.set(lx, 0.23, lz);
    g.add(leg);
  }
  // Curved arched bentwood backrest hoop
  const backHoop = makeSketchPart(shared, new THREE.TorusGeometry(0.19, 0.018, 6, 14, Math.PI), {
    color: "#5c4636",
    wash: 0.92,
  });
  backHoop.position.set(0, 0.72, -0.17);
  backHoop.rotation.x = -0.12;
  // Two backrest spindles
  for (const sx of [-0.14, 0.14]) {
    const sp = makeSketchPart(shared, new THREE.CylinderGeometry(0.015, 0.015, 0.34, 6), {
      color: "#5c4636",
      wash: 0.92,
    });
    sp.position.set(sx, 0.62, -0.16);
    sp.rotation.x = -0.12;
    g.add(sp);
  }
  g.add(seat, backHoop);
  return g;
}

/** Windsor rocking chair with joined legs, stretchers, and continuous curved rockers. */
export function makeRockingChair3D(shared: CharcoalSharedUniforms): THREE.Group {
  const g = new THREE.Group();
  const wood = { color: "#7a5f48", wash: 0.9 };
  const dark = { color: "#5b4636", wash: 0.92 };
  const rockerWood = { color: "#3a2a1e", wash: 0.94 };
  const seat = makeSketchPart(shared, new THREE.BoxGeometry(0.62, 0.07, 0.56), wood);
  seat.position.set(0, 0.48, 0);
  g.add(seat);

  for (const sx of [-0.24, 0.24]) {
    const post = makeSketchPart(shared, new THREE.CylinderGeometry(0.022, 0.024, 0.78, 8), dark);
    post.position.set(sx, 0.88, -0.24);
    post.rotation.x = -0.12;
    g.add(post);
  }
  const crest = makeSketchPart(shared, new THREE.BoxGeometry(0.56, 0.08, 0.05), wood);
  crest.position.set(0, 1.24, -0.29);
  crest.rotation.x = -0.12;
  g.add(crest);
  for (const sy of [0.72, 0.92, 1.1]) {
    const slat = makeSketchPart(shared, new THREE.BoxGeometry(0.5, 0.045, 0.03), wood);
    slat.position.set(0, sy, -0.25 - (sy - 0.72) * 0.08);
    slat.rotation.x = -0.12;
    g.add(slat);
  }

  const legZs = [-0.2, 0.2] as const;
  const rockerRadius = 0.82;
  const rockerTube = 0.038;
  const rockerArc = Math.PI * 0.74;
  const rockerYAt = (z: number) => {
    const half = rockerRadius * Math.sin(rockerArc * 0.5);
    const clamped = Math.max(-half, Math.min(half, z));
    return rockerTube + rockerRadius - Math.sqrt(Math.max(0, rockerRadius * rockerRadius - clamped * clamped));
  };
  const rockerPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= 28; i++) {
    const t = -rockerArc * 0.5 + (i / 28) * rockerArc;
    rockerPoints.push(new THREE.Vector3(0, rockerYAt(rockerRadius * Math.sin(t)), rockerRadius * Math.sin(t)));
  }
  const rockerCurve = new THREE.CatmullRomCurve3(rockerPoints);
  for (const lx of [-0.24, 0.24]) {
    for (const lz of legZs) {
      const rockerY = rockerYAt(lz);
      const legH = 0.46 - rockerY;
      const leg = makeSketchPart(shared, new THREE.CylinderGeometry(0.02, 0.018, legH, 7), dark);
      leg.position.set(lx, rockerY + legH * 0.5, lz);
      g.add(leg);
    }
    const stretcher = makeSketchPart(shared, new THREE.CylinderGeometry(0.014, 0.014, 0.4, 6), dark);
    stretcher.position.set(lx, 0.16, 0);
    stretcher.rotation.x = Math.PI / 2;
    g.add(stretcher);

    const rocker = makeSketchPart(shared, new THREE.TubeGeometry(rockerCurve, 28, rockerTube, 8, false), {
      ...rockerWood,
      edgeThreshold: 42,
    });
    rocker.position.x = lx;
    g.add(rocker);
  }
  const rockerStretcher = makeSketchPart(shared, new THREE.CylinderGeometry(0.016, 0.016, 0.48, 7), rockerWood);
  rockerStretcher.position.set(0, rockerYAt(0) + rockerTube, 0);
  rockerStretcher.rotation.z = Math.PI / 2;
  g.add(rockerStretcher);
  const frontStretcher = makeSketchPart(shared, new THREE.CylinderGeometry(0.014, 0.014, 0.48, 6), dark);
  frontStretcher.position.set(0, 0.16, 0.2);
  frontStretcher.rotation.z = Math.PI / 2;
  g.add(frontStretcher);
  const rearStretcher = makeSketchPart(shared, new THREE.CylinderGeometry(0.014, 0.014, 0.48, 6), dark);
  rearStretcher.position.set(0, 0.16, -0.2);
  rearStretcher.rotation.z = Math.PI / 2;
  g.add(rearStretcher);

  const cushion = makeSketchPart(shared, new THREE.BoxGeometry(0.46, 0.07, 0.38), {
    color: "#b5624f",
    wash: 0.85,
  });
  cushion.position.set(-0.04, 0.55, 0.02);
  g.add(cushion);
  return g;
}

export function makeTeaCup3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const saucer = makeSketchPart(shared, new THREE.CylinderGeometry(0.15 * scale, 0.1 * scale, 0.028 * scale, 12), {
    color: "#eee6d8",
    wash: 0.84,
  });
  const cup = makeSketchPart(shared, new THREE.CylinderGeometry(0.095 * scale, 0.07 * scale, 0.12 * scale, 12), {
    color: "#f4ede0",
    wash: 0.88,
  });
  cup.position.y = 0.07 * scale;
  const handle = makeSketchPart(shared, new THREE.TorusGeometry(0.04 * scale, 0.01 * scale, 5, 10, Math.PI * 1.2), {
    color: "#e6dece",
    wash: 0.9,
  });
  handle.position.set(0.09 * scale, 0.07 * scale, 0);
  handle.rotation.z = -Math.PI * 0.55;
  const tea = makeSketchPart(shared, new THREE.CylinderGeometry(0.08 * scale, 0.08 * scale, 0.018 * scale, 12), {
    color: "#8f5f3c",
    wash: 0.95,
    noEdge: true,
  });
  tea.position.y = 0.122 * scale;
  g.add(saucer, cup, handle, tea);
  return g;
}

export function makeKettle3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const bodyPts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.19 * scale, 0),
    new THREE.Vector2(0.24 * scale, 0.11 * scale),
    new THREE.Vector2(0.2 * scale, 0.24 * scale),
    new THREE.Vector2(0.11 * scale, 0.3 * scale),
    new THREE.Vector2(0.0, 0.32 * scale),
  ];
  const body = makeSketchPart(shared, new THREE.LatheGeometry(bodyPts, 14), {
    color: "#c89452",
    wash: 0.9,
  });
  const spout = makeSketchPart(shared, new THREE.CylinderGeometry(0.028 * scale, 0.056 * scale, 0.24 * scale, 8), {
    color: "#b48242",
    wash: 0.9,
  });
  spout.rotation.z = -0.82;
  spout.position.set(0.24 * scale, 0.19 * scale, 0);
  const archHandle = makeSketchPart(shared, new THREE.TorusGeometry(0.14 * scale, 0.018 * scale, 5, 14, Math.PI), {
    color: "#2f2c2a",
    wash: 0.95,
  });
  archHandle.position.y = 0.3 * scale;
  g.add(body, spout, archHandle);
  return g;
}

export function makeHarbourCat3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.SphereGeometry(0.18 * scale, 12, 10), { color: "#2d3038", wash: 0.9 });
  body.scale.set(1.35, 0.85, 0.86);
  body.position.y = 0.16 * scale;
  const head = makeSketchPart(shared, new THREE.SphereGeometry(0.12 * scale, 12, 10), { color: "#2d3038", wash: 0.9 });
  head.position.set(0.19 * scale, 0.31 * scale, 0);
  for (const ez of [-0.06, 0.06]) {
    const ear = makeSketchPart(shared, new THREE.ConeGeometry(0.042 * scale, 0.095 * scale, 4), { color: "#2d3038", wash: 0.9 });
    ear.position.set(0.19 * scale, 0.43 * scale, ez * scale);
    g.add(ear);
  }
  const tail = makeSketchPart(shared, new THREE.CylinderGeometry(0.022 * scale, 0.028 * scale, 0.38 * scale, 7), {
    color: "#2d3038",
    wash: 0.9,
  });
  tail.name = "tail";
  tail.position.set(-0.26 * scale, 0.28 * scale, 0);
  tail.rotation.z = 0.62;
  g.add(body, head, tail);
  return g;
}

export function makeWetDog3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const body = makeSketchPart(shared, new THREE.CapsuleGeometry(0.14 * scale, 0.36 * scale, 6, 10), {
    color: "#7c6854",
    wash: 0.88,
  });
  body.rotation.z = Math.PI * 0.5;
  body.position.y = 0.28 * scale;
  const head = makeSketchPart(shared, new THREE.SphereGeometry(0.13 * scale, 10, 8), {
    color: "#88725c",
    wash: 0.88,
  });
  head.position.set(0.32 * scale, 0.39 * scale, 0);
  const snout = makeSketchPart(shared, new THREE.CapsuleGeometry(0.045 * scale, 0.09 * scale, 4, 8), {
    color: "#6b5948",
    wash: 0.9,
  });
  snout.rotation.z = Math.PI * 0.5;
  snout.position.set(0.45 * scale, 0.36 * scale, 0);
  for (const ez of [-0.09, 0.09]) {
    const ear = makeSketchPart(shared, new THREE.BoxGeometry(0.06 * scale, 0.14 * scale, 0.04 * scale), {
      color: "#5d4a3a",
      wash: 0.9,
    });
    ear.position.set(0.29 * scale, 0.34 * scale, ez * scale);
    g.add(ear);
  }
  const legGeo = new THREE.CylinderGeometry(0.032 * scale, 0.026 * scale, 0.24 * scale, 6);
  for (const [lx, lz] of [
    [-0.18, 0.08],
    [-0.18, -0.08],
    [0.18, 0.08],
    [0.18, -0.08],
  ] as const) {
    const leg = makeSketchPart(shared, legGeo.clone(), { color: "#6a5848", wash: 0.88 });
    leg.position.set(lx * scale, 0.12 * scale, lz * scale);
    g.add(leg);
  }
  legGeo.dispose();
  const tail = makeSketchPart(shared, new THREE.CylinderGeometry(0.022 * scale, 0.03 * scale, 0.28 * scale, 6), {
    color: "#7c6854",
    wash: 0.88,
  });
  tail.name = "tail";
  tail.position.set(-0.34 * scale, 0.38 * scale, 0);
  tail.rotation.z = 0.8;
  g.add(body, head, snout, tail);
  return g;
}

/** Graceful curved wooden coastal ferry/fishing boat with pointed bow, wheelhouse, mast, yardarm & bow lantern! */
export function makeWoodenBoat3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();

  // Curved hull planform extruded vertically for a proper ship silhouette
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.82 * scale, 0); // stern curve
  hullShape.quadraticCurveTo(-0.78 * scale, 0.32 * scale, -0.2 * scale, 0.36 * scale);
  hullShape.quadraticCurveTo(0.42 * scale, 0.36 * scale, 0.92 * scale, 0); // pointed bow!
  hullShape.quadraticCurveTo(0.42 * scale, -0.36 * scale, -0.2 * scale, -0.36 * scale);
  hullShape.quadraticCurveTo(-0.78 * scale, -0.32 * scale, -0.82 * scale, 0);

  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 0.34 * scale,
    bevelEnabled: true,
    bevelThickness: 0.05 * scale,
    bevelSize: 0.04 * scale,
    bevelSegments: 2,
  });
  hullGeo.rotateX(-Math.PI * 0.5);
  const hull = makeSketchPart(shared, hullGeo, { color: "#5e4636", wash: 0.9 });
  hull.position.y = -0.08 * scale;

  // Cream gunwale deck stripe
  const deckGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.06 * scale, bevelEnabled: false });
  deckGeo.rotateX(-Math.PI * 0.5);
  deckGeo.scale(0.92, 1, 0.92);
  const deck = makeSketchPart(shared, deckGeo, { color: "#dfd3be", wash: 0.85 });
  deck.position.y = 0.25 * scale;

  // Wheelhouse cabin with peaked roof & warm lit window
  const cabin = makeSketchPart(shared, new THREE.BoxGeometry(0.46 * scale, 0.44 * scale, 0.4 * scale), {
    color: "#ebe2d2",
    wash: 0.88,
  });
  cabin.position.set(-0.22 * scale, 0.48 * scale, 0);
  const cabRoof = makeSketchPart(shared, new THREE.BoxGeometry(0.54 * scale, 0.06 * scale, 0.46 * scale), {
    color: "#3d4650",
    wash: 0.9,
  });
  cabRoof.position.set(-0.22 * scale, 0.72 * scale, 0);
  const cabWin = makeSketchPart(shared, new THREE.BoxGeometry(0.28 * scale, 0.16 * scale, 0.42 * scale), {
    color: "#ffd67c",
    emissive: "#ffc95e",
    emissiveStrength: 0.55,
    wash: 0.92,
  });
  cabWin.position.set(-0.18 * scale, 0.56 * scale, 0);

  // Tall tapered mast, cross yardarm & bow lantern
  const mast = makeSketchPart(shared, new THREE.CylinderGeometry(0.022 * scale, 0.036 * scale, 1.35 * scale, 8), {
    color: "#38322c",
    wash: 0.92,
  });
  mast.position.set(0.22 * scale, 0.85 * scale, 0);
  const yard = makeSketchPart(shared, new THREE.CylinderGeometry(0.015 * scale, 0.015 * scale, 0.62 * scale, 6), {
    color: "#38322c",
    wash: 0.92,
  });
  yard.rotation.x = Math.PI * 0.5;
  yard.position.set(0.22 * scale, 1.24 * scale, 0);

  const pennant = makeSketchPart(shared, new THREE.PlaneGeometry(0.28 * scale, 0.14 * scale), {
    color: "#c86c4c",
    wash: 0.9,
    doubleSide: true,
  });
  pennant.position.set(0.08 * scale, 1.46 * scale, 0);

  const bowLamp = makeLantern3D(shared, "#ffda80", 0.52 * scale);
  bowLamp.position.set(0.68 * scale, 0.52 * scale, 0);

  // Concentric chalky water wake ring around hull
  const wake = new THREE.Mesh(
    new THREE.RingGeometry(0.68 * scale, 0.92 * scale, 24),
    new THREE.MeshBasicMaterial({
      color: "#f2ece0",
      transparent: true,
      opacity: 0.34,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  wake.rotation.x = -Math.PI * 0.5;
  wake.scale.set(1.25, 0.68, 1);
  wake.position.y = 0.02;
  wake.userData.skipEdgePass = true;

  g.add(hull, deck, cabin, cabRoof, cabWin, mast, yard, pennant, bowLamp, wake);
  return g;
}

export function makeCloud3D(shared: CharcoalSharedUniforms, color = "#b4c0cc", scale = 1): THREE.Group {
  const g = new THREE.Group();
  for (const [cx, cy, cz, r] of [
    [-0.6, 0, 0, 0.46],
    [-0.12, 0.24, 0.06, 0.6],
    [0.58, 0.04, -0.05, 0.48],
    [0.24, -0.06, -0.22, 0.4],
    [-0.26, -0.05, 0.24, 0.38],
  ] as const) {
    const puff = makeSketchPart(shared, new THREE.SphereGeometry(r * scale, 12, 10), {
      color,
      wash: 0.84,
      edgeOpacity: 0.42,
      edgeThreshold: 32,
    });
    puff.scale.set(1.18, 0.78, 0.92);
    puff.position.set(cx * scale, cy * scale, cz * scale);
    g.add(puff);
  }
  return g;
}

export function makePocketWatch3D(shared: CharcoalSharedUniforms, scale = 1): THREE.Group {
  const g = new THREE.Group();
  const rim = makeSketchPart(shared, new THREE.CylinderGeometry(0.78 * scale, 0.78 * scale, 0.14 * scale, 28), {
    color: "#c2944f",
    wash: 0.9,
  });
  rim.rotation.x = Math.PI * 0.5;
  const face = makeSketchPart(shared, new THREE.CylinderGeometry(0.68 * scale, 0.68 * scale, 0.16 * scale, 28), {
    color: "#f5eedf",
    wash: 0.92,
  });
  face.rotation.x = Math.PI * 0.5;
  // Subtle hour tick marks
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const tick = makeSketchPart(shared, new THREE.BoxGeometry(0.03 * scale, 0.09 * scale, 0.02 * scale), {
      color: "#22262e",
      wash: 0.95,
      noEdge: true,
    });
    tick.position.set(Math.sin(a) * 0.56 * scale, Math.cos(a) * 0.56 * scale, 0.09 * scale);
    tick.rotation.z = -a;
    g.add(tick);
  }
  const crown = makeSketchPart(shared, new THREE.CylinderGeometry(0.11 * scale, 0.11 * scale, 0.18 * scale, 10), {
    color: "#b48440",
    wash: 0.9,
  });
  crown.position.y = 0.84 * scale;
  const bow = makeSketchPart(shared, new THREE.TorusGeometry(0.16 * scale, 0.024 * scale, 6, 16), {
    color: "#c2944f",
    wash: 0.92,
  });
  bow.position.y = 0.98 * scale;
  const handLong = makeSketchPart(shared, new THREE.BoxGeometry(0.04 * scale, 0.5 * scale, 0.025 * scale), {
    color: "#22262e",
    wash: 0.95,
  });
  handLong.position.set(0, 0.22 * scale, 0.1 * scale);
  const handPivot = new THREE.Group();
  handPivot.name = "minuteHand";
  handPivot.add(handLong);
  const hourLong = makeSketchPart(shared, new THREE.BoxGeometry(0.06 * scale, 0.34 * scale, 0.025 * scale), {
    color: "#9a4f3d",
    wash: 0.95,
  });
  hourLong.position.set(0, 0.14 * scale, 0.12 * scale);
  const hourPivot = new THREE.Group();
  hourPivot.name = "hourHand";
  hourPivot.add(hourLong);
  g.add(rim, face, crown, bow, handPivot, hourPivot);
  return g;
}

/** Stylized, articulated storybook coastal NPC figure (NOT a cone!) with coat silhouette, arms, scarf & breathing! */
export function makeTownsfolk3D(
  shared: CharcoalSharedUniforms,
  coatColor = "#4e5662",
  scarfColor = "#b86b4e",
  scale = 1,
): THREE.Group {
  const g = new THREE.Group();

  // Boots & trousers
  for (const sx of [-0.095, 0.095]) {
    const leg = makeSketchPart(shared, new THREE.CylinderGeometry(0.058 * scale, 0.048 * scale, 0.44 * scale, 8), {
      color: "#2c3138",
      wash: 0.92,
    });
    leg.position.set(sx * scale, 0.24 * scale, 0);
    const boot = makeSketchPart(shared, new THREE.CapsuleGeometry(0.048 * scale, 0.08 * scale, 4, 8), {
      color: "#242220",
      wash: 0.94,
    });
    boot.rotation.x = Math.PI * 0.5;
    boot.position.set(sx * scale, 0.05 * scale, 0.04 * scale);
    g.add(leg, boot);
  }

  // Smooth tailored wool overcoat silhouette (LatheGeometry — cinched waist, flared hem, rounded shoulders!)
  const torso = new THREE.Group();
  torso.name = "torso";
  const coatPts = [
    new THREE.Vector2(0.0, 0.28 * scale),
    new THREE.Vector2(0.28 * scale, 0.28 * scale), // flared hem
    new THREE.Vector2(0.24 * scale, 0.58 * scale),
    new THREE.Vector2(0.18 * scale, 0.78 * scale), // cinched waist
    new THREE.Vector2(0.23 * scale, 0.98 * scale), // chest
    new THREE.Vector2(0.24 * scale, 1.12 * scale), // rounded shoulders
    new THREE.Vector2(0.14 * scale, 1.19 * scale),
    new THREE.Vector2(0.0, 1.2 * scale),
  ];
  const coat = makeSketchPart(shared, new THREE.LatheGeometry(coatPts, 14), {
    color: coatColor,
    wash: 0.9,
  });
  // Waist belt
  const belt = makeSketchPart(shared, new THREE.TorusGeometry(0.185 * scale, 0.022 * scale, 6, 16), {
    color: "#2e2824",
    wash: 0.94,
  });
  belt.rotation.x = Math.PI * 0.5;
  belt.position.y = 0.78 * scale;

  // Articulated shoulders, bent wool sleeves & warm hands
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.24 * scale, 1.08 * scale, 0);
    arm.rotation.set(-0.22, 0, side * 0.14);
    const upper = makeSketchPart(shared, new THREE.CapsuleGeometry(0.055 * scale, 0.24 * scale, 5, 8), {
      color: coatColor,
      wash: 0.9,
    });
    upper.position.y = -0.14 * scale;
    const fore = makeSketchPart(shared, new THREE.CapsuleGeometry(0.048 * scale, 0.2 * scale, 5, 8), {
      color: coatColor,
      wash: 0.9,
    });
    fore.position.set(-side * 0.04 * scale, -0.34 * scale, 0.1 * scale);
    fore.rotation.x = -0.7;
    const hand = makeSketchPart(shared, new THREE.SphereGeometry(0.048 * scale, 8, 8), {
      color: "#ebd9c6",
      wash: 0.88,
    });
    hand.position.set(-side * 0.06 * scale, -0.4 * scale, 0.22 * scale);
    arm.add(upper, fore, hand);
    torso.add(arm);
  }

  // Wrapped knit scarf collar + loose gently swaying tail
  const scarf = makeSketchPart(shared, new THREE.TorusGeometry(0.145 * scale, 0.05 * scale, 7, 14), {
    color: scarfColor,
    wash: 0.92,
  });
  scarf.rotation.x = Math.PI * 0.5;
  scarf.position.y = 1.18 * scale;
  const scarfTail = makeSketchPart(shared, new THREE.BoxGeometry(0.09 * scale, 0.34 * scale, 0.03 * scale), {
    color: scarfColor,
    wash: 0.92,
  });
  scarfTail.name = "scarfTail";
  scarfTail.position.set(0.1 * scale, 1.0 * scale, 0.16 * scale);
  scarfTail.rotation.z = -0.15;

  // Neck, sculpted head, nose silhouette, warm cheeks & cozy coastal hair/bun
  const headGroup = new THREE.Group();
  headGroup.name = "head";
  headGroup.position.y = 1.24 * scale;
  const neck = makeSketchPart(shared, new THREE.CylinderGeometry(0.062 * scale, 0.072 * scale, 0.1 * scale, 8), {
    color: "#ebd9c6",
    wash: 0.88,
  });
  const head = makeSketchPart(shared, new THREE.SphereGeometry(0.155 * scale, 14, 12), {
    color: "#f2e4d2",
    wash: 0.88,
  });
  head.scale.set(0.95, 1.08, 1.0);
  head.position.y = 0.16 * scale;
  const nose = makeSketchPart(shared, new THREE.ConeGeometry(0.025 * scale, 0.06 * scale, 6), {
    color: "#e6d2bc",
    wash: 0.9,
    noEdge: true,
  });
  nose.rotation.x = Math.PI * 0.5;
  nose.position.set(0, 0.15 * scale, 0.15 * scale);
  const hair = makeSketchPart(shared, new THREE.SphereGeometry(0.165 * scale, 12, 10), {
    color: "#2b2a2c",
    wash: 0.94,
  });
  hair.scale.set(1.02, 0.86, 1.04);
  hair.position.set(0, 0.21 * scale, -0.03 * scale);
  const bun = makeSketchPart(shared, new THREE.SphereGeometry(0.072 * scale, 9, 8), {
    color: "#2b2a2c",
    wash: 0.94,
  });
  bun.position.set(0, 0.22 * scale, -0.17 * scale);
  headGroup.add(neck, head, nose, hair, bun);

  torso.add(coat, belt, scarf, scarfTail, headGroup);
  g.add(torso);
  return g;
}

/** Gently animates a stylized townsfolk figure (breathing, scarf sway, quiet look toward player). */
export function animateTownsfolk(fig: THREE.Group, time: number, phase = 0, reducedMotion = false): void {
  const m = reducedMotion ? 0.15 : 1.0;
  const torso = fig.getObjectByName("torso");
  if (torso) {
    torso.scale.y = 1 + Math.sin(time * 1.8 + phase) * 0.015 * m;
    torso.rotation.z = Math.sin(time * 0.9 + phase) * 0.016 * m;
  }
  const head = fig.getObjectByName("head");
  if (head) {
    head.rotation.y = Math.sin(time * 0.65 + phase) * 0.12 * m;
    head.rotation.x = Math.sin(time * 1.1 + phase) * 0.04 * m;
  }
  const scarf = fig.getObjectByName("scarfTail");
  if (scarf) {
    scarf.rotation.x = 0.08 + Math.sin(time * 2.2 + phase) * 0.12 * m;
  }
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
    const cloth = makeSketchPart(shared, new THREE.PlaneGeometry(0.4, 0.52), {
      color: colors[i % colors.length]!,
      wash: 0.85,
      doubleSide: true,
    });
    cloth.name = `cloth_${i}`;
    cloth.position.set(x, y - sag - 0.26, z);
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
  const basePts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(0.48, 0),
    new THREE.Vector2(0.42, 0.14),
    new THREE.Vector2(0.32, 0.26),
    new THREE.Vector2(0.28, 0.82),
    new THREE.Vector2(0.38, 0.9),
    new THREE.Vector2(0, 0.92),
  ];
  const base = makeSketchPart(shared, new THREE.LatheGeometry(basePts, 10), {
    color: "#ddd4c4",
    wash: 0.84,
  });
  const lantern = makeLantern3D(shared, accent, 0.96);
  lantern.position.y = 1.12;
  const sign = makePaperSignMesh(`${icon} ${label}`, {
    width: 1.48,
    height: 0.44,
    accent,
  });
  sign.position.set(0, 1.56, 0);
  g.add(base, lantern, sign);
  tagInteractable(g, meta);
  return g;
}
