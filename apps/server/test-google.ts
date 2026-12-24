import {Database} from "bun:sqlite"
import assert from "node:assert/strict"
import {googleEnv} from "../../infrastructure/cloudflare/google-env"

const root=process.argv[2], origin="http://127.0.0.1:42861"
const code=crypto.randomUUID(),password="demo-test-only-password"
const clientId="test.apps.googleusercontent.com",secret="secret+&test"
const bindings={
  GOOGLE_CLIENT_ID:{get:async()=>clientId},
  GOOGLE_CLIENT_SECRET:{get:async()=>secret},
}
assert.deepEqual(await googleEnv({}),{})
await assert.rejects(googleEnv({GOOGLE_CLIENT_ID:bindings.GOOGLE_CLIENT_ID}))
await assert.rejects(googleEnv({...bindings,GOOGLE_CLIENT_SECRET:{get:async()=>""}}))
const oauth=await googleEnv(bindings)
const challenge=(verifier:string)=>new Bun.CryptoHasher("sha256").update(verifier).digest("base64url")
const codes=new Map<string,string>()
const provider=Bun.serve({hostname:"127.0.0.1",port:42860,async fetch(req){
  if(new URL(req.url).pathname==="/token"){
    const params=new URLSearchParams(await req.text())
    assert.equal(params.get("grant_type"),"authorization_code")
    assert.equal(params.get("client_id"),clientId)
    assert.equal(params.get("client_secret"),secret)
    assert.equal(params.get("redirect_uri"),origin+"/oauth/google/callback")
    const code=params.get("code")!
    if(codes.get(code)!==challenge(params.get("code_verifier")!)) return new Response(null,{status:400})
    codes.delete(code)
    return Response.json({access_token:code.split("/")[0],id_token:"ignored",expires_in:3600,token_type:"Bearer"})
  }
  const sub=req.headers.get("authorization")?.split(" ")[1]
  return Response.json({sub,email:"same@example.org",email_verified:sub!=="unverified",picture:"ignored"})
}})
const server=Bun.spawn([root+"/server"],{env:{...process.env,PORT:"42861",FAMILY_DATA:root+"/data",FAMILY_SETUP_CODE:code,
  FAMILY_PUBLIC_ORIGIN:undefined,FAMILY_SMOKE:undefined,FAMILY_REQUIRE_R2:undefined,R2_ACCOUNT_ID:undefined,R2_ACCESS_KEY_ID:undefined,
  R2_BUCKET:undefined,R2_SECRET_ACCESS_KEY:undefined,...oauth},stderr:"pipe"})
function browser(){
  const cookies=new Map<string,string>()
  async function api(path:string,data?:object,status=200) {
    const r=await fetch(origin+"/api/"+path,{method:data?"POST":"GET",headers:{origin,cookie:[...cookies].map(([k,v])=>`${k}=${v}`).join("; ")},body:JSON.stringify(data)})
    for(const cookie of r.headers.getSetCookie()){
      const [name,value]=cookie.split(";")[0].split("=")
      cookies.set(name,value)
    }
    const text=await r.text()
    assert.equal(r.status,status,`${path}: ${text.slice(0,140)}`)
    assert.ok(!text.includes(secret))
    if(text && r.headers.get("content-type")?.includes("application/json"))return JSON.parse(text)
  }
  async function start(sub:string,mode="login",fields={}){
    const state=await api("google/start",{mode,...fields})
    assert.equal(state.client,clientId)
    assert.equal(state.redirect,origin+"/oauth/google/callback")
    assert.equal(state.challenge,challenge(cookies.get("family_google")!))
    const code=sub+"/+&"+crypto.randomUUID()
    codes.set(code,state.challenge)
    return {state:state.state,code}
  }
  return {api,start}
}

try{
  await server.stderr.getReader().read()
  const admin=browser(),guest=browser(),other=browser()
  assert.equal(await admin.api("google"),true)
  const owner=await admin.api("register",{username:"owner",password,code})
  const tree=await admin.api("example",{})
  await admin.api("google/start",{mode:"link",password:"bad"},403)
  const link=await admin.start("one","link",{password})
  await other.api("google/finish",link,403)
  await admin.api("google/finish",{...link,state:"b".repeat(64)},403)
  const linked=await admin.api("google/finish",link)
  assert.equal(linked.id,owner.id)
  assert.ok(linked.google && linked.local)
  await admin.api("google/finish",link,403)
  await admin.api("logout",{},204)
  assert.equal((await admin.api("google/finish",await admin.start("one"))).id,owner.id)
  await guest.api("google/finish",await guest.start("other"),403)
  await guest.api("google/finish",await guest.start("unverified"),403)
  const expired=await guest.start("one")
  const db=new Database(root+"/data/family.sqlite3")
  db.run("UPDATE google_flows SET expires=0")
  db.close()
  await guest.api("google/finish",expired,403)
  const invite=()=>admin.api(`trees/${tree.id}/members`,{username:"friend",policy:{role:"viewer",read:{everyone:true}}},201)
  const fields={username:"friend",...await invite()}
  const stale=await guest.start("two","join",fields)
  Object.assign(fields,await invite())
  await guest.api("google/finish",stale,403)
  await guest.api("google/finish",await guest.start("one","join",fields),409)
  const joined=await guest.api("google/finish",await guest.start("two","join",fields))
  assert.ok(joined.google && !joined.admin && !joined.local)
  assert.equal((await guest.api("trees"))[0].role,"viewer")
  await guest.api("google/start",{mode:"unlink",password},403)
  await admin.api("accounts",{username:"friend",disabled:true},204)
  await guest.api("google/finish",await guest.start("two"),403)
  await admin.api("google/start",{mode:"unlink",password})
  await other.api("google/finish",await other.start("one"),403)
  const pending=await admin.start("three","link",{password})
  await admin.api("logout",{},204)
  await admin.api("google/finish",pending,403)
  console.log("Google OAuth: linking, login, invitations, account isolation, revocation, PKCE and replay checks passed")
}finally{server.kill();provider.stop(true)}
