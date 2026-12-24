import { Miniflare, convertV4MiniflareOptions } from "miniflare"
import { stripTypeScriptTypes } from "node:module"
import { readFileSync } from "node:fs"
import assert from "node:assert/strict"

// Only the isolated workerd fixture exposes the private D1 handler directly.
const schema=readFileSync(".cloudflare/d1-schema.ts","utf8")
const source=readFileSync("d1.ts","utf8").replace(/^import .*d1-schema".*/m,"")
const mf = new Miniflare(convertV4MiniflareOptions({
  host:"127.0.0.1",port:0,workers:[{
    name:"database",compatibilityDate:"2026-06-01",modules:true,
    d1Databases:{DB:"branchfolk-test"},
    script:stripTypeScriptTypes(schema+source)+`
      export default { async fetch(req,env){
        try { return await d1Request(env.DB,req,true) }
        catch { return new Response(null,{status:500}) }
      } }
    `,
  }],
}))
async function call(path,body,status=200) {
  const res=await mf.dispatchFetch("http://test/d1/"+path,body?{method:"POST",body:JSON.stringify(body)}:{})
  assert.equal(res.status,status,path)
  return res.text()
}
try {
  assert.equal(await call("open"),"0")
  const owner=["users","put","u","owner","Name '?",1,100]
  const tree=["trees","put","t","u","digest","Demo",0,0,1,"{}"]
  const person=["people","put","p","t",0,"@I@",0,"{}"]
  const member=["memberships","put","t","u","{}"]
  await call("commit/0",[owner,tree,person,member])
  const db=await mf.getD1Database("DB")
  assert.equal((await db.prepare("SELECT count(*) n FROM people").first()).n,1)
  assert.equal(JSON.parse(await call("read/users/0"))[0][3],"Name '?")
  // Stale versions and invalid dependent rows must roll back the entire batch.
  await call("commit/0",[["users","put","other","other","Other",0,101]],500)
  await call("commit/1",[["memberships","delete","t","u"],["people","put","bad","missing",1,"@B@",0,"{}"]],500)
  assert.equal(await call("version"),"1")
  assert.equal(JSON.parse(await call("read/memberships/0")).length,1)
  assert.equal(JSON.parse(await call("read/users/0")).length,1)
  await call("commit/1",[["users","put","u","owner","Updated",1,100],["memberships","delete","t","u"]])
  assert.equal(JSON.parse(await call("read/users/0"))[0][3],"Updated")
  assert.equal(await call("read/memberships/0"),"[]")
  await call("read/sqlite_master/0",undefined,409)
  console.log("D1 relational tables, optimistic concurrency, FK rollback and composite keys passed")
} finally {await mf.dispose()}
