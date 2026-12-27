import {expect} from "bun:test"
import {mkdtemp, rm} from "node:fs/promises"
import {tmpdir} from "node:os"
import {join} from "node:path"

export async function fixture(publicOrigin?:string) {
  const root = await mkdtemp(join(tmpdir(),"family-server-"))
  const port = String(31000 + Math.floor(Math.random()*20000))
  const origin = "http://127.0.0.1:" + port
  const code = crypto.randomUUID()
  const launch = async () => {
    const child = Bun.spawn(["dist/family-server"], {
      env:{...process.env,FAMILY_PUBLIC_ORIGIN:publicOrigin,R2_ACCOUNT_ID:undefined,R2_BUCKET:undefined,R2_ACCESS_KEY_ID:undefined,R2_SECRET_ACCESS_KEY:undefined,FAMILY_REQUIRE_R2:undefined,...(publicOrigin?{R2_ACCOUNT_ID:"a".repeat(32),R2_BUCKET:"test",R2_ACCESS_KEY_ID:"test",R2_SECRET_ACCESS_KEY:"test"}:{}),PORT:port,FAMILY_DATA:root,FAMILY_SETUP_CODE:code},
      stderr:"pipe"
    })
    const log = child.stderr.getReader()
    const msg=await log.read()
    expect(new TextDecoder().decode(msg.value)).toContain(publicOrigin ?? origin)
    return child
  }
  let server = await launch()
  function client() {
    let cookie=""
    return async (path:string, data?:unknown, extra:Record<string,string>={}) => {
      const file = data instanceof Blob
      const res=await fetch(origin+"/api/"+path,{
        method:data===undefined?"GET":"POST",
        headers:{origin,cookie,...(file?{"X-Filename":"Family.ged"}:{"Content-Type":"application/json"}),...extra},
        body:file?data:JSON.stringify(data)
      })
      cookie=res.headers.get("set-cookie")?.split(";")[0] || cookie
      const text=await res.text()
      return {status:res.status, data:res.headers.get("content-type")?.includes("application/json") ? JSON.parse(text) : text}
    }
  }
  return {client,origin,root,code,
    restart:async()=>{server.kill();await server.exited;server=await launch()},
    close:async()=>{server.kill();await server.exited;await rm(root,{recursive:true,force:true})}}
}
