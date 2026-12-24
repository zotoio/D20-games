import * as THREE from "three";
import type { Vec3 } from "../../../content/units.ts";
import type { Workshop } from "../workshop.ts";

export type AmmoDisplayFn = (mag: number, maxMag: number, reloading: boolean) => void;

/**
 * Diegetic rear/side ammo readout mounted directly on a first-person weapon.
 * Uses a tiny 128x64 CanvasTexture redrawn only when ammo/reload state changes,
 * and registers all GPU resources with Workshop for clean disposal on island restart.
 */
export function attachAmmoDisplay(w: Workshop, parent: THREE.Object3D, pos: Vec3, rot: Vec3, width = 0.032, height = 0.017, accent = "#5df2e0"): THREE.Object3D {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const tex = w.track(new THREE.CanvasTexture(canvas));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const geo = w.track(new THREE.PlaneGeometry(width, height));
  const mat = w.track(new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  mat.color.multiplyScalar(1.55);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  parent.add(mesh);

  let lastKey = "";
  const update: AmmoDisplayFn = (mag, maxMag, reloading) => {
    const key = `${mag}/${maxMag}/${reloading ? 1 : 0}`;
    if (key === lastKey || !ctx) return;
    lastKey = key;
    const frac = maxMag > 0 ? mag / maxMag : 0;
    const col = reloading ? "#f0c35a" : frac <= 0.2 ? "#ff4b2b" : frac <= 0.45 ? "#f0c35a" : accent;
    ctx.clearRect(0, 0, 128, 64);
    ctx.fillStyle = "rgba(7, 14, 16, 0.88)";
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, 124, 60);
    // Segmented magazine charge pips along the bottom.
    const pips = Math.min(12, Math.max(4, maxMag));
    const lit = reloading ? Math.round(pips * 0.5) : Math.ceil(frac * pips);
    const pw = (112 - (pips - 1) * 3) / pips;
    for (let i = 0; i < pips; i++) {
      ctx.fillStyle = i < lit ? col : "rgba(255,255,255,0.12)";
      ctx.fillRect(8 + i * (pw + 3), 47, pw, 9);
    }
    ctx.fillStyle = col;
    ctx.font = "700 32px monospace";
    ctx.textBaseline = "top";
    ctx.fillText(reloading ? "RLD" : String(mag).padStart(2, "0"), 10, 8);
    ctx.font = "600 13px monospace";
    ctx.fillStyle = "rgba(220, 236, 236, 0.72)";
    ctx.fillText(reloading ? "SYNC" : frac <= 0.2 ? "LOW" : "RDY", 74, 16);
    tex.needsUpdate = true;
  };
  update(12, 12, false);
  mesh.userData.update = update;
  return mesh;
}
