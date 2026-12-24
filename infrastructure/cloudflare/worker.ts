import { DurableObject, exports } from "cloudflare:workers"
import { googleEnv } from "./google-env"

export class BranchfolkProbe extends DurableObject {
  async fetch(): Promise<Response> {
    const container = this.ctx.container!
    if (!container.running) {
      const env = await googleEnv(this.env).catch(() => null)
      if (!env) return new Response("Container configuration unavailable", { status: 503 })
      // Another request may have started the container during the secret reads.
      if (!container.running) {
        container.start({ image: container.images.base, instance: "lite", enableInternet: false, env })
      }
    }
    await container.setInactivityTimeout(120_000)
    const port = container.getTcpPort(3070)
    // Starting the container and binding the Blood HTTP port are asynchronous.
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        return await port.fetch("http://container/health", { signal: AbortSignal.timeout(1000) })
      } catch {
        if (!container.running) break
        await scheduler.wait(200)
      }
    }
    return new Response("Container unavailable", { status: 503 })
  }
}

export default {
  async fetch(req: Request) {
    if (req.method !== "GET" || new URL(req.url).pathname !== "/health")
      return new Response(null, { status: 404 })
    // Route all health checks to a single named instance per environment.
    return exports.BranchfolkProbe.getByName("smoke").fetch("http://container/health")
  },
}
