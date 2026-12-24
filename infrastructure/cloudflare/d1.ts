import { migration, tables } from "./.cloudflare/d1-schema"

// D1 owns the relational data. The container may only read fixed tables and
// submit values for those tables; it never sends executable SQL.
type Table = keyof typeof tables
type Change = [Table, "put" | "delete", ...unknown[]]
const conflict = () => new Response(null,{status:409})

export async function d1Request(db: D1Database, req: Request, local: boolean): Promise<Response> {
  const path = new URL(req.url).pathname
  if (path === "/d1/open" && req.method === "GET") {
    if (local && !(await db.prepare("SELECT 1 FROM sqlite_master WHERE name='branchfolk_state'").first())) {
      await db.batch(migration.map(sql=>db.prepare(sql)))
    }
    return version(db)
  }
  if (path === "/d1/version" && req.method === "GET") return version(db)

  const read = /^\/d1\/read\/([a-z_]+)\/(\d+)$/.exec(path)
  if (read && req.method === "GET" && Object.hasOwn(tables,read[1])) {
    const table = read[1] as Table
    const columns = tables[table].columns.join(",")
    const after = Number(read[2])
    // Bound each cold-start page by bytes as well as rows. Start at the
    // last rowid, so gaps left by deleted records are harmless.
    const size = tables[table].columns.map(c=>`coalesce(length(cast(${c} AS blob)),0)`).join("+")
    const page = await db.prepare(`SELECT rowid AS id, ${size} AS bytes FROM ${table} WHERE rowid>? ORDER BY rowid LIMIT 500`)
      .bind(after).all<{id:number,bytes:number}>()
    if (!page.results.length) return Response.json([])
    let bytes=0, last=after
    for (const row of page.results) {
      if (bytes && bytes+row.bytes>1_500_000) break
      last=row.id
      bytes+=row.bytes
    }
    const rows = await db.prepare(`SELECT rowid AS __cursor,${columns} FROM ${table} WHERE rowid>? AND rowid<=? ORDER BY rowid`)
      .bind(after,last).raw()
    return Response.json(rows)
  }
  const commit = /^\/d1\/commit\/(\d+)$/.exec(path)
  if (!commit || req.method!=="POST") return conflict()
  const changes:Change[] = await req.json()
  if (!Array.isArray(changes) || !changes.length) return conflict()
  // The CHECK constraint aborts the entire D1 batch on a stale generation.
  // A missing state row must also fail, never silently initialize a new DB.
  const statements = [db.prepare(`INSERT OR REPLACE INTO branchfolk_state(id,revision)
    VALUES(1,coalesce((SELECT revision+1 FROM branchfolk_state WHERE id=1 AND revision=?),-1))`).bind(Number(commit[1]))]
  for (let i=0;i<changes.length;) {
    const [table,op] = changes[i]
    if (!Object.hasOwn(tables,table) || (op!=="put" && op!=="delete")) return conflict()
    const {columns,keys} = tables[table]
    const rows:string[]=[]
    let size=0
    while (i<changes.length && changes[i][0]===table && changes[i][1]===op) {
      const row = changes[i].slice(2)
      if (row.length!==(op==="put"?columns:keys).length) return conflict()
      const text=JSON.stringify(row)
      const bytes=new TextEncoder().encode(text).length
      if (size && size+bytes>1_500_000) break
      rows.push(text)
      size+=bytes+1
      i++
    }
    const extract = (_:string,i:number)=>`json_extract(value,'$[${i}]')`
    // Preserve rowids (tree order) on updates. A different primary key with
    // the same invitation or proposal slot still uses REPLACE semantics.
    const updates = columns.filter(c=>!keys.includes(c)).map(c=>`${c}=excluded.${c}`)
    const upsert = updates.length ? `UPDATE SET ${updates.join(",")}` : "NOTHING"
    const sql = op==="put"
      ? `INSERT OR REPLACE INTO ${table}(${columns.join(",")}) SELECT ${columns.map(extract)} FROM json_each(?) WHERE true ON CONFLICT(${keys.join(",")}) DO ${upsert}`
      : `DELETE FROM ${table} WHERE (${keys.join(",")}) IN (SELECT ${keys.map(extract)} FROM json_each(?))`
    statements.push(db.prepare(sql).bind(`[${rows.join(",")}]`))
  }
  await db.batch(statements)
  return new Response(null)
}

async function version(db:D1Database) {
  const n=await db.prepare("SELECT revision FROM branchfolk_state WHERE id=1").first<number>("revision")
  if (n===null) return conflict()
  return new Response(String(n))
}
