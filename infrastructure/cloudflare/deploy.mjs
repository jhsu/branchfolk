// Keep deployment and its prerequisites in the same explicitly selected account.
// All remote writes happen only on a real deploy.
import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { existsSync, mkdirSync, writeFileSync, statSync, readFileSync } from "node:fs"

const mode = process.argv[2]
const args = process.argv.slice(3)
if (!["production","staging"].includes(mode) || args.some(a=>a!=="--dry-run"))
  throw Error("Expected production or staging and optional --dry-run")
const prod = mode==="production"
const name = prod ? "branchfolk" : "branchfolk-staging"
const bucket = name+"-media"
const account = "7baf58450cc1cb43e5a20c99d24edce3"
const store = "48f41e28ccbd4527989a3e003f417ad9"
if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_ACCOUNT_ID!==account)
  throw Error("Unexpected Cloudflare account")
process.env.CLOUDFLARE_ACCOUNT_ID=account

function run(command,params) {
  const result=spawnSync(command,params,{stdio:"inherit"})
  if (result.status!==0) process.exit(result.status??1)
}

function query(params,missing) {
  const result=spawnSync("cf",params,{encoding:"utf8"})
  if (result.status===0) return JSON.parse(result.stdout)
  if (missing) {
    for (const line of (result.stderr+result.stdout).split("\n")) {
      if (!line.startsWith("{")) continue
      const {error}=JSON.parse(line)
      if (error?.status===404 && error.errors?.some(e=>e.code===missing)) return null
    }
  }
  throw Error(`Cloudflare ${params.slice(0,3).join(" ")} failed. Check cf auth whoami and account permissions.`)
}

delete process.env.BRANCHFOLK_D1_ID
run("node",["assets.mjs"])
run("cf",["workers","types","--mode",mode])
run("tsc",["--noEmit"])
const deploy=["deploy","--mode",mode]
if (!args.includes("--dry-run")) {
  if (prod) {
    const secrets=query(["secrets-store","secrets","list","--store-id",store,"--search","BRANCHFOLK_PRODUCTION_GOOGLE"])
    for(const key of ["ID","SECRET"]) {
      if (!secrets.some(s=>s.name===`BRANCHFOLK_PRODUCTION_GOOGLE_CLIENT_${key}` && s.status==="active" && s.scopes.includes("workers")))
        throw Error(`Google client ${key} is missing or inactive`)
    }
  }
  const current=query(["workers","secrets","list","--worker",name],10007)
  if (process.env.GITHUB_ACTIONS && !current?.some(s=>s.name==="SETUP_CODE"))
    throw Error("Run the first deploy locally to keep the administrator setup code on your Mac.")
  const database = name+"-db"
  const found = query(["d1","list","--name",database]).find(db=>db.name===database)
  if (!found && current) throw Error("Existing Worker has no matching D1 database. Check storage before deploying.")
  const db = found ?? query(["d1","create","--name",database])
  if (!db.uuid) throw Error("D1 database ID missing")
  process.env.BRANCHFOLK_D1_ID=db.uuid
  const existing=query(["r2","buckets","get",bucket],10006)
  if (!existing) {
    if (current) throw Error("Existing Worker has no media bucket. Check storage before deploying.")
    run("cf",["r2","buckets","create","--name",bucket])
  }
  const managed=query(["r2","buckets","domains","managed","get",bucket])
  const custom=query(["r2","buckets","domains","custom","list","--bucket-name",bucket])
  if (managed.enabled!==false || (custom.domains??custom).length!==0)
    throw Error(`${bucket} must be private`)
  run("cf",["d1","migrations","apply",db.uuid,"--dir","migrations"])
  if (!current?.some(s=>s.name==="SETUP_CODE")) {
    const file=`.cloudflare/bootstrap/${mode}.json`
    mkdirSync(".cloudflare/bootstrap",{recursive:true,mode:0o700})
    if (!existsSync(file)) writeFileSync(file, JSON.stringify({SETUP_CODE:randomBytes(32).toString("hex")}),{flag:"wx",mode:0o600})
    if ((statSync(file).mode&0o077) || !/^[a-f0-9]{64}$/.test(JSON.parse(readFileSync(file)).SETUP_CODE))
      throw Error("Invalid or insecure bootstrap file")
    deploy.push("--secrets-file",file)
    console.log(`First administrator: read SETUP_CODE from ${file} privately, then remove the file after signup.`)
  }
}
run("cf",[...deploy,...args])
