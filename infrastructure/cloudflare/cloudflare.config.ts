import { bindings, defineConfig, defineContainer, exports } from "cf/config"
import * as entrypoint from "./worker.ts" with { type: "cf-worker" }

// deploy.mjs resolves the exact database it migrated. Offline builds and
// local emulation use only the stable per-environment name.
declare const process: { env: { BRANCHFOLK_D1_ID?: string } }
const storeId = "48f41e28ccbd4527989a3e003f417ad9"

export default defineConfig(({ mode = "production", isPreview }) => {
  if (isPreview || !["production", "staging", "development"].includes(mode))
    throw new Error("Use a named Branchfolk environment")
  const production = mode === "production"
  const dev = mode === "development"
  const name = production ? "branchfolk" : `branchfolk-${mode}`
  const site = dev ? "127.0.0.1:8787" : production ? "branchfolk.com" : "staging.branchfolk.com"
  const container = defineContainer({
    name, schedulingPolicy: "durable-object",
    images: { base: { dockerfile: "./Dockerfile", buildContext: "../.." } },
    ssh: { enabled: false },
  })

  return {
    containers: [container],
    worker: {
      name, compatibilityDate: "2026-06-01", entrypoint,
      assets: { runWorkerFirst: true, htmlHandling: "none" },
      domains: dev ? [] : [site],
      workersDev: false, previewUrls: false,
      env: {
        ASSETS: bindings.assets(),
        AUTH_LIMIT: bindings.rateLimit({ namespace: production ? "58131" : "58132", simple: {limit:30,period:60} }),
        SITE: bindings.text(site),
        DB: bindings.d1({ name: `${name}-db`, id: dev ? undefined : process.env.BRANCHFOLK_D1_ID }),
        MEDIA: bindings.r2({ name: `${name}-media` }),
        SETUP_CODE: dev ? bindings.text("local-development-only-setup") : bindings.secret(),
        ...(production ? {
          GOOGLE_CLIENT_ID: bindings.secretsStoreSecret({
            storeId, secretName: "BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_ID",
          }),
          GOOGLE_CLIENT_SECRET: bindings.secretsStoreSecret({
            storeId, secretName: "BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_SECRET",
          }),
        } : {}),
      },
      exports: {
        BranchfolkApi: exports.durableObject({ storage: "sqlite", container }),
        // Preserve the pre-D1 production namespace for rollback.
        ...(production ? { BranchfolkStorage: exports.durableObject({ storage: "sqlite" }) } : {}),
      },
    },
  }
})
