import type { Camera, Scene, WebGLRenderer } from "three";

/** Compile every material the current scene will draw, so the first play frames do not hitch on shader compiles. */
export async function warmupRenderer(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
  const compileAsync = (
    renderer as WebGLRenderer & {
      compileAsync?: (scene: Scene, camera: Camera) => Promise<unknown>;
    }
  ).compileAsync;
  if (typeof compileAsync === "function") {
    await compileAsync.call(renderer, scene, camera);
    return;
  }
  renderer.compile(scene, camera);
}
