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

/**
 * Optical outer cube shell tuned to preserve specular bevel highlights and cool glass tint
 * without refractively doubling the square puzzle cells inside.
 */
export function cubeGlassMaterial(budget: QualityBudget): THREE.Material {
  if (!richGlass(budget)) return fakeGlassMaterial("#b9e4f6", 0.12);
  return new THREE.MeshPhysicalMaterial({
    color: "#dff3ff",
    metalness: 0.02,
    roughness: 0.07,
    transmission: 0.24,
    thickness: 0.22,
    ior: 1.32,
    dispersion: 0.12,
    attenuationColor: new THREE.Color("#b7dff0"),
    attenuationDistance: 6.5,
    transparent: true,
    opacity: 0.24,
    clearcoat: 0.92,
    clearcoatRoughness: 0.08,
    envMapIntensity: 0.95,
    specularIntensity: 1,
    emissive: "#0a2030",
    emissiveIntensity: 0.08,
    depthWrite: false,
  });
}

export function shardGlassMaterial(budget: QualityBudget, active: boolean): THREE.Material {
  if (!richGlass(budget)) {
    return new THREE.MeshStandardMaterial({
      color: "#d7eef8",
      roughness: 0.22,
      metalness: 0.08,
      transparent: false,
      emissive: active ? "#4fa8d0" : "#1c384a",
      emissiveIntensity: active ? 0.14 : 0.04,
    });
  }
  return new THREE.MeshPhysicalMaterial({
    color: active ? "#ffffff" : "#e2f2fa",
    roughness: active ? 0.14 : 0.2,
    metalness: 0.06,
    transmission: active ? 0.12 : 0.18,
    thickness: 0.28,
    ior: 1.42,
    dispersion: 0.12,
    attenuationColor: new THREE.Color("#cceaff"),
    attenuationDistance: 1.8,
    clearcoat: 1,
    clearcoatRoughness: 0.09,
    emissive: active ? "#5eb2d6" : "#1d3d52",
    emissiveIntensity: active ? 0.11 : 0.03,
    envMapIntensity: 0.88,
    transparent: false,
    depthWrite: true,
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
