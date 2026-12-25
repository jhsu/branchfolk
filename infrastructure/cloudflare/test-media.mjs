import { Miniflare, convertV4MiniflareOptions } from "miniflare"
import {spawn} from "node:child_process"
import {once} from "node:events"
import {readFile} from "node:fs/promises"
import {request} from "node:http"
import {createHash} from "node:crypto"
import {DatabaseSync} from "node:sqlite"
import assert from "node:assert/strict"

const root=process.argv[2]
const mf=new Miniflare(convertV4MiniflareOptions({
  host:"127.0.0.1",port:42810,workers:[{
    name:"r2",compatibilityDate:"2026-06-01",modules:true,
    r2Buckets:{MEDIA:{id:"sample",s3Credentials:{accessKeyId:"mock",secretAccessKey:"testing"}}},
    script:"export default {fetch(){return new Response(null,{status:404})}}"
  }]
}))
await mf.ready
const local="http://127.0.0.1:42811", domain="https://branchfolk.com", code=crypto.randomUUID()
const settings={R2_ACCOUNT_ID:"a".repeat(32),R2_BUCKET:"sample",R2_ACCESS_KEY_ID:"mock",R2_SECRET_ACCESS_KEY:"testing"}
const env={...process.env,PORT:"42811",FAMILY_DATA:root+"/data",FAMILY_SETUP_CODE:code}
for(const name of [...Object.keys(settings),"FAMILY_PUBLIC_ORIGIN","FAMILY_REQUIRE_R2","FAMILY_SMOKE"])delete env[name]
let server,origin,cookie=""
async function stop(){
  if(server && server.exitCode===null && !server.killed){
    const closed=once(server,"exit")
    server.kill()
    await closed
  }
}
async function start(publicServer){
  await stop()
  origin=publicServer?domain:local
  server=spawn(root+"/server-r2",[],{env:publicServer?{...env,...settings,FAMILY_PUBLIC_ORIGIN:domain}:env})
  const [log]=await once(server.stderr,"data")
  assert.ok(log.toString().includes(origin),log.toString())
}
async function api(path,body,headers={},status){
  // Model the trusted TLS proxy locally, preserving Host and Origin.
  const data=body && !(body instanceof Uint8Array) && typeof body!=="string"?JSON.stringify(body):body
  const req=request(local+"/api/"+path,{method:data?"POST":"GET",headers:{
    cookie,origin,host:new URL(origin).host,...headers
  }})
  const response=once(req,"response")
  req.end(data)
  const [r]=await response
  const chunks=[]
  for await(const chunk of r)chunks.push(chunk)
  const bytes=Buffer.concat(chunks)
  if(r.headers["set-cookie"])cookie=r.headers["set-cookie"][0].split(";")[0]
  if(status)assert.equal(r.statusCode,status,path)
  else assert.ok(r.statusCode>=200 && r.statusCode<300,`${path}: ${r.statusCode} ${bytes.toString().slice(0,120)}`)
  return r.headers["content-type"]?.includes("application/json")?JSON.parse(bytes):bytes
}
const hash=data=>createHash("sha256").update(data).digest("hex")
const demo=await readFile(root+"/demo.gedzip")
const nested=await readFile(root+"/nested.gdz")
const bucket=await mf.getR2Bucket("MEDIA")
async function checkArchive(id,source){
  const archive=await bucket.get("attachments/"+hash("archive:"+id))
  assert.deepEqual(Buffer.from(await archive.arrayBuffer()),source)
  await api("trees/"+id+"/media/"+hash("archive:"+id),null,{},404)
}
async function remove(id){
  const version=async()=> (await api("admin/trees")).find(row=>row.id===id).version
  await api("admin/trees/"+id,{action:"archive",version:await version()})
  await api("admin/trees/"+id,{action:"delete",version:await version(),confirmed:true})
}
try{
  const missing=spawn(root+"/server-r2",[],{env:{...env,FAMILY_PUBLIC_ORIGIN:domain}})
  const [exit]=await once(missing,"exit",{signal:AbortSignal.timeout(5000)}).finally(()=>missing.kill())
  assert.equal(exit,1)
  await start(false)
  const login={username:"owner",password:"a long random test password"}
  const {id:account}=await api("register",{...login,code})
  const imported=await api("trees",demo,{"X-Filename":"demo.gedzip"})
  const id=imported.id,path="trees/"+id
  const bytes=Buffer.from(crypto.getRandomValues(new Uint8Array(4000)))
  const attach=(person,revision)=>api(path+"/media",bytes,{"X-Person":person,"X-Revision":String(revision),"X-Filename":"Image.png"})
  await attach(imported.tree.people[0].id,0)
  assert.equal((await bucket.list()).objects.length,0)
  await start(true)
  await api("login",login)
  await checkArchive(id,demo)
  // Simulate an old tree whose sole original is already in the private bucket.
  await stop()
  const legacy=new DatabaseSync(root+"/data/family.sqlite3")
  legacy.prepare("UPDATE trees SET metadata=json_remove(metadata,'$.profile_schema') WHERE id=?").run(id)
  legacy.prepare("UPDATE people SET record=json_remove(record,'$.names','$.events') WHERE tree=?").run(id)
  legacy.close()
  await start(true)
  const migrated=await api(path)
  assert.equal(migrated.tree.people[0].names[0].text,"Clara Bennett")
  assert.equal(migrated.tree.people[0].uid,imported.tree.people[0].uid)
  assert.ok(migrated.tree.people[0].events.some(e=>e.tag==="GRAD"))
  assert.equal(migrated.revision,1)
  const files=migrated.tree.objects.flatMap(o=>o.files)
  assert.equal(files.length,5)
  assert.equal((await bucket.list()).objects.length,6)
  for(const file of files){
    assert.equal(file.content,"")
    assert.deepEqual(await api(path+"/media/"+file.attachment),file.reference==="Image.png"?bytes:await readFile("apps/web/"+file.path))
  }
  await attach(imported.tree.people[1].id,1)
  assert.equal((await bucket.list()).objects.length,7)
  await remove(id)
  assert.equal((await bucket.list()).objects.length,0)
  const web=await api("trees",demo,{"X-Filename":"demo.gedzip"})
  await checkArchive(web.id,demo)
  assert.equal((await bucket.list()).objects.length,5)
  await remove(web.id)

  const verifier="d".repeat(64)
  await api("approve",{challenge:hash(verifier),sync:true})
  const token=(await api("exchange",verifier)).toString()
  const device={authorization:"Bearer "+token,cookie:""}
  const publish=()=>api("sync/publish",nested,{...device,"X-Account":account,"X-Filename":"nested.gdz"})
  const {id:remote}=await publish()
  assert.equal((await publish()).id,remote)
  await checkArchive(remote,nested)
  const pull=(fields,status)=>api("sync/tree",{account,id:remote,...fields},device,status)
  const snapshot=await pull({})
  const obj=snapshot.tree.objects[0]
  assert.equal(obj.files.length,2)
  assert.equal(obj.files[0].path,"Media/Family portrait.jpg")
  assert.equal(obj.files[1].content,"")
  assert.equal((await bucket.list()).objects.length,3)
  const offline=await pull({media:true})
  const staged=await pull({media:true,separate:true})
  for(const [i,name] of ["clara.jpg","piano.wav"].entries()){
    const expected=(await readFile("apps/web/media/"+name)).toString("base64")
    assert.equal(offline.tree.objects[0].files[i].content,expected)
    assert.equal(staged.tree.objects[0].files[i].content,"")
    assert.equal((await pull({object:obj.uid,file:i})).content,expected)
  }
  // A sync-authorized account without a media grant cannot read a known object.
  const invite=await api("trees/"+remote+"/members",{username:"viewer",policy:{role:"viewer",read:{everyone:true},media:false,sync:true}})
  const ownerCookie=cookie
  cookie=""
  const viewer=await api("register",{username:"viewer",password:login.password,code:invite.code})
  const proof="e".repeat(64)
  await api("approve",{challenge:hash(proof),sync:true})
  const viewerToken=(await api("exchange",proof)).toString()
  const limited={authorization:"Bearer "+viewerToken,cookie:""}
  const read={account:viewer.id,id:remote,media:true}
  assert.deepEqual((await api("sync/tree",read,limited)).tree.objects,[])
  await api("sync/tree",{...read,object:obj.uid,file:0},limited,404)
  await api("trees/"+remote+"/media/"+obj.files[0].attachment,null,{},403)
  cookie=ownerCookie
  const item={person:snapshot.tree.people[0].id,name:"note.txt",content:Buffer.from("Story").toString("base64")}
  const sync=await pull({uploads:[item]})
  assert.equal((await pull({uploads:[item]})).revision,sync.revision)
  const note=sync.tree.objects.at(-1).files[0]
  assert.equal((await api(`trees/${remote}/media/${note.attachment}`)).toString(),"Story")
  const db=new DatabaseSync(root+"/data/family.sqlite3",{readOnly:true})
  for(const sql of ["SELECT count(*) AS n FROM originals","SELECT count(*) AS n FROM attachments WHERE content<>''",
    "SELECT count(*) AS n FROM media,json_each(media.record,'$.files') AS f WHERE json_extract(f.value,'$.content')<>''"]){
    assert.equal(db.prepare(sql).get().n,0)
  }
  db.close()
  // Losing one R2 object must not prevent on-demand access to its sibling.
  await bucket.delete("attachments/"+hash(remote+":"+obj.files[1].attachment))
  await pull({object:obj.uid,file:1},500)
  assert.ok((await pull({object:obj.uid,file:0})).content)
  await remove(remote)
  assert.equal((await bucket.list()).objects.length,0)
  console.log("Production R2 emulation passed: migration, web and desktop GEDZIP, per-file and offline sync, retry, deletion")
}finally{await stop();await mf.dispose()}
