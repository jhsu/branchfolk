import { defineWranglerConfig } from "wrangler/experimental-config"

export default defineWranglerConfig({
  assetsDirectory: "./.cloudflare/public",
  build: { command: "node assets.mjs", watchDir: "../../apps/web" },
})
