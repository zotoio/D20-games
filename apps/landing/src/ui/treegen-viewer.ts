import * as THREE from "three";
import { z } from "zod";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { Sky } from "three/addons/objects/Sky.js";

export interface TreeGenSpecies {
  id: string;
  label: string;
  wind: boolean;
}

export interface TreeGenViewer {
  setSpecies: (id: string) => Promise<void>;
  setLod: (level: number) => Promise<void>;
  setWireframe: (on: boolean) => void;
  setActive: (on: boolean) => void;
  dispose: () => void;
}

const LodFileSchema = z
  .object({
    levels: z
      .array(
        z
          .object({
            level: z.number().int().min(0).max(8),
            triangles: z.number().int().nonnegative(),
            file: z.string().regex(/^[A-Za-z0-9._-]+\.glb$/),
          })
          .passthrough(),
      )
      .min(1),
  })
  .passthrough();

const SPECIES: readonly TreeGenSpecies[] = [
  { id: "aegis-coconut-palm", label: "Aegis coconut palm", wind: true },
  { id: "highland-western-gorse", label: "Highland gorse", wind: true },
  { id: "highland-granite-boulder", label: "Granite boulder", wind: false },
];

function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href;
}

function canvasTexture(draw: (ctx: CanvasRenderingContext2D, size: number) => void): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  draw(ctx, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function groundMap(): THREE.CanvasTexture {
  return canvasTexture((ctx, size) => {
    ctx.fillStyle = "#6d7a45";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 4200; i++) {
      const x = Math.random() * size;
      const y = Math.random() * size;
      const blade = 4 + Math.random() * 10;
      ctx.strokeStyle = Math.random() > 0.45 ? "rgba(92, 112, 48, 0.55)" : "rgba(168, 150, 86, 0.4)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (Math.random() - 0.5) * 3, y - blade);
      ctx.stroke();
    }
    for (let i = 0; i < 1800; i++) {
      ctx.fillStyle = Math.random() > 0.5 ? "rgba(196, 168, 104, 0.28)" : "rgba(74, 86, 42, 0.3)";
      ctx.fillRect(Math.random() * size, Math.random() * size, 2, 2);
    }
  });
}

function groundFade(): THREE.CanvasTexture {
  const texture = canvasTexture((ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size * 0.5);
    gradient.addColorStop(0, "#ffffff");
    gradient.addColorStop(0.72, "#c8c8c8");
    gradient.addColorStop(1, "#000000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
  texture.colorSpace = THREE.NoColorSpace;
  return texture;
}

function contactShadow(): THREE.CanvasTexture {
  const texture = canvasTexture((ctx, size) => {
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.48);
    gradient.addColorStop(0, "rgba(18, 22, 12, 0.85)");
    gradient.addColorStop(0.45, "rgba(18, 22, 12, 0.28)");
    gradient.addColorStop(1, "rgba(18, 22, 12, 0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
  return texture;
}

function windAttribute(geometry: THREE.BufferGeometry): string | null {
  if (geometry.getAttribute("_WIND")) return "_WIND";
  if (geometry.getAttribute("_wind")) return "_wind";
  return null;
}

function attachWind(material: THREE.Material, attribute: string, height: number, clock: { value: number }): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.tgTime = clock;
    shader.uniforms.tgHeight = { value: height };
    shader.vertexShader = `
      uniform float tgTime;
      uniform float tgHeight;
      attribute vec4 ${attribute};
      ${shader.vertexShader}
    `.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float tgWeight = clamp(transformed.y / max(0.001, tgHeight), 0.0, 1.0);
      float tgGust = sin(tgTime * 1.72 + transformed.x * 0.35 + transformed.z * 0.22);
      float tgSway = tgWeight * tgWeight * min(1.0, tgHeight * 0.55);
      transformed.x += tgSway * (0.084 + 0.112 * tgGust);
      transformed.z += tgSway * (0.04 + 0.05 * sin(tgTime * 1.37 + transformed.y));
      vec4 tgLeaf = ${attribute};
      float tgPhase = 6.283185 * tgLeaf.y;
      float tgRate = 8.0 + tgLeaf.z * 7.0;
      float tgT = tgTime * tgRate + tgPhase;
      float tgTip = tgLeaf.x * tgLeaf.x * tgLeaf.w * (0.055 + 0.13 * tgLeaf.z);
      transformed += tgTip * (0.78 + 0.27 * tgGust) * (normal * sin(tgT) + vec3(0.48, 0.16, 0.12) * cos(tgT));
      `,
    );
  };
  material.customProgramCacheKey = () => `treegen-wind-${attribute}`;
  material.needsUpdate = true;
}

function triangleCount(root: THREE.Object3D): number {
  let tris = 0;
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry) return;
    const index = mesh.geometry.getIndex();
    const position = mesh.geometry.getAttribute("position");
    tris += index ? index.count / 3 : position ? position.count / 3 : 0;
  });
  return Math.round(tris);
}

function setWireframe(root: THREE.Object3D, on: boolean): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material && "wireframe" in material) (material as THREE.MeshStandardMaterial).wireframe = on;
    }
  });
}

export async function createTreeGenViewer(
  canvas: HTMLCanvasElement,
  onTris: (count: number) => void,
): Promise<TreeGenViewer> {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const sky = new Sky();
  sky.scale.setScalar(450);
  const sun = new THREE.Vector3().setFromSphericalCoords(
    1,
    THREE.MathUtils.degToRad(78),
    THREE.MathUtils.degToRad(148),
  );
  sky.material.uniforms.sunPosition.value.copy(sun);
  sky.material.uniforms.turbidity.value = 7.5;
  sky.material.uniforms.rayleigh.value = 1.6;
  sky.material.uniforms.mieCoefficient.value = 0.004;
  sky.material.uniforms.mieDirectionalG.value = 0.82;
  const skyScene = new THREE.Scene();
  skyScene.add(sky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(skyScene).texture;
  scene.environmentIntensity = 0.85;
  scene.add(sky);
  const fog = new THREE.Fog(0xd7c4a4, 22, 58);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduced;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 0.4;
  controls.maxDistance = 28;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.75;
  controls.addEventListener("start", () => {
    controls.autoRotate = false;
  });

  scene.add(new THREE.HemisphereLight(0xffe2b8, 0x3d4a28, 0.55));
  const key = new THREE.DirectionalLight(0xffd7a1, 3.4);
  key.position.copy(sun).multiplyScalar(12);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 40;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -8;
  key.shadow.bias = -0.0008;
  key.shadow.radius = 3;
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb9d4ea, 0.55);
  fill.position.set(-6, 4, -2);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9, 72),
    new THREE.MeshStandardMaterial({
      map: groundMap(),
      alphaMap: groundFade(),
      transparent: true,
      roughness: 0.92,
      metalness: 0,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 48),
    new THREE.MeshBasicMaterial({
      map: contactShadow(),
      transparent: true,
      depthWrite: false,
      opacity: 0.72,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.012;
  scene.add(contact);

  const draco = new DRACOLoader();
  draco.setDecoderPath(assetUrl("./demos/decoders/draco/"));
  const ktx2 = new KTX2Loader();
  ktx2.setTranscoderPath(assetUrl("./demos/decoders/basis/"));
  ktx2.detectSupport(renderer);
  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setKTX2Loader(ktx2);

  const clock = { value: 0 };
  const cache = new Map<string, THREE.Object3D>();
  let current: THREE.Object3D | null = null;
  let speciesId = SPECIES[0]!.id;
  let lod = 0;
  let wireframe = false;
  let active = true;
  let frame = 0;
  let last = performance.now();
  let disposed = false;
  let framed = false;
  let loadGen = 0;

  const fit = (root: THREE.Object3D): void => {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const radius = Math.max(size.x, size.y, size.z, 0.4);
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const aspect = Math.max(0.45, camera.aspect);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * aspect);
    const distV = (size.y * 0.82) / Math.tan(vFov / 2);
    const distH = (Math.max(size.x, size.z) * 0.78) / Math.tan(hFov / 2);
    const distance = Math.max(distV, distH, radius * 1.35);
    controls.target.set(center.x, center.y + size.y * 0.02, center.z);
    camera.position.set(center.x + distance * 0.36, center.y + size.y * 0.04, center.z + distance * 0.93);
    camera.near = Math.max(0.02, distance / 80);
    camera.far = distance * 16;
    camera.updateProjectionMatrix();
    controls.minDistance = distance * 0.45;
    controls.maxDistance = distance * 2.8;
    const span = Math.max(1.4, radius * 1.15);
    ground.scale.setScalar(span);
    ground.position.y = box.min.y;
    contact.scale.setScalar(Math.max(0.55, radius * 0.28));
    contact.position.y = box.min.y + 0.015;
    fog.near = distance * 1.8;
    fog.far = distance * 3.6;
    controls.update();
    framed = true;
  };

  const resize = (): void => {
    const width = Math.max(1, canvas.clientWidth);
    const height = Math.max(1, canvas.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    if (current && framed) fit(current);
  };

  const show = async (): Promise<void> => {
    const gen = ++loadGen;
    const species = SPECIES.find((item) => item.id === speciesId) ?? SPECIES[0]!;
    const lodUrl = assetUrl(`./demos/treegen/${species.id}/lod.json`);
    const response = await fetch(lodUrl);
    if (!response.ok) throw new Error(`LOD manifest HTTP ${response.status}`);
    const lodJson = LodFileSchema.parse(await response.json());
    const level = lodJson.levels.find((item) => item.level === lod) ?? lodJson.levels[0]!;
    const keyName = `${species.id}:${level.file}`;
    let root = cache.get(keyName);
    if (!root) {
      const gltf = await loader.loadAsync(assetUrl(`./demos/treegen/${species.id}/${level.file}`));
      root = gltf.scene;
      const box = new THREE.Box3().setFromObject(root);
      const height = Math.max(0.2, box.max.y - box.min.y);
      root.traverse((node) => {
        const mesh = node as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const attribute = windAttribute(mesh.geometry);
        const next = materials.map((material) => {
          if (!material) return material;
          const std = material as THREE.MeshStandardMaterial;
          if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
          const leaf = species.wind && Boolean(std.map);
          const lit = leaf
            ? new THREE.MeshPhysicalMaterial({
                map: std.map,
                normalMap: std.normalMap,
                color: std.color,
                roughness: 0.48,
                metalness: 0.02,
                transmission: 0.28,
                thickness: 0.35,
                ior: 1.35,
                attenuationColor: new THREE.Color(0x6f9a3a),
                attenuationDistance: 0.8,
                side: THREE.DoubleSide,
              })
            : std;
          lit.side = THREE.DoubleSide;
          if (species.wind && attribute && !reduced) attachWind(lit, attribute, height, clock);
          return lit;
        });
        mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
      });
      cache.set(keyName, root);
    }
    if (gen !== loadGen) return;
    if (current) scene.remove(current);
    current = root;
    scene.add(root);
    setWireframe(root, wireframe);
    fit(root);
    onTris(triangleCount(root));
  };

  const tick = (now: number): void => {
    if (disposed) return;
    frame = requestAnimationFrame(tick);
    if (!active) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!reduced) clock.value += dt;
    controls.update();
    renderer.render(scene, camera);
  };

  resize();
  await show();
  frame = requestAnimationFrame(tick);
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  return {
    async setSpecies(id: string) {
      speciesId = id;
      await show();
    },
    async setLod(level: number) {
      lod = level;
      await show();
    },
    setWireframe(on: boolean) {
      wireframe = on;
      if (current) setWireframe(current, on);
    },
    setActive(on: boolean) {
      active = on;
      last = performance.now();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      draco.dispose();
      ktx2.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

