import { el } from "../dom.ts";
import { button } from "../widgets.ts";
import type { Context, View } from "./view.ts";

const NAME_KEY = "isle-of-aegis.name";

export function multiplayerScreen({ app: a, seed }: Context): View {
  let stored = "";
  try {
    stored = localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    // Blocked storage only means the name is not remembered.
  }
  const name = el("input", { type: "text", id: "name", value: stored || `Drifter ${Math.floor(Math.random() * 90 + 10)}`, maxLength: 16, required: true, autocomplete: "off" });
  const room = el("input", { type: "text", id: "room", value: new URLSearchParams(location.search).get("room")?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) || "AEGIS", maxLength: 8, minLength: 3, pattern: "[A-Za-z0-9]{3,8}", required: true, autocomplete: "off", spellcheck: false });
  const pvp = el("input", { type: "checkbox", id: "pvp" });
  const chaos = el("input", { type: "checkbox", id: "mchaos", checked: true });
  const error = el("p", { class: "hint warn", role: "alert", hidden: true });
  const solo = el("button", { type: "button", class: "btn", hidden: true, on: { click: () => a.newIsland(seed, "skirmish", true) } }, el("span", {}, "Play solo"));
  const go = el("button", { type: "submit", class: "btn main" }, el("span", {}, "Join room"));
  const root = el(
    "form",
    {
      class: "panel narrow",
      on: {
        submit: async (e: Event) => {
          e.preventDefault();
          const clean = name.value.replace(/[^\p{L}\p{N} _.-]/gu, "").trim().slice(0, 16) || "Drifter";
          try {
            localStorage.setItem(NAME_KEY, clean);
          } catch {
            // See above.
          }
          go.disabled = true;
          error.hidden = true;
          const fail = await a.multiplayer({ name: clean, room: room.value.toUpperCase(), seed, pvp: pvp.checked, chaos: chaos.checked });
          go.disabled = false;
          if (fail) {
            error.textContent = `${fail} You can still play solo with Chaos Bots.`;
            error.hidden = false;
            solo.hidden = false;
          }
        },
      },
    },
    el("h2", {}, "Multiplayer"),
    el("label", { for: "name" }, "Your name"),
    name,
    el("label", { for: "room" }, "Room code"),
    room,
    el("p", { class: "hint" }, "Everyone with the same code shares one island. The first player in picks the island and the rules."),
    el("label", { class: "check" }, pvp, el("span", {}, "Player versus player", el("small", {}, "Off means co-op. Relays count for everyone either way"))),
    el("label", { class: "check" }, chaos, el("span", {}, "Chaos Bots")),
    error,
    el("div", { class: "line end" }, button("Back", () => a.back()), solo, go),
  );
  return { root };
}
