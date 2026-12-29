import { DurableObject, WorkerEntrypoint, exports } from "cloudflare:workers"
import { googleEnv } from "./google-env"

import { d1Request } from "./d1"

// Keep the old namespace intact without exposing its database to requests.
export class BranchfolkStorage extends DurableObject {}

// Registered only on the container's outbound network. No public request
// path or caller-supplied origin is ever routed to this entrypoint.
export class PrivateStorage extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    const { hostname, pathname } = new URL(request.url)
    if (hostname !== "storage.internal") return new Response(null, { status: 403 })
    if (pathname.startsWith("/d1/")) {
      return d1Request(this.env.DB,request,this.env.SITE === "127.0.0.1:8787")
    }
    if (!/^\/attachments\/[a-f0-9]{64}$/.test(pathname)) return new Response(null, { status: 404 })
    const key = pathname.slice(1)
    const media = this.env.MEDIA
    switch (request.method) {
      case "GET": {
        const object = await media.get(key)
        return object ? new Response(object.body) : new Response(null, { status: 404 })
      }
      case "PUT":
        if (!request.body) return new Response(null, { status: 400 })
        await media.put(key, request.body)
        return new Response(null)
      case "DELETE":
        await media.delete(key)
        return new Response(null)
      default: return new Response(null, { status: 405 })
    }
  }
}

export class BranchfolkApi extends DurableObject<Env> {
  private starting?: Promise<void>

  private async ready() {
    const container = this.ctx.container!
    if (!container.running) {
      const google = await googleEnv(this.env)
      const code = this.env.SETUP_CODE
      if (code.length < 20 || (this.env.SITE === "branchfolk.com" && !google.GOOGLE_CLIENT_SECRET))
        throw Error("Missing deployment secrets")
      await container.interceptOutboundHttp("storage.internal", exports.PrivateStorage({props:{}}))
      container.start({
        image: container.images.base, instance: "standard-1",
        enableInternet: Boolean(google.GOOGLE_CLIENT_SECRET),
        env: {
          ...google,
          FAMILY_SETUP_CODE: code,
          FAMILY_PUBLIC_ORIGIN: this.env.SITE === "127.0.0.1:8787" ? "" : `https://${this.env.SITE}`,
        },
      })
    }
    await container.setInactivityTimeout(300_000)
    const port = container.getTcpPort(3070)
    for (let attempt=0; attempt<150; attempt++) {
      try {
        const res = await port.fetch("http://container/health", {signal: AbortSignal.timeout(1000)})
        await res.body?.cancel()
        if (res.ok) return
      } catch {
        if (!container.running) break
      }
      await scheduler.wait(200)
    }
    throw Error("Container unavailable")
  }

  async fetch(req: Request): Promise<Response> {
    // Only probe readiness. Never replay a user request after an ambiguous write.
    const container = this.ctx.container!
    if (!container.running || this.starting) {
      this.starting ??= this.ready().finally(() => { this.starting = undefined })
      await this.starting
    }
    const url = new URL(req.url)
    url.protocol = "http:"
    const headers = new Headers(req.headers)
    headers.set("Host", this.env.SITE)
    return container.getTcpPort(3070).fetch(url.toString(), {
      method: req.method, headers, body: req.body, redirect: "manual",
    })
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url)
    const local = env.SITE === "127.0.0.1:8787"
    if (url.host !== env.SITE || (!local && url.protocol !== "https:"))
      return new Response(null, { status: 403 })
    if (req.method !== "GET" && req.method !== "POST") return new Response(null,{status:405})
    if (req.method === "POST" && req.headers.get("Origin") !== url.origin)
      return new Response(null, { status: 403 })
    if (Number(req.headers.get("content-length")) > 33554432) return new Response(null,{status:413})
    if (req.method === "GET" && !url.pathname.startsWith("/api/") && url.pathname !== "/health") {
      const asset = new URL(req.url)
      if (asset.pathname === "/" || asset.pathname === "/oauth/google/callback") asset.pathname = "/index.html"
      asset.search = ""
      const file = await env.ASSETS.fetch(asset.toString())
      const result = new Response(file.body,file)
      result.headers.set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:; object-src 'none'; frame-src 'self' blob:; connect-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'")
      result.headers.set("Referrer-Policy","no-referrer")
      result.headers.set("X-Content-Type-Options","nosniff")
      if (asset.pathname === "/index.html") result.headers.set("Cache-Control","no-store")
      if (!local) result.headers.set("Strict-Transport-Security","max-age=31536000")
      return result
    }
    if (!url.pathname.startsWith("/api/") && url.pathname !== "/health") return new Response(null,{status:404})
    if (req.method === "POST" && /^\/api\/(login|register|google\/start|google\/finish|exchange)$/.test(url.pathname)) {
      const key = req.headers.get("CF-Connecting-IP") ?? "local"
      if (!(await env.AUTH_LIMIT.limit({key})).success) return new Response("Try again later.",{status:429})
    }
    try {
      const response = await exports.BranchfolkApi.getByName("api-d1").fetch(req)
      const result = new Response(response.body, response)
      result.headers.set("X-Content-Type-Options","nosniff")
      result.headers.set("Referrer-Policy","no-referrer")
      if (!local) result.headers.set("Strict-Transport-Security","max-age=31536000")
      return result
    } catch (err) {
      if (local) console.error(err)
      return new Response("Branchfolk unavailable", {status:503,headers:{"Cache-Control":"no-store"}})
    }
  },
}
