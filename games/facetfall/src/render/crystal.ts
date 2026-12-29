import * as THREE from "three";

/** Bevelled hexagonal crystal facet. The hex face points +Z so a well reads as cut gems, not tiles. */
export function crystalGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const radius = 0.5;
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 6;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1.08,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.16,
    bevelSegments: 6,
  });
  geo.translate(0, 0, -0.54);
  geo.computeVertexNormals();
  return geo;
}

export function crystalCoreGeometry(): THREE.BufferGeometry {
  const geo = crystalGeometry();
  geo.scale(0.38, 0.38, 0.46);
  return geo;
}

export function bevelBarGeometry(): THREE.BufferGeometry {
  return new THREE.BoxGeometry(1.04, 0.048, 0.048);
}
