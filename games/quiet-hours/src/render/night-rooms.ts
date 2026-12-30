import * as THREE from "three";
import type { MechanicId } from "../content/index.ts";
import type { CharcoalSharedUniforms } from "./shaders.ts";
import {
  type SketchObjectMeta,
  disposeObjectTree,
  makeLantern3D,
  makeSketchPart,
  makeTeaCup3D,
  setBloomRecursive,
  setDrawProgressRecursive,
  setHoverRecursive,
  tagInteractable,
} from "./sketch-kit.ts";
import type { Chapter3DRig, ChapterSyncContext, ChapterSyncResult } from "./chapters3d.ts";

function isSameMeta(a: SketchObjectMeta | null, b: SketchObjectMeta | undefined): boolean {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.actionId || b.actionId) return a.actionId === b.actionId;
  return a.index === b.index;
}

function roomShell(shared: CharcoalSharedUniforms, floor = "#8a7460"): THREE.Group {
  const g = new THREE.Group();
  const floorMesh = makeSketchPart(shared, new THREE.BoxGeometry(8.4, 0.08, 8.4), { color: floor, wash: 0.86 });
  floorMesh.position.set(0, -0.04, -1.2);
  g.add(floorMesh);
  for (const side of [-1, 1]) {
    const wall = makeSketchPart(shared, new THREE.BoxGeometry(0.18, 3.4, 8.4), { color: "#d8cfc0", wash: 0.74 });
    wall.position.set(side * 4.1, 1.7, -1.2);
    g.add(wall);
  }
  const back = makeSketchPart(shared, new THREE.BoxGeometry(8.4, 3.4, 0.18), { color: "#cfc4b4", wash: 0.72 });
  back.position.set(0, 1.7, -5.3);
  g.add(back);
  return g;
}

function makeWindow(shared: CharcoalSharedUniforms, lit: boolean): THREE.Group {
  const g = new THREE.Group();
  const frame = makeSketchPart(shared, new THREE.BoxGeometry(1.5, 1.7, 0.08), { color: "#4a3d32", wash: 0.9 });
  const pane = makeSketchPart(shared, new THREE.BoxGeometry(1.22, 1.42, 0.04), {
    color: lit ? "#e7c98a" : "#6d7c8c",
    wash: 0.55,
  });
  pane.position.z = 0.04;
  g.add(frame, pane);
  return g;
}

function makeHitProxy(radius: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 20),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.userData.isHitProxy = true;
  return mesh;
}

function wrapRoom(
  id: MechanicId,
  root: THREE.Group,
  interactables: THREE.Object3D[],
  sync: (ctx: ChapterSyncContext) => ChapterSyncResult,
): Chapter3DRig {
  return {
    id,
    root,
    interactables,
    sync(ctx) {
      setDrawProgressRecursive(root, ctx.drawProgress);
      for (const obj of interactables) {
        const meta = obj.userData.sketchInteract as SketchObjectMeta | undefined;
        setHoverRecursive(obj, isSameMeta(ctx.hoveredMeta, meta) ? 1 : 0);
        setBloomRecursive(obj, ctx.completionBloom * (ctx.snapshot.chapterComplete ? 0.7 : 0.15));
      }
      return sync(ctx);
    },
    dispose() {
      disposeObjectTree(root);
    },
  };
}

export function buildUnquietBed(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = roomShell(shared, "#7d6a58");
  const interactables: THREE.Object3D[] = [];
  const bed = makeSketchPart(shared, new THREE.BoxGeometry(2.4, 0.42, 1.5), { color: "#c9b8a4", wash: 0.8 });
  bed.position.set(0, 0.22, 0.6);
  root.add(bed);
  const windowMesh = makeWindow(shared, false);
  windowMesh.position.set(0, 1.7, -5.15);
  tagInteractable(windowMesh, { kind: "action", actionId: "arrive_window", label: "Window" });
  interactables.push(windowMesh);
  root.add(windowMesh);
  const breath = makeSketchPart(shared, new THREE.TorusGeometry(0.28, 0.025, 8, 24), { color: "#d9a24e", wash: 0.4 });
  breath.position.set(0, 1.55, -4.7);
  tagInteractable(breath, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(breath);
  root.add(breath);
  const breathHit = makeHitProxy(0.34);
  breathHit.position.set(0, 1.55, -4.68);
  tagInteractable(breathHit, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(breathHit);
  root.add(breathHit);
  return wrapRoom("unquiet_bed", root, interactables, (ctx) => {
    const arrived = ctx.snapshot.progress > 0.2;
    setBloomRecursive(windowMesh, arrived ? 0.55 : 0.2);
    breath.visible = arrived;
    breathHit.visible = arrived;
    tagInteractable(windowMesh, arrived
      ? { kind: "action", actionId: "breathe", label: "Breathe" }
      : { kind: "action", actionId: "arrive_window", label: "Window" });
    return {
      focusWorldPos: new THREE.Vector3(0, 1.5, -4.6),
      targetHintWorldPos: new THREE.Vector3(0, 1.55, arrived ? -4.7 : -5.0),
    };
  });
}

export function buildCrowdedTable(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = roomShell(shared, "#8f7a62");
  const interactables: THREE.Object3D[] = [];
  const table = makeSketchPart(shared, new THREE.BoxGeometry(2.6, 0.12, 1.4), { color: "#6b5340", wash: 0.88 });
  table.position.set(0, 0.78, -1.4);
  root.add(table);
  const shelf = makeSketchPart(shared, new THREE.BoxGeometry(1.4, 0.08, 0.36), { color: "#5a4638", wash: 0.9 });
  shelf.position.set(2.4, 1.35, -3.6);
  tagInteractable(shelf, { kind: "target", index: 9, simClick: [0.82, 0.34], label: "Shelf" });
  interactables.push(shelf);
  root.add(shelf);
  const lamp = makeLantern3D(shared, "#ffd884", 1.1);
  lamp.position.set(0, 1.55, -1.4);
  root.add(lamp);
  const cups: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const cup = makeTeaCup3D(shared);
    cup.position.set(-0.9 + i * 0.6, 0.9, -1.35);
    tagInteractable(cup, { kind: "action", actionId: `place_${i}`, index: i, label: `Piece ${i + 1}` });
    interactables.push(cup);
    cups.push(cup);
    root.add(cup);
  }
  return wrapRoom("crowded_table", root, interactables, (ctx) => {
    const n = ctx.snapshot.goalCurrent ?? 0;
    setBloomRecursive(lamp, 0.2 + n * 0.18);
    for (let i = 0; i < cups.length; i++) {
      cups[i]!.visible = i >= n;
    }
    const next = Math.min(3, n);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.1, -1.4),
      targetHintWorldPos: cups[next]?.position.clone() ?? new THREE.Vector3(2.4, 1.4, -3.6),
    };
  });
}

export function buildDarkHall(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = roomShell(shared, "#5c5348");
  const interactables: THREE.Object3D[] = [];
  const windows: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const w = makeWindow(shared, false);
    w.position.set(-2.2 + i * 2.2, 1.7, -5.15);
    tagInteractable(w, { kind: "action", actionId: `light_${i}`, index: i, label: `Window ${i + 1}` });
    interactables.push(w);
    windows.push(w);
    root.add(w);
  }
  return wrapRoom("dark_hall", root, interactables, (ctx) => {
    const n = ctx.snapshot.goalCurrent ?? 0;
    for (let i = 0; i < windows.length; i++) {
      setBloomRecursive(windows[i]!, i < n ? 0.85 : 0.08);
    }
    const next = Math.min(2, n);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.6, -4.8),
      targetHintWorldPos: windows[next]!.position.clone(),
    };
  });
}

export function buildStormPane(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = roomShell(shared, "#6a6258");
  const interactables: THREE.Object3D[] = [];
  const pane = makeWindow(shared, false);
  pane.scale.set(1.6, 1.5, 1);
  pane.position.set(0, 1.75, -5.1);
  tagInteractable(pane, { kind: "action", actionId: "breathe", label: "Rain pane" });
  interactables.push(pane);
  root.add(pane);
  const ring = makeSketchPart(shared, new THREE.TorusGeometry(0.34, 0.028, 8, 28), { color: "#d9a24e", wash: 0.35 });
  ring.position.set(0, 1.7, -4.65);
  tagInteractable(ring, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(ring);
  root.add(ring);
  const ringHit = makeHitProxy(0.4);
  ringHit.position.set(0, 1.7, -4.62);
  tagInteractable(ringHit, { kind: "action", actionId: "breathe", label: "Breathe" });
  interactables.push(ringHit);
  root.add(ringHit);
  return wrapRoom("storm_pane", root, interactables, (ctx) => {
    const rain = ctx.snapshot.rainOverride ?? 1;
    setBloomRecursive(pane, 0.15 + (1 - rain) * 0.7);
    return {
      focusWorldPos: new THREE.Vector3(0, 1.7, -4.7),
      targetHintWorldPos: new THREE.Vector3(0, 1.7, -4.65),
    };
  });
}

export function buildOpenDoor(shared: CharcoalSharedUniforms): Chapter3DRig {
  const root = roomShell(shared, "#8a7460");
  const interactables: THREE.Object3D[] = [];
  const door = makeSketchPart(shared, new THREE.BoxGeometry(1.3, 2.4, 0.1), { color: "#c9a36a", wash: 0.5 });
  door.position.set(0.35, 1.2, -5.15);
  door.rotation.y = -0.55;
  tagInteractable(door, { kind: "action", actionId: "walk_out", label: "Open door" });
  interactables.push(door);
  root.add(door);
  const glow = makeLantern3D(shared, "#ffe2a0", 1.8);
  glow.position.set(0, 1.6, -5.6);
  root.add(glow);
  return wrapRoom("open_door", root, interactables, () => ({
    focusWorldPos: new THREE.Vector3(0, 1.5, -5.0),
    targetHintWorldPos: new THREE.Vector3(0, 1.4, -5.1),
  }));
}
