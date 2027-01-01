import { el } from "@demos/showcase-ui";

const SPECIES = [
  { id: "aegis-coconut-palm", label: "Aegis coconut palm" },
  { id: "highland-western-gorse", label: "Highland gorse" },
  { id: "highland-granite-boulder", label: "Granite boulder" },
] as const;

export function buildTreeGenSection(): HTMLElement {
  const speciesButtons = SPECIES.map((species, index) =>
    el(
      "button",
      {
        type: "button",
        class: index === 0 ? "treegen-species is-active" : "treegen-species",
        "data-species": species.id,
        "aria-pressed": index === 0 ? "true" : "false",
      },
      species.label,
    ),
  );

  return el(
    "section",
    { class: "section section-alt", id: "treegen" },
    el(
      "div",
      { class: "container" },
      el(
        "div",
        { class: "section-head" },
        el("p", { class: "section-kicker" }, "TREEGEN · RECIPE TO GLB"),
        el("h2", { class: "section-title" }, "Palms, gorse and granite, grown from a recipe"),
        el(
          "p",
          { class: "section-desc" },
          "TreeGen turns a short species recipe into a game mesh: trunk, leaves, LODs, then a Draco and KTX2 GLB. Drag to orbit. The palm and the gorse carry a wind attribute, so the crown moves.",
        ),
      ),
      el(
        "div",
        { class: "treegen-stage", "data-treegen-stage": "" },
        el("img", {
          class: "treegen-poster",
          src: "./demos/treegen/aegis-coconut-palm/poster.jpg",
          alt: "Aegis coconut palm, a TreeGen sample",
          width: "720",
          height: "720",
        }),
        el("canvas", { class: "treegen-canvas", "aria-label": "Interactive TreeGen viewer" }),
        el(
          "button",
          { type: "button", class: "treegen-start" },
          "Open the viewer",
        ),
        el("p", { class: "treegen-status", "data-treegen-status": "" }, "Poster only until this stage is on screen."),
      ),
      el(
        "div",
        { class: "treegen-controls" },
        el("div", { class: "treegen-species-row", role: "group", "aria-label": "Species" }, ...speciesButtons),
        el(
          "label",
          { class: "treegen-lod" },
          el("span", {}, "Level of detail"),
          el("input", {
            type: "range",
            min: "0",
            max: "2",
            step: "1",
            value: "0",
            "data-treegen-lod": "",
            "aria-valuetext": "LOD 0",
          }),
          el("output", { class: "treegen-tris", "data-treegen-tris": "" }, "Triangles load with the mesh"),
        ),
        el(
          "label",
          { class: "treegen-wire" },
          el("input", { type: "checkbox", "data-treegen-wire": "" }),
          el("span", {}, "Wireframe"),
        ),
      ),
      el(
        "p",
        { class: "treegen-caption" },
        "Recipe JSON becomes a TreeGen mesh and three LODs, then a Draco geometry and KTX2 texture GLB. This page loads that compressed file only after the stage is visible or opened.",
      ),
    ),
  );
}

export function mountTreeGenDemo(root: ParentNode): void {
  const stage = root.querySelector<HTMLElement>("[data-treegen-stage]");
  if (!stage) return;
  const canvas = stage.querySelector<HTMLCanvasElement>(".treegen-canvas");
  const poster = stage.querySelector<HTMLImageElement>(".treegen-poster");
  const start = stage.querySelector<HTMLButtonElement>(".treegen-start");
  const status = stage.querySelector<HTMLElement>("[data-treegen-status]");
  const tris = root.querySelector<HTMLElement>("[data-treegen-tris]");
  const lod = root.querySelector<HTMLInputElement>("[data-treegen-lod]");
  const wire = root.querySelector<HTMLInputElement>("[data-treegen-wire]");
  if (!canvas || !poster || !start || !status || !tris || !lod || !wire) return;

  let viewer: Awaited<ReturnType<typeof import("./treegen-viewer.ts").createTreeGenViewer>> | null = null;
  let loading: Promise<void> | null = null;
  let visible = false;

  const setStatus = (text: string): void => {
    status.textContent = text;
  };

  const startViewer = (): Promise<void> => {
    if (viewer) return Promise.resolve();
    if (loading) return loading;
    loading = (async () => {
      setStatus("Loading the compressed TreeGen mesh…");
      const mod = await import("./treegen-viewer.ts");
      viewer = await mod.createTreeGenViewer(canvas, (count) => {
        tris.textContent = `${count.toLocaleString("en-AU")} triangles`;
      });
      stage.classList.add("is-live");
      start.hidden = true;
      setStatus("Drag to orbit. Pinch or scroll to zoom.");
      viewer.setActive(visible || document.visibilityState === "visible");
    })().catch((err: unknown) => {
      loading = null;
      const message = err instanceof Error ? err.message : "Viewer failed";
      setStatus(message);
    });
    return loading;
  };

  start.addEventListener("click", () => {
    void startViewer();
  });

  for (const button of root.querySelectorAll<HTMLButtonElement>(".treegen-species")) {
    button.addEventListener("click", () => {
      const id = button.dataset.species;
      if (!id) return;
      for (const other of root.querySelectorAll<HTMLButtonElement>(".treegen-species")) {
        const on = other === button;
        other.classList.toggle("is-active", on);
        other.setAttribute("aria-pressed", on ? "true" : "false");
      }
      poster.src = `./demos/treegen/${id}/poster.jpg`;
      poster.alt = `${button.textContent ?? "TreeGen sample"}`;
      void startViewer().then(() => viewer?.setSpecies(id));
    });
  }

  lod.addEventListener("input", () => {
    const level = Number(lod.value);
    lod.setAttribute("aria-valuetext", `LOD ${level}`);
    void startViewer().then(() => viewer?.setLod(level));
  });

  wire.addEventListener("change", () => {
    void startViewer().then(() => viewer?.setWireframe(wire.checked));
  });

  const observer = new IntersectionObserver(
    (entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) void startViewer();
      viewer?.setActive(visible);
      if (!visible && viewer) setStatus("Paused while off screen.");
      else if (visible && viewer) setStatus("Drag to orbit. Pinch or scroll to zoom.");
    },
    { rootMargin: "80px 0px", threshold: 0.15 },
  );
  observer.observe(stage);
}
