import {Database} from "bun:sqlite"
import {test, expect} from "bun:test"
import {mkdtemp, rm} from "node:fs/promises"
import {tmpdir} from "node:os"
import {join} from "node:path"

async function fixture(publicOrigin?:string) {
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

const password="testing-credentials-only"
test("sessions, invitations, read filtering, scoped writes and revocation", async()=>{
  const f=await fixture()
  const admin=f.client(), guest=f.client()
  try {
    expect((await admin("trees")).status).toBe(401)
    expect((await fetch(f.origin+"/api/register",{method:"POST"})).status).toBe(403)
    expect((await admin("register",{username:"owner",password,code:"bad"})).status).toBe(403)
    const registration=await admin("register",{username:"owner",password,code:f.code})
    expect(registration.status).toBe(200)
    expect(registration.data.admin).toBe(true)
    expect(registration.data.linked).toBe(false)
    expect((await guest("register",{username:"alice",password,code:f.code})).status).toBe(403)
    const verifier="b".repeat(64)
    const challenge=new Bun.CryptoHasher("sha256").update(verifier).digest("hex")
    const exchange=()=>fetch(f.origin+"/api/exchange",{method:"POST",headers:{origin:f.origin},body:verifier})
    expect((await exchange()).status).toBe(403)
    expect((await admin("approve",{challenge})).status).toBe(204)
    const token=await (await exchange()).text()
    expect(token).toHaveLength(64)
    expect((await exchange()).status).toBe(403)
    const headers={origin:f.origin,authorization:"Bearer "+token}
    expect((await fetch(f.origin+"/api/me",{headers})).status).toBe(200)
    expect((await fetch(f.origin+"/api/trees",{headers})).status).toBe(401)
    expect((await fetch(f.origin+"/api/sync/trees",{headers})).status).toBe(401)
    expect((await fetch(f.origin+"/api/logout",{method:"POST",headers})).status).toBe(204)
    expect((await fetch(f.origin+"/api/me",{headers})).status).toBe(401)
    const first=(await admin("example",{})).data
    const path="trees/"+first.id
    const james=first.tree.people[1].uid
    const clara=first.tree.people[0].uid
    expect(first.id).toMatch(/^[a-f0-9-]{36}$/)
    expect((await admin("trees",Bun.file("apps/web/example.ged"))).data.id).toBe(first.id)
    const policy={role:"editor",read:{descendants:[james]},edit:{people:[clara]},media:false,sync:false}
    const grant=(policy:object)=>admin(path+"/members",{username:"alice",policy})
    const invite=await grant(policy)
    expect(invite.status).toBe(201)
    const code=invite.data.code
    expect((await guest("register",{username:"bob",password,code})).status).toBe(403)
    expect((await guest("register",{username:"alice",password,code})).status).toBe(200)
    expect((await guest("accept",{code})).status).toBe(403)
    expect((await guest("trees")).data[0]).toMatchObject({people:null,bundled_example:0})
    expect((await admin("trees")).data[0]).toMatchObject({people:36,bundled_example:1})
    expect((await admin(path+"/members",{username:"alice",invite_only:true,policy:{role:"admin"}})).status).toBe(409)
    expect((await guest("approve",{challenge,sync:true})).status).toBe(204)
    expect((await guest("me")).data.linked).toBe(false)
    const device={origin:f.origin,authorization:"Bearer "+await (await exchange()).text(),"Content-Type":"application/json"}
    const catalog=async()=>await (await fetch(f.origin+"/api/sync/trees",{headers:device})).json()
    expect((await guest("me")).data.linked).toBe(true)
    expect((await admin("me")).data.linked).toBe(false)
    const account=(await catalog()).account
    const pull=(edits:object[]=[])=>fetch(f.origin+"/api/sync/tree",{method:"POST",headers:device,body:JSON.stringify({id:first.id,account,media:true,edits})})
    expect((await catalog()).trees).toEqual([])
    expect((await pull()).status).toBe(403)
    expect((await grant({...policy,sync:true})).status).toBe(204)
    expect((await catalog()).trees[0].count).toBe(10)
    const copy=await (await pull()).json()
    expect(copy.tree.people.map((p:any)=>p.id)).toEqual(["@I1@","@I2@","@I19@","@I20@","@I22@","@I23@","@I25@","@I26@","@I33@","@I36@"])
    expect(copy.tree.objects).toEqual([])
    const {id,name,birth,birthplace,death,deathplace,deceased}=copy.tree.people[0]
    const base={name,birth,birthplace,death,deathplace,deceased}
    const patch={id,base,details:{...base,name:"New name"}}
    expect((await pull([patch,{...patch,id:"@I2@"}])).status).toBe(403)
    expect((await pull([{...patch,base:patch.details,details:{...base,name:"Conflict"}}])).status).toBe(409)
    expect((await guest(path)).data.tree.people[0].name).toBe(name)
    expect((await grant(policy)).status).toBe(204)
    expect((await pull()).status).toBe(403)
    const partial=(await guest(path)).data
    expect(partial.tree.people.map((p:any)=>p.id)).toEqual(["@I1@","@I2@","@I19@","@I20@","@I22@","@I23@","@I25@","@I26@","@I33@","@I36@"])
    expect(partial.tree.objects).toEqual([])
    expect(partial.tree.people[0].parents).toEqual([1])
    expect(first.tree.people).toHaveLength(36)
    expect(first.tree.families).toHaveLength(17)
    expect(first.tree.unresolved).toBe(0)
    expect(first.tree.people[1].events.map((e:any)=>e.label)).toEqual(["Married","Divorced","Married","Family reunion","Divorced"])
    expect(partial.tree.people[1].events).toEqual([])
    expect(first.tree.people[27].adoptive).toEqual([2,26])
    expect(first.tree.people[27].parents).toHaveLength(4)
    expect(first.tree.people[27].maternal).toEqual([29])
    expect(first.tree.people[32].foster).toEqual([0,15])
    expect(partial.tree.people[8].foster).toEqual([0])
    expect(first.tree.people[32].maternal).toEqual([34])
    expect(first.tree.people[0].maternal).toEqual([2])
    expect(partial.tree.people[0].maternal).toEqual([])
    expect(partial.tree.people[2].maternal).toEqual([0])
    expect(first.tree.people[1].paternal).toEqual([3])
    expect(partial.tree.people[0].paternal).toEqual([1])
    expect(partial.tree.people[1].paternal).toEqual([])
    expect(partial.tree.people[0].editable).toBe(true)
    expect(partial.tree.people[1].editable).toBe(false)
    expect((await guest(path+"/changes")).status).toBe(403)
    expect((await guest(path+"/members")).status).toBe(403)
    expect((await guest(path+"/members",{username:"owner",policy})).status).toBe(403)
    const edit=(id:string,revision:number,name="Alice")=>guest(path+"/rename",{id,name,revision,admin:true})
    expect((await edit(james,0)).status).toBe(403)
    expect((await edit("@I3@",0)).status).toBe(403)
    expect((await edit(clara,0," ")).status).toBe(422)
    const writes=await Promise.all([edit(clara,0),edit(clara,0)])
    expect(writes.map(r=>r.status).sort()).toEqual([200,409])
    expect((await grant({...policy,role:"viewer",media:true})).status).toBe(204)
    expect((await edit(clara,1)).status).toBe(403)
    const limited=(await guest(path)).data
    expect(limited.tree.objects.map((o:any)=>o.id)).toEqual(["@M3@","@M4@","@M1@"])
    expect(limited.policy_version).toBeGreaterThan(partial.policy_version)
    await f.restart()
    const restored=(await admin(path)).data
    expect(restored.tree.people[0]).toMatchObject({name:"Alice",uid:clara,version:1})
    const details={name:"New name",birth:"1955",birthplace:"Salem",death:"2020",deathplace:"Portland",deceased:true}
    expect((await admin(path+"/details",{id:james,revision:1,details})).status).toBe(200)
    expect((await admin(path)).data.tree.people[1]).toMatchObject(details)
    expect((await admin(path+"/changes")).data).toHaveLength(2)
    const unit=restored.tree.families.find((f:any)=>f.id==="@F1@")
    expect((await grant({...policy,role:"contributor",read:{families:[unit.uid]}})).status).toBe(204)
    expect((await guest(path)).data.tree.people).toHaveLength(3)
    expect((await edit(clara,2,"Suggested")).status).toBe(202)
    expect((await admin(path)).data.tree.people[0].name).toBe("Alice")
    const pending=(await admin(path+"/proposals")).data
    expect(pending).toHaveLength(1)
    expect((await guest(path+"/proposals")).status).toBe(403)
    expect((await admin(path+"/proposals",{id:pending[0].id,approve:true})).status).toBe(204)
    expect((await admin(path)).data.tree.people[0].name).toBe("Suggested")
    expect((await admin(path+"/remove",{username:"alice"})).status).toBe(204)
    expect((await guest(path)).status).toBe(403)
    expect((await guest("trees")).data).toEqual([])
    expect((await fetch(f.origin+"/api/logout",{method:"POST",headers:device})).status).toBe(204)
    expect((await guest("me")).data.linked).toBe(false)
    expect((await guest("logout",{})).status).toBe(204)
    expect((await guest("me")).status).toBe(401)
    expect((await guest("login",{username:"alice",password:"not-the-password"})).status).toBe(401)
    expect((await guest("login",{username:"alice",password})).status).toBe(200)
    expect((await guest("settings",{display:"Alice",current_password:password,new_password:"new-test-password"})).status).toBe(200)
    expect((await guest("me")).data.display).toBe("Alice")
    expect((await guest("accounts")).status).toBe(403)
    expect((await admin("accounts",{username:"alice",disabled:true})).status).toBe(204)
    expect((await guest("me")).status).toBe(401)
    expect((await guest("login",{username:"alice",password:"new-test-password"})).status).toBe(403)
  } finally { await f.close() }
},20000)

test("legacy stores migrate exactly once and retain historical edits",async()=>{
  const f=await fixture()
  const owner=f.client()
  try {
    const source=await Bun.file("apps/web/example.ged").arrayBuffer()
    const hash=new Bun.CryptoHasher("sha256").update(source).digest("hex")
    await Bun.write(join(f.root,hash+".source"),source)
    await Bun.write(join(f.root,hash+".json"),JSON.stringify({title:"Legacy",example:true,changes:[{revision:1,actor:"branch",id:"@I2@",name:"Renamed"}]}))
    expect((await owner("register",{username:"owner",password,code:f.code})).status).toBe(200)
    await f.restart()
    expect((await owner("trees")).data).toHaveLength(1)
    const tree=(await owner("trees/"+hash)).data
    expect(tree.tree.people[1].name).toBe("Renamed")
    expect(tree.revision).toBe(1)
    expect((await owner("example",{})).data.id).toBe(tree.id)
  } finally { await f.close() }
})

test("session expiry, invitation expiry and owner-isolated originals",async()=>{
  const f=await fixture()
  const owner=f.client(), reader=f.client()
  const db=new Database(join(f.root,"family.sqlite3"))
  try {
    await owner("register",{username:"root",password,code:f.code})
    const first=(await owner("example",{})).data
    const path="trees/"+first.id
    const invite=async()=> (await owner(path+"/members",{username:"reader",policy:{role:"viewer",read:{everyone:true}}})).data.code
    const old=await invite()
    db.run("UPDATE invitations SET expires=unixepoch()-1")
    expect((await reader("register",{username:"reader",password,code:old})).status).toBe(403)
    const code=await invite()
    expect((await reader("register",{username:"reader",password,code})).status).toBe(200)
    const own=(await reader("example",{})).data
    expect(own.id).not.toBe(first.id)
    expect(own.tree.people[0].uid).not.toBe(first.tree.people[0].uid)
    expect((await owner("trees/"+own.id)).status).toBe(403)
    expect((await reader(path+"/rename",{id:first.tree.people[0].uid,name:"Denied",revision:0})).status).toBe(403)
    const row=db.query("SELECT source FROM originals WHERE tree=?").get(first.id) as {source:Uint8Array}
    expect(new TextDecoder().decode(row.source)).toBe(await Bun.file("apps/web/example.ged").text())
    db.run("UPDATE sessions SET expires=unixepoch()-1 WHERE user IN (SELECT id FROM users WHERE username='reader')")
    expect((await reader(path)).status).toBe(401)
    expect((await owner(path)).status).toBe(200)
  } finally {db.close(); await f.close()}
})

test("publishing requires the approved account, deduplicates originals and supports offline media",async()=>{
  const f=await fixture()
  try {
    const client=f.client()
    const account=(await client("register",{username:"owner",password,code:f.code})).data.id
    const verifier="c".repeat(64)
    const challenge=new Bun.CryptoHasher("sha256").update(verifier).digest("hex")
    expect((await client("approve",{challenge,sync:true})).status).toBe(204)
    const token=await (await fetch(f.origin+"/api/exchange",{method:"POST",headers:{origin:f.origin},body:verifier})).text()
    const headers={origin:f.origin,authorization:"Bearer "+token}
    const publish=(user:string)=>fetch(f.origin+"/api/sync/publish",{method:"POST",headers:{...headers,"X-Account":user,"X-Filename":"Test%20family.ged"},body:"0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @P@ INDI\n1 NAME Test\n0 TRLR"})
    expect((await publish("other")).status).toBe(403)
    const published=await (await publish(account)).json()
    expect(published.id).toHaveLength(36)
    expect(await (await publish(account)).json()).toEqual(published)
    expect((await client("trees/"+published.id)).data.title).toBe("Test family.ged")
    expect((await fetch(f.origin+"/api/admin/trees",{headers})).status).toBe(401)
    const entry=(await client("admin/trees")).data[0]
    expect((await client("admin/trees/"+entry.id,{action:"archive",version:entry.version})).status).toBe(204)
    expect((await publish(account)).status).toBe(410)
    const archivedCatalog=await (await fetch(f.origin+"/api/sync/trees",{headers})).json()
    expect(archivedCatalog.trees).toEqual([])
    expect(archivedCatalog.archived_digests).toHaveLength(1)
    expect((await fetch(f.origin+"/api/sync/tree",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({account,id:entry.id})})).status).toBe(410)
    const id=(await client("example",{})).data.id
    const pull=async(fields:object)=>await (await fetch(f.origin+"/api/sync/tree",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({account,id,...fields})})).json()
    const obj=(await pull({})).tree.objects[0]
    expect(obj.files[0].content).toBe("")
    const file=await pull({object:obj.uid,file:0})
    expect(file.content.length).toBeGreaterThan(100)
    expect((await pull({media:true})).tree.objects[0].files[0].content).toBe(file.content)
  } finally {await f.close()}
})

test("server admins manage metadata without gaining access to private records",async()=>{
  const f=await fixture(), admin=f.client(), member=f.client()
  try {
    expect((await admin("admin/trees")).status).toBe(401)
    await admin("register",{username:"root",password,code:f.code})
    const shared=(await admin("example",{})).data
    const invite=await admin(`trees/${shared.id}/members`,{username:"reader",policy:{role:"viewer",read:{everyone:true}}})
    await member("register",{username:"reader",password,code:invite.data.code})
    const own=(await member("example",{})).data
    const path="admin/trees/"+own.id
    const listing=async()=> (await admin("admin/trees")).data.find(t=>t.id===own.id)
    const entry=await listing()
    expect(entry).toMatchObject({owner:"reader",access:0,people:36,members:1,archived:0})
    expect((await member("admin/trees")).status).toBe(403)
    const rename={action:"rename",title:"  Reader family  ",version:entry.version}
    expect((await member(path,rename)).status).toBe(403)
    expect((await admin(path,{...rename,title:"  "})).status).toBe(400)
    expect((await admin(path,rename)).status).toBe(204)
    expect((await admin(path,rename)).status).toBe(409)
    expect((await admin("trees/"+own.id)).status).toBe(403)
    expect((await member("trees/"+own.id)).data.title).toBe("Reader family")
    expect((await admin(path,{action:"archive",version:(await listing()).version})).status).toBe(204)
    await f.restart()
    expect((await listing()).archived).toBe(1)
    expect((await member("trees/"+own.id)).status).toBe(403)
    expect((await member("trees")).data.map(t=>t.id)).toEqual([shared.id])
    expect((await member("example",{})).status).toBe(409)
    expect((await admin(path,{action:"restore",version:(await listing()).version})).status).toBe(204)
    expect((await member("trees/"+own.id)).data.tree.people[0].uid).toBe(own.tree.people[0].uid)
    expect((await admin("trees/"+own.id)).status).toBe(403)
  } finally {await f.close()}
})

test("permanent deletion requires a current, confirmed archive and removes only its data atomically",async()=>{
  const f=await fixture(), admin=f.client(), member=f.client()
  const db=new Database(join(f.root,"family.sqlite3"))
  try {
    await admin("register",{username:"root",password,code:f.code})
    const first=(await admin("example",{})).data
    const id=first.id, path=`trees/${id}`, endpoint=`admin/trees/${id}`
    const invite=async(username:string)=>(await admin(path+"/members",{username,policy:{role:"viewer",read:{everyone:true}}})).data.code
    await member("register",{username:"guest",password,code:await invite("guest")})
    const other=(await member("example",{})).data
    await invite("pending")
    expect((await admin(path+"/rename",{id:first.tree.people[0].uid,name:"Edited",revision:0})).status).toBe(200)
    const version=async()=>(await admin("admin/trees")).data.find(t=>t.id===id).version
    const active=await version()
    const remove={action:"delete",version:active,confirmed:true}
    expect((await admin(endpoint,remove)).status).toBe(409)
    expect((await admin(endpoint,{action:"archive",version:active})).status).toBe(204)
    expect((await admin(endpoint,remove)).status).toBe(409)
    remove.version=await version()
    expect((await member(endpoint,remove)).status).toBe(403)
    expect((await admin(endpoint,{action:"delete",version:remove.version})).status).toBe(400)
    db.run("CREATE TRIGGER block_delete BEFORE DELETE ON trees BEGIN SELECT RAISE(ABORT,'test rollback'); END")
    expect((await admin(endpoint,remove)).status).toBe(500)
    const count=(table:string)=>db.query(`SELECT tree FROM ${table} WHERE tree=?`).all(id).length
    const tables=["people","media","changes","originals","memberships","invitations","archived_trees"]
    for(const table of tables) expect(count(table)).toBeGreaterThan(0)
    db.run("DROP TRIGGER block_delete")
    expect((await admin(endpoint,remove)).status).toBe(204)
    await f.restart()
    for(const table of tables) expect(count(table)).toBe(0)
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([])
    expect(db.query("SELECT action FROM audit WHERE tree=? AND action='tree.delete'").all(id)).toHaveLength(1)
    expect((await admin(endpoint,remove)).status).toBe(404)
    expect((await admin("admin/trees")).data.map(t=>t.id)).toEqual([other.id])
    expect((await member("trees/"+other.id)).status).toBe(200)
    expect((await admin("example",{})).data.id).not.toBe(id)
  } finally {db.close();await f.close()}
})

test("desktop-published sample is one saved tree regardless of filename",async()=>{
  const f=await fixture(), owner=f.client()
  try {
    const account=(await owner("register",{username:"root",password,code:f.code})).data.id
    const verifier="d".repeat(64)
    const challenge=new Bun.CryptoHasher("sha256").update(verifier).digest("hex")
    await owner("approve",{challenge,sync:true})
    const token=await (await fetch(f.origin+"/api/exchange",{method:"POST",headers:{origin:f.origin},body:verifier})).text()
    const headers={origin:f.origin,authorization:"Bearer "+token,"X-Account":account,"X-Filename":"example.ged"}
    const published=await (await fetch(f.origin+"/api/sync/publish",{method:"POST",headers,body:Bun.file("apps/web/example.ged")})).json()
    expect((await owner("example",{})).data.id).toBe(published.id)
    const items=(await owner("trees")).data
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({id:published.id,title:"example.ged",bundled_example:1,people:36})
  } finally {await f.close()}
})

test("attachments persist, respect media and person scope, and deduplicate retries",async()=>{
  const f=await fixture(), admin=f.client(), guest=f.client()
  try {
    await admin("register",{username:"owner",password,code:f.code})
    const {id,tree}= (await admin("example",{})).data
    const path=`trees/${id}`, [a,b]=tree.people
    const upload=(person:string,revision:number,name="Memo.txt")=>({
      "X-Person":encodeURIComponent(person),"X-Filename":encodeURIComponent(name),"X-Revision":String(revision)
    })
    const note=new Blob(["Transcript"])
    expect((await admin(path+"/media",note,upload(a.id,0,"../unsafe.txt"))).status).toBe(422)
    expect((await admin(path+"/media",note,upload(a.id,0,"unsafe.html"))).status).toBe(422)
    const response=await admin(path+"/media",note,upload(a.id,0))
    expect(response.status).toBe(200)
    const file=response.data.tree.objects.at(-1).files[0]
    expect(file.content).toBe("")
    const url=path+"/media/"+file.attachment
    expect((await admin(path+"/media",note,upload(a.id,0))).status).toBe(409)
    expect((await admin(path+"/media",note,upload(a.id,1))).data.revision).toBe(1)
    await f.restart()
    expect((await admin(url)).data).toBe("Transcript")
    expect((await guest(url)).status).toBe(401)
    const grant=(media:boolean,uid:string)=>admin(path+"/members",{username:"reader",policy:{role:"editor",read:{people:[uid]},edit:{people:[uid]},media}})
    const {code}=(await grant(false,a.uid)).data
    await guest("register",{username:"reader",password,code})
    expect((await guest(url)).status).toBe(403)
    expect((await guest(path+"/media",note,upload(a.id,1))).status).toBe(403)
    await grant(true,b.uid)
    expect((await guest(url)).status).toBe(404)
    expect((await guest(path+"/media",note,upload(a.id,1))).status).toBe(403)
    expect((await guest(path+"/media",note,upload(b.id,1))).status).toBe(200)
    await grant(true,a.uid)
    expect((await guest(url)).data).toBe("Transcript")
    const [{version}]=(await admin("admin/trees")).data
    await admin("admin/"+path,{action:"archive",version})
    expect((await admin(url)).status).toBe(403)
    const archived=(await admin("admin/trees")).data[0]
    expect((await admin("admin/"+path,{action:"delete",version:archived.version,confirmed:true})).status).toBe(204)
  } finally {await f.close()}
})

test("Branchfolk production origin requires exact host, HTTPS origin and secure cookies",async()=>{
  const domain="https://branchfolk.com"
  const f=await fixture(domain)
  try {
    const register=(origin:string,host="branchfolk.com")=>fetch(f.origin+"/api/register",{
      method:"POST",headers:{origin,host,"Content-Type":"application/json","X-Forwarded-Host":"branchfolk.com"},
      body:JSON.stringify({username:"owner",password,code:f.code})
    })
    for(const wrong of ["http://branchfolk.com","https://www.branchfolk.com",f.origin])
      expect((await register(wrong)).status).toBe(403)
    expect((await register(domain,"other.example")).status).toBe(403)
    const response=await register(domain)
    expect(response.status).toBe(200)
    const cookie=response.headers.get("set-cookie")!
    expect(cookie).toContain("; Secure")
    expect(cookie).toContain("HttpOnly")
    expect(cookie).not.toContain("Domain=")
    const logout=await fetch(f.origin+"/api/logout",{method:"POST",headers:{origin:domain,host:"branchfolk.com",cookie:cookie.split(";")[0]}})
    expect(logout.status).toBe(204)
    expect(logout.headers.get("set-cookie")).toContain("; Secure")
  } finally {await f.close()}
})
