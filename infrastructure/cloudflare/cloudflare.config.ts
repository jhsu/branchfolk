import { bindings, defineConfig, defineContainer, exports } from "cf/config"
import * as entrypoint from "./worker.ts" with { type: "cf-worker" }

const storeId = "48f41e28ccbd4527989a3e003f417ad9"

export default defineConfig(({ mode, isPreview }) => {
  if (mode && !["production", "staging", "development"].includes(mode)) {
    throw new Error(`Unknown Branchfolk mode: ${mode}`)
  }
  const name = mode === "staging" || mode === "development" ? `branchfolk-${mode}` : "branchfolk"
  const production = name === "branchfolk" && !isPreview
  const container = defineContainer({
    name,
    schedulingPolicy: "durable-object",
    images: { base: { dockerfile: "./Dockerfile", buildContext: "../.." } },
    ssh: { enabled: false },
  })

  return {
    containers: [container],
    worker: {
      name,
      compatibilityDate: "2026-06-01",
      entrypoint,
      env: production ? {
        GOOGLE_CLIENT_ID: bindings.secretsStoreSecret({
          storeId, secretName: "BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_ID",
        }),
        GOOGLE_CLIENT_SECRET: bindings.secretsStoreSecret({
          storeId, secretName: "BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_SECRET",
        }),
      } : {},
      exports: {
        BranchfolkProbe: exports.durableObject({ storage: "sqlite", container }),
      },
    },
  }
})
