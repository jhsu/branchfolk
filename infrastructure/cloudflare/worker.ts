import {Container, getContainer} from "@cloudflare/containers"

export class FamilyProbe extends Container {
  defaultPort = 3070
  sleepAfter = "2m"
}

export default {
  async fetch(req: Request, env: { PROBE: DurableObjectNamespace<FamilyProbe> }) {
    if (req.method !== "GET" || new URL(req.url).pathname !== "/health")
      return new Response(null, {status:404})
    return getContainer(env.PROBE,"smoke").fetch("http://container/health")
  }
}
