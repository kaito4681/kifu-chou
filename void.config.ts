import { defineConfig } from "void/config";

export default defineConfig({
  routing: {
    typedRoutes: true,
  },
  worker: {
    compatibility_date: "2026-12-01",
  },
  // Deploys to the existing `kifu-hozon` Worker (previously deployed with
  // wrangler). The account comes from CLOUDFLARE_ACCOUNT_ID, so it is not
  // pinned here.
  cloudflare: {
    name: "kifu-hozon",
    workers_dev: true,
    observability: {
      enabled: true,
    },
  },
});
