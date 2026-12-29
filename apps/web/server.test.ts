import {Database} from "bun:sqlite"
import {test, expect} from "bun:test"
import {join} from "node:path"
import {fixture} from "./server-fixture"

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
    expect((await guest(path+"/people",{})).status).toBe(403)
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
    const first=(await pull({})).tree.people[0]
    const addition={key:crypto.randomUUID(),anchor:first.id,relation:"child",
      details:{name:"New child",birth:"",birthplace:"",death:"",deathplace:"",deceased:false}}
    const created=await pull({additions:[addition]})
    expect(created.tree.people.at(-1).parents).toEqual([0])
    expect(created.tree.people[0].children).toContain(created.tree.people.length-1)
    expect((await pull({additions:[addition]})).revision).toBe(created.revision)
    const path=`trees/${id}/people`
    const sibling={...addition,key:crypto.randomUUID(),relation:"sibling"}
    expect((await client(path,{revision:0,addition:sibling})).status).toBe(409)
    expect((await client(path,{revision:created.revision,addition:{...sibling,anchor:"missing"}})).status).toBe(422)
    expect((await client(path,{revision:created.revision,addition:sibling})).status).toBe(200)
    await f.restart()
    const synced=await pull({})
    expect(synced.tree.people.at(-1).siblings).toEqual([0])
    expect(synced.tree.people[0].siblings).toEqual([synced.tree.people.length-1])
    const extra={extended:true,name:"Offline sibling",sex:"F",birth:"1980",birthplace:"Cork",death:"",deathplace:"",deceased:false,
      names:[{text:"A. Clark",parts:[{path:"NICK",label:"Nickname",value:"Al"}]}],
      fields:[{path:"NOTE",label:"Note",value:"From desktop"}],birth_fields:[],death_fields:[],
      events:[{tag:"OCCU",label:"Occupation",value:"Teacher",date:"2002",place:"Cork",fields:[]}]}
    const added={...addition,key:crypto.randomUUID(),relation:"sibling",details:extra}
    const rich=await pull({additions:[added]})
    const addedPerson=rich.tree.people.at(-1)
    expect(addedPerson.aliases).toContain("Al")
    const patch={id:addedPerson.id,base:extra,details:{...extra,events:[{...extra.events[0],value:"Principal"}]}}
    const edited=await pull({edits:[patch]})
    expect(edited.tree.people.at(-1).events[0].value).toBe("Principal")
    expect((await pull({edits:[patch]})).revision).toBe(edited.revision)
    // Compare without submitting drafts, then retry against exactly the reviewed profile.
    const submit=(base:object,details:object)=>fetch(f.origin+"/api/sync/tree",{
      method:"POST",headers:{...headers,"Content-Type":"application/json"},
      body:JSON.stringify({account,id,edits:[{id:addedPerson.id,base,details}]})
    })
    expect((await submit(extra,{...extra,name:"My edit"})).status).toBe(409)
    const reviewed=(await pull({})).tree.people.at(-1)
    const current={...patch.details,events:reviewed.events}
    const merged={...current,name:"My edit"}
    const result=await submit(current,merged)
    expect(result.status).toBe(200)
    expect((await result.json()).tree.people.at(-1)).toMatchObject({name:"My edit",events:[{value:"Principal"}]})
    expect((await submit(current,current)).status).toBe(409)
    expect((await client(`trees/${id}`)).data.tree.people.at(-1).fields[0].value).toBe("From desktop")
    const links=[{anchor:addedPerson.id,other:created.tree.people.at(-1).id,kind:"child"}]
    const linked=await pull({links})
    expect(linked.tree.people.at(-1).children).toContain(created.tree.people.length-1)
    expect(linked.tree.people[created.tree.people.length-1].parents).toContain(linked.tree.people.length-1)
    expect((await pull({links})).revision).toBe(linked.revision)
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

test("imported profile fields survive edits and restart, with original bytes intact",async()=>{
  const f=await fixture()
  const owner=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const original="0 HEAD\r\n1 GEDC\r\n2 VERS 7.0\r\n0 @A@ INDI\r\n1 NAME Ada /Walsh/\r\n2 NICK Addie\r\n1 NOTE Story\r\n1 RESI\r\n2 PLAC Cork\r\n3 MAP\r\n4 LATI N51.9\r\n4 LONG W8.5\r\n1 _PRIVATE Unknown value\r\n0 TRLR\r\n"
    const imported=await owner("trees",new Blob([original]))
    const {id,tree}=imported.data
    const person=tree.people[0]
    expect(person.aliases).toContain("Addie")
    expect(person.events[0].fields[1]).toMatchObject({path:"PLAC.MAP.LONG",label:"Longitude",value:"W8.5"})
    expect(JSON.stringify(tree)).not.toContain("Unknown value")
    const path="trees/"+id
    expect((await owner(path+"/rename",{id:person.uid,revision:0,name:"Updated"})).status).toBe(200)
    await f.restart()
    const saved=(await owner(path)).data.tree.people[0]
    expect(saved.name).toBe("Updated")
    expect(saved.names[0].text).toBe("Ada Walsh")
    expect(saved.events).toEqual(person.events)
    expect(saved.fields[0].value).toBe("Story")
    const db=new Database(join(f.root,"family.sqlite3"),{readonly:true})
    try {
      const row=db.query("SELECT source FROM originals WHERE tree=?").get(id) as {source:Uint8Array}
      expect(new TextDecoder().decode(row.source)).toBe(original)
    } finally {db.close()}
  } finally {await f.close()}
})

test("rich add and edit retain evidence, witnessed events and family links through restart",async()=>{
  const f=await fixture(), owner=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const source="0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @A@ INDI\n1 NAME Ada\n1 BAPM\n2 ASSO @B@\n3 ROLE WITN\n0 @B@ INDI\n1 NAME Sam\n0 @F@ FAM\n1 HUSB @B@\n1 WIFE @A@\n1 MARR\n2 DATE 1930\n0 TRLR"
    const imported=(await owner("trees",new Blob([source]))).data
    const path="trees/"+imported.id
    const field=(path:string,value:string)=>({path,label:"client label",value})
    const details={name:"Ada Brown",sex:"F",extended:true,birth:"1900",birthplace:"Cork",deceased:false,death:"",deathplace:"",
      names:[{text:"Ada Walsh",parts:[field("TYPE","BIRTH"),field("NICK","Addie")]}],
      birth_fields:[field("PLAC.MAP.LATI","N51.8"),field("PLAC.MAP.LONG","W8.4")],
      fields:[field("NOTE","Biography\n"+"a".repeat(9000)),field("SOUR","Register")],
      events:[{tag:"OCCU",date:"1920",value:"Teacher",fields:[field("AGNC","School")]}]}
    const original=imported.tree.people[0]
    const baptism=original.events.find((e:any)=>e.tag==="BAPM")
    const submit=(payload:object)=>owner(path+"/details",{revision:0,id:original.uid,details:payload,snapshot:true})
    expect((await submit(details)).status).toBe(422)
    const record={...baptism,witnesses:[],date:"1901"}
    expect((await submit({...details,events:[record,{tag:"OCCU",partners:[999]}]})).status).toBe(422)
    const result=await submit({...details,events:[record,...details.events]})
    expect(result.status).toBe(200)
    const edited=result.data.tree.people[0]
    expect(edited.events.map((e:any)=>e.label)).toEqual(["Baptized","Occupation","Married"])
    expect(edited.events[0].witnesses[0].person).toBe(1)
    expect(edited.events[2].partners).toEqual([1])
    expect(edited.aliases).toEqual(["Addie","Ada Walsh"])
    expect(edited.birth_fields[0].label).toBe("Latitude")
    const addition={key:crypto.randomUUID(),relation:"child",anchor:original.id,details:{...details,name:"Child"}}
    const created=await owner(path+"/people",{revision:1,addition})
    expect(created.status).toBe(200)
    await f.restart()
    const saved=(await owner(path)).data.tree.people.at(-1)
    expect(saved.parents).toEqual([0])
    expect(saved.sex).toBe("F")
    expect(saved.fields[0].value).toEqual(details.fields[0].value)
    expect(saved.events[0].value).toBe("Teacher")
  } finally {await f.close()}
})

test("scoped profile suggestions retain private evidence without returning it to the contributor",async()=>{
  const f=await fixture(), owner=f.client(), guest=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const tree=(await owner("trees",new Blob(["0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @P@ INDI\n1 NAME Pat\n1 NOTE Private story\n1 OCCU Teacher\n2 NOTE Private school\n0 TRLR"]))).data
    const path="trees/"+tree.id, id=tree.tree.people[0].uid
    const policy={role:"contributor",read:{everyone:true},edit:{everyone:true}}
    const invite=await owner(path+"/members",{username:"helper",policy})
    expect((await guest("register",{username:"helper",password,code:invite.data.code})).status).toBe(200)
    const person=(await guest(path)).data.tree.people[0]
    expect(JSON.stringify(person)).not.toContain("Private")
    const details={extended:true,name:person.name,sex:"X",names:person.names,events:[{...person.events[0],value:"Tutor"}],birth:"",birthplace:"",death:"",deathplace:"",deceased:false}
    const submit=(d:object)=>guest(path+"/details",{id,revision:0,details:d,snapshot:true})
    expect((await submit({...details,fields:[{path:"NOTE",label:"Note",value:"Replace"}]})).status).toBe(403)
    expect((await submit(details)).status).toBe(202)
    const proposal=(await owner(path+"/proposals")).data[0]
    expect(proposal.details.events[0].value).toBe("Tutor")
    expect((await owner(path+"/proposals",{id:proposal.id,approve:true})).status).toBe(204)
    const saved=(await owner(path)).data.tree.people[0]
    expect(saved.events[0].fields[0].value).toBe("Private school")
    expect(saved.fields[0].value).toBe("Private story")
    expect(saved.sex).toBe("X")
    expect(JSON.stringify((await guest(path)).data)).not.toContain("Private")
  } finally {await f.close()}
})

test("relationships and couple events save as one revision, stay consistent and require full access",async()=>{
  const f=await fixture(), owner=f.client(), guest=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const source="0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @A@ INDI\n1 NAME Ada\n1 SEX F\n0 @B@ INDI\n1 NAME Sam\n1 SEX M\n0 @C@ INDI\n1 NAME Kit\n0 @D@ INDI\n1 NAME Dee\n1 SEX F\n0 @F@ FAM\n1 HUSB @B@\n1 WIFE @A@\n1 CHIL @C@\n1 MARR\n2 DATE 1930\n0 TRLR"
    const first=(await owner("trees",new Blob([source]))).data
    const path="trees/"+first.id, [ada,sam,kit,dee]=first.tree.people.map((p:any)=>p.uid)
    let revision=0
    const save=async(id:string,changes:object,client=owner)=>{
      const res=await client(path+"/details",{id,revision,snapshot:true,...changes})
      if(res.status===200) revision=res.data.revision
      return res
    }
    // Edit the marriage from Sam's side; both copies change, once.
    const wedding=first.tree.people[1].events[0]
    let res=await save(sam,{couples:[{index:0,event:{...wedding,witnesses:[],partners:[],date:"6 JUN 1931",place:"Cork"}},{partner:dee,event:{tag:"ENGA",date:"1950"}}]})
    expect(res.status).toBe(200)
    expect(revision).toBe(1)
    let people=res.data.tree.people
    expect(people[0].events).toHaveLength(1)
    expect(people[0].events[0]).toMatchObject({date:"6 JUN 1931",place:"Cork",partners:[1],linked:true})
    expect(people[1].events.map((e:any)=>[e.label,e.date,e.partners])).toEqual([["Married","6 JUN 1931",[0]],["Engaged","1950",[3]]])
    expect(people[3].partners).toEqual([1])
    // Partner links with shared events, loops, unknown people and types are refused without partial writes.
    expect((await save(sam,{links:[{other:kit,relation:"child",pedigree:"FOSTER"},{other:dee,relation:"partner",remove:true}]})).status).toBe(422)
    expect((await owner(path)).data.tree.people[2].foster).toEqual([])
    expect((await save(ada,{links:[{other:kit,relation:"parent"}]})).status).toBe(422)
    expect((await save(ada,{links:[{other:ada,relation:"partner"}]})).status).toBe(422)
    expect((await save(ada,{links:[{other:"missing",relation:"partner"}]})).status).toBe(422)
    expect((await save(kit,{links:[{other:dee,relation:"parent",pedigree:"OTHER"}]})).status).toBe(422)
    expect((await save(ada,{})).status).toBe(400)
    // Correct a wrong mother: lineage follows recorded birth parents only.
    expect(first.tree.people[2].maternal).toEqual([0])
    res=await save(kit,{links:[{other:ada,relation:"parent",pedigree:"ADOPTED"},{other:dee,relation:"parent",pedigree:"BIRTH"}]})
    expect(res.data.tree.people[2]).toMatchObject({parents:[1,0,3],adoptive:[0],maternal:[3],paternal:[1]})
    res=await save(kit,{links:[{other:ada,relation:"parent",remove:true}]})
    expect(res.data.tree.people[0].children).toEqual([])
    res=await save(sam,{couples:[{index:1,remove:true}],links:[{other:dee,relation:"partner",remove:true}]})
    expect(res.data.tree.people[3]).toMatchObject({events:[],partners:[]})
    // A stale draft and an editor inside their edit scope cannot change links.
    expect((await owner(path+"/details",{id:sam,revision:0,links:[{other:dee,relation:"partner"}]})).status).toBe(409)
    for(const role of ["editor","contributor"]) {
      const invite=await owner(path+"/members",{username:"helper",policy:{role,read:{everyone:true},edit:{everyone:true}}})
      if(role==="editor") expect((await guest("register",{username:"helper",password,code:invite.data.code})).status).toBe(200)
      expect((await save(sam,{links:[{other:dee,relation:"partner"}]},guest)).status).toBe(403)
      expect((await save(sam,{couples:[{index:0,remove:true}]},guest)).status).toBe(403)
    }
    // A new sibling can share chosen parents in a single step.
    const details={name:"Lou",birth:"",birthplace:"",death:"",deathplace:"",deceased:false}
    const addition={key:crypto.randomUUID(),anchor:"@C@",relation:"sibling",pedigree:"BIRTH",parents:["@B@","@D@"],details}
    expect((await owner(path+"/people",{revision,addition:{...addition,relation:"partner"}})).status).toBe(422)
    expect((await owner(path+"/people",{revision,addition})).data.tree.people.at(-1)).toMatchObject({parents:[1,3],siblings:[2],maternal:[3],paternal:[1]})
    await f.restart()
    people=(await owner(path)).data.tree.people
    expect(people[1].children).toEqual([2,4])
    expect(people[3].children).toEqual([2,4])
    expect(people[4]).toMatchObject({parents:[1,3],maternal:[3],paternal:[1]})
    expect(people[2].parents).toEqual([1,3])
  } finally {await f.close()}
})

test("scoped edits cannot move hidden notes onto a different event",async()=>{
  const f=await fixture(), owner=f.client(), guest=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const tree=(await owner("trees",new Blob(["0 HEAD\n1 GEDC\n2 VERS 7.0\n0 @P@ INDI\n1 NAME Pat\n1 OCCU Teacher\n2 DATE 1920\n2 NOTE Hidden\n1 OCCU Baker\n2 DATE 1930\n0 TRLR"]))).data
    const path="trees/"+tree.id, id=tree.tree.people[0].uid
    const invite=await owner(path+"/members",{username:"helper",policy:{role:"editor",read:{everyone:true},edit:{everyone:true}}})
    await guest("register",{username:"helper",password,code:invite.data.code})
    const p=(await guest(path)).data.tree.people[0]
    const save=(events:object[])=>guest(path+"/details",{id,revision:0,snapshot:true,details:{extended:true,name:"Pat",sex:"",names:p.names,fields:[],birth:"",birthplace:"",death:"",deathplace:"",deceased:false,events}})
    expect((await save([p.events[1],{tag:"OCCU",value:"Miller"}])).status).toBe(403)
    expect((await save([{...p.events[0],value:"Tutor",date:"1921"},p.events[1],{tag:"OCCU",value:"Miller",date:"1940"}])).status).toBe(200)
    const events=(await owner(path)).data.tree.people[0].events
    expect(events.map((e:any)=>[e.value,e.fields.length])).toEqual([["Tutor",1],["Baker",0],["Miller",0]])
  } finally {await f.close()}
})

test("numbering GEDCOM round-trip, acknowledgment and history",async()=>{
  const {assignments,indexCodes,numberingGedcom,reference}=await import("./numbering.js")
  const {findPeople}=await import("./find.js")
  const f=await fixture(), owner=f.client()
  try {
    await owner("register",{username:"owner",password,code:f.code})
    const source=`0 HEAD
1 GEDC
2 VERS 7.0
0 @A@ INDI
1 NAME Founder
0 @B@ INDI
1 NAME Partner
0 @D@ INDI
1 NAME Child
1 SEX F
1 NOTE Birth order: 2
1 NOTE Same-sex sibling order: 1
1 REFN unrelated
2 TYPE Other
1 REFN A1d1
2 TYPE Register
0 @F@ FAM
1 HUSB @A@
1 WIFE @B@
1 CHIL @VOID@
1 CHIL @D@
0 TRLR`
    const first=(await owner("trees",new Blob([source]))).data
    expect(first.numbering).toEqual([])
    const system={algorithm:"generation-v1",id:"r",partner:"@B@",name:"Register",start:"A"}
    const saved=await owner("trees/"+first.id+"/details",{id:first.tree.people[0].uid,revision:0,snapshot:true,details:{
      extended:true,name:"Founder",birth:"",birthplace:"",death:"",deathplace:"",deceased:false,
      fields:[{path:"_BFNUM",label:"System",value:JSON.stringify(system)}]}})
    expect(saved.status).toBe(200)
    const {tree,numbering}=saved.data
    expect(numbering[0].codes[2]).toBe("A2d1")
    const child=tree.people[2]
    indexCodes(tree.people,numbering)
    expect(child.numbering[0].conflict).toBe(true)
    expect(findPeople(tree.people,"a2d1")).toEqual([2])
    expect(findPeople(tree.people,"A1D1")).toEqual([2])
    const {other,records}=assignments(child.fields,numbering)
    expect(other.some((f:any)=>f.value==="unrelated")).toBe(true)
    child.fields=[...other,...reference(system,records.get("r"),"A1d1","A2d1")]
    indexCodes(tree.people,numbering)
    expect(child.numbering[0].conflict).toBe(false)
    indexCodes(tree.people,[{...numbering[0],codes:["","","A3d1"]}])
    expect(child.numbering[0].conflict).toBe(true)
    child.fields=[...other,...reference(system,records.get("r"),"A2d1","")]
    const ged=numberingGedcom(tree.people,tree.families,numbering)
    expect(ged).toContain("2 TAG _BFNUM https://branchfolk.com/gedcom/7/_BFNUM")
    expect(ged).toContain("1 CHIL @VOID@")
    expect(ged).toContain("1 REFN A2d1\n2 TYPE Register\n2 _BFID r\n2 _BFOLD A1d1")
    const next=(await owner("trees",new Blob([ged]))).data
    expect(next.numbering[0].codes).toEqual(numbering[0].codes)
    expect(next.tree.people[2].fields.some((f:any)=>f.path==="REFN._BFOLD" && f.value==="A1d1")).toBe(true)
  } finally {await f.close()}
})
