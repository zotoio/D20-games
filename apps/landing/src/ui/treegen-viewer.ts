import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";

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

interface LodFile {
  levels: Array<{ level: number; triangles: number; file: string }>;
}

const SPECIES: readonly TreeGenSpecies[] = [
  { id: "aegis-coconut-palm", label: "Aegis coconut palm", wind: true },
  { id: "highland-western-gorse", label: "Highland gorse", wind: true },
  { id: "highland-granite-boulder", label: "Granite boulder", wind: false },
];

function assetUrl(path: string): string {
  return new URL(path, document.baseURI).href;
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
  renderer.toneMappingExposure = 1.28;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141820);
  const fog = new THREE.Fog(0x141820, 18, 42);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 80);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = !reduced;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 0.4;
  controls.maxDistance = 28;
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  scene.add(new THREE.HemisphereLight(0xe7f0ff, 0x4a4034, 1.45));
  const key = new THREE.DirectionalLight(0xfff1d6, 2.8);
  key.position.set(4.5, 8, 3.2);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xc5d7e4, 1.05);
  fill.position.set(-5, 3.2, 2.4);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(8, 48),
    new THREE.MeshStandardMaterial({ color: 0x1c211c, roughness: 0.95, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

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
    ground.scale.setScalar(Math.max(1, radius * 0.7));
    ground.position.y = box.min.y;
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
    const species = SPECIES.find((item) => item.id === speciesId) ?? SPECIES[0]!;
    const lodUrl = assetUrl(`./demos/treegen/${species.id}/lod.json`);
    const lodJson = (await fetch(lodUrl).then((response) => response.json())) as LodFile;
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
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const attribute = windAttribute(mesh.geometry);
        for (const material of materials) {
          if (!material) continue;
          const std = material as THREE.MeshStandardMaterial;
          if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
          if (species.wind && attribute && !reduced) attachWind(std, attribute, height, clock);
          std.side = THREE.DoubleSide;
        }
      });
      cache.set(keyName, root);
    }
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
      renderer.dispose();
    },
  };
}

