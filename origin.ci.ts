import { origin } from "@origin/ci";

const setup = ["corepack enable", "pnpm install --frozen-lockfile"];
const base = { image: "node:22", egress: { allow: ["registry.npmjs.org"] }, timeout: "15m" };

// `pnpm qa` is not here: it needs a browser, and plays for over ten minutes without a GPU.
origin({
  on: { pull_request: true, push: { branches: ["main"] } },
  jobs: {
    check: { ...base, steps: [...setup, "pnpm lint", "pnpm typecheck", "pnpm test", "pnpm build"] },
    template: {
      ...base,
      steps: [...setup, "pnpm new-game ci-trial", "pnpm --filter ci-trial typecheck", "pnpm --filter ci-trial test", "pnpm --filter ci-trial build"],
    },
  },
});
