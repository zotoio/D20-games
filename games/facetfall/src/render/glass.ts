import type { QualityBudget } from "@demos/quality";
import * as THREE from "three";

export function richGlass(budget: QualityBudget): boolean {
  return budget.id === "ultra" || budget.id === "high" || budget.id === "medium";
}

/** Cheap fresnel glass for mobile and low tiers. */
export function fakeGlassMaterial(tint = "#cfefff", opacity = 0.14): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTint: { value: new THREE.Color(tint) },
      uOpacity: { value: opacity },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vNormal = normalize(mat3(modelMatrix) * normal);
        vView = normalize(cameraPosition - world.xyz);
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTint;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float fres = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.4);
        vec3 col = mix(uTint * 0.42, vec3(0.86, 0.94, 1.0), fres);
        gl_FragColor = vec4(col, uOpacity + fres * 0.38);
      }
    `,
  });
}

export function cubeGlassMaterial(budget: QualityBudget): THREE.Material {
  if (!richGlass(budget)) return fakeGlassMaterial("#b9e4f6", 0.12);
  return new THREE.MeshPhysicalMaterial({
    color: "#d7f1ff",
    metalness: 0,
    roughness: budget.id === "ultra" ? 0.06 : 0.12,
    transmission: budget.id === "ultra" ? 0.92 : 0.8,
    thickness: 0.38,
    ior: 1.48,
    attenuationColor: new THREE.Color("#7eb6d4"),
    attenuationDistance: 3.6,
    transparent: true,
    opacity: 1,
    clearcoat: 0.7,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.05,
    emissive: "#0b2233",
    emissiveIntensity: 0.03,
    depthWrite: false,
  });
}

export function shardGlassMaterial(budget: QualityBudget, active: boolean): THREE.Material {
  if (!richGlass(budget)) {
    return new THREE.MeshStandardMaterial({
      color: "#d7eef8",
      roughness: 0.28,
      metalness: 0.04,
      transparent: true,
      opacity: active ? 0.78 : 0.64,
      emissive: "#9fd4ee",
      emissiveIntensity: active ? 0.22 : 0.1,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: "#e7f6ff",
    roughness: active ? 0.18 : 0.26,
    metalness: 0.02,
    transmission: active ? 0.48 : 0.4,
    thickness: 0.18,
    ior: 1.44,
    clearcoat: 0.9,
    clearcoatRoughness: 0.12,
    emissive: "#9ec8e8",
    emissiveIntensity: active ? 0.2 : 0.1,
    envMapIntensity: 1.1,
    transparent: true,
  });
}

export function causticTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export function paintCaustics(texture: THREE.CanvasTexture, time: number): void {
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, 256, 256);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 18; i++) {
    const x = 128 + Math.sin(time * 0.35 + i * 0.7) * 70;
    const y = 128 + Math.cos(time * 0.28 + i * 0.9) * 64;
    const r = 18 + (i % 5) * 6;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, "rgba(190, 230, 255, 0.18)");
    g.addColorStop(1, "rgba(190, 230, 255, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  texture.needsUpdate = true;
}
