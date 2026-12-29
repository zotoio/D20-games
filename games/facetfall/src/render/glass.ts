import type { QualityBudget } from "@demos/quality";
import * as THREE from "three";

export function richGlass(budget: QualityBudget): boolean {
  return budget.id !== "low";
}

/** Cheap fresnel glass for the last-resort low tier. */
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
  const ultra = budget.id === "ultra" || budget.id === "high";
  return new THREE.MeshPhysicalMaterial({
    color: "#f4fbff",
    metalness: 0,
    roughness: ultra ? 0.015 : 0.04,
    transmission: 1,
    thickness: ultra ? 0.72 : 0.48,
    ior: 1.52,
    dispersion: ultra ? 0.42 : 0.18,
    attenuationColor: new THREE.Color("#9fd4ee"),
    attenuationDistance: 3.8,
    transparent: false,
    opacity: 1,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.45,
    specularIntensity: 1,
    emissive: "#071820",
    emissiveIntensity: 0.012,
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
    color: active ? "#f7fcff" : "#e7f4fb",
    roughness: active ? 0.03 : 0.06,
    metalness: 0,
    transmission: active ? 0.92 : 0.8,
    thickness: active ? 0.62 : 0.46,
    ior: 1.5,
    dispersion: active ? 0.36 : 0.18,
    attenuationColor: new THREE.Color("#c5ebf8"),
    attenuationDistance: 2.4,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    emissive: "#8ec4e4",
    emissiveIntensity: active ? 0.16 : 0.07,
    envMapIntensity: 1.35,
    transparent: false,
    depthWrite: false,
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
  for (let i = 0; i < 22; i++) {
    const x = 128 + Math.sin(time * 0.42 + i * 0.7) * 78;
    const y = 128 + Math.cos(time * 0.33 + i * 0.9) * 70;
    const r = 22 + (i % 5) * 8;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, "rgba(220, 244, 255, 0.42)");
    g.addColorStop(0.45, "rgba(160, 214, 255, 0.16)");
    g.addColorStop(1, "rgba(190, 230, 255, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  texture.needsUpdate = true;
}
