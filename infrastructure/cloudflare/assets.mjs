// Deliberate allowlist: never publish dev scripts, tests or workspace files.
import { copyFileSync, mkdirSync, rmSync, readFileSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"
import { dirname, join } from "node:path"
const out = ".cloudflare/public"
rmSync(out,{recursive:true,force:true})
function copy(source,dest) {
  const path = join(out,dest)
  mkdirSync(dirname(path),{recursive:true})
  copyFileSync("../../"+source,path)
}
for (const file of [
  "index.html","account.js","tree.js","numbering.js","person-form.js","editor.js","dates.js","find.js","map.js","world.tsv","lists.js","layout.js","media.js","style.css","account.css",
  "example.ged","media/clara.jpg","media/james.jpg","media/piano.wav","media/reunion.txt"
]) copy("apps/web/"+file,file)
for (const file of ["favicon.png","apple-touch-icon.png","branchfolk-192.png"])
  copy("branding/"+file,"branding/"+file)
copy("branding/favicon.ico","favicon.ico")

// Compile the checked-in D1 migration to an allowlist of tables and columns.
// The local D1 emulator runs the same migration used by cf d1 migrations.
const source = readFileSync("migrations/0001_branchfolk.sql","utf8")
const schema = new DatabaseSync(":memory:")
schema.exec(source)
const tables = {}
for (const {name} of schema.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name!='branchfolk_state'").all()) {
  const fields=schema.prepare("SELECT name,pk FROM pragma_table_info(?) ORDER BY cid").all(name)
  tables[name]={
    columns:fields.map(f=>f.name),
    keys:fields.filter(f=>f.pk).sort((a,b)=>a.pk-b.pk).map(f=>f.name)
  }
}
schema.close()
const migration=source.split("\n").filter(line=>line && !line.startsWith("--"))
writeFileSync(".cloudflare/d1-schema.ts",`export const tables = ${JSON.stringify(tables)}\nexport const migration = ${JSON.stringify(migration)}\n`)
