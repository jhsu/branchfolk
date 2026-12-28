import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js"
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js"
import type {CallToolResult} from "@modelcontextprotocol/sdk/types.js"
import {z} from "zod"
import {findPeople} from "../web/find.js"
import {indexCodes} from "../web/numbering.js"

const treeId=z.string().uuid().describe("Tree ID from list_trees")
const personId=z.string().uuid().describe("Stable person ID from get_tree or search_people")
const page={
  offset:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0),
  limit:z.number().int().min(1).max(100).default(25)
}
const revision=z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)
const details=z.strictObject({
  name:z.string().trim().min(1).max(200),
  birth:z.string().trim().max(200),
  birthplace:z.string().trim().max(512),
  death:z.string().trim().max(200),
  deathplace:z.string().trim().max(512),
  deceased:z.boolean()
})
type Core=z.infer<typeof details>
type Person=Core & {
  uid:string; id:string; sex:string; aliases:string[]; editable:boolean; suggestible:boolean
  parents:number[]; children:number[]; partners:number[]; siblings:number[]
  events:{tag:string;label:string;value:string;date:string;place:string}[]
  numbering:{name:string;recorded:string;calculated:string}[]
}
type Snapshot={
  id:string; title:string; revision:number; role:string
  tree:{people:Person[]}
  numbering:Parameters<typeof indexCodes>[1]
}
type Listing={id:string;title:string;revision:number;role:string;people:number|null}

export class ToolError extends Error {}
async function result(run:()=>Promise<object>):Promise<CallToolResult> {
  try {
    const data=await run()
    return {content:[{type:"text",text:JSON.stringify(data)}]}
  } catch(error) {
    const text=error instanceof ToolError ? error.message :
      "Branchfolk request failed. Check the server and re-read the person before retrying a write."
    return {isError:true,content:[{type:"text",text}]}
  }
}

function paginate<T>(rows:T[],offset:number,limit:number) {
  const end=offset+limit
  return {total:rows.length,nextOffset:end<rows.length?end:null,items:rows.slice(offset,end)}
}

function core(p:Person):Core {
  const {name,birth,birthplace,death,deathplace,deceased}=p
  return {name,birth,birthplace,death,deathplace,deceased}
}

function personIn(snapshot:Snapshot,id:string) {
  const person=snapshot.tree.people.find(p=>p.uid===id)
  if(!person) throw new ToolError("Person unavailable or access denied.")
  return person
}

function metadata({id,title,role,revision}:Snapshot) {
  return {treeId:id,title,role,revision}
}

export function createServer(url:string,token:string) {
  const base=new URL(url)
  const local=["127.0.0.1","localhost","[::1]"].includes(base.hostname)
  if((base.protocol!=="https:" && !(local && base.protocol==="http:")) ||
      base.username || base.password || base.pathname!=="/" || base.search || base.hash)
    throw new Error("Expected an HTTPS origin or local loopback origin.")
  if(!/^bf_(edit|read)_[0-9a-f]{64}$/.test(token)) throw new Error("Invalid MCP token.")
  const writable=token.startsWith("bf_edit_")

  // Never accept caller-supplied destinations, credentials, or raw HTTP requests.
  async function request<T>(path:string,body?:object):Promise<T> {
    const res=await fetch(`${base.origin}/api/trees${path}`,{
      method:body?"POST":"GET",redirect:"error",signal:AbortSignal.timeout(30000),
      headers:{Authorization:`Bearer ${token}`,Origin:base.origin,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined
    })
    if(res.status===202) return {status:"submitted_for_review"} as T
    if(!res.ok) {
      const errors:Record<number,string>={
        401:"MCP access expired, revoked or denied. Check the token in Account settings.",
        403:"Access denied or tree unavailable.",
        409:"Tree changed. Re-read the person and review the changes before retrying.",
        422:"Invalid profile. Check date and place lengths and deceased status."
      }
      throw new ToolError(errors[res.status]??`Branchfolk returned HTTP ${res.status}.`)
    }
    return await res.json() as T
  }
  return treeServer(request,writable,false)
}

export function treeServer(request:<T>(path:string,body?:object)=>Promise<T>,writable:boolean,desktop:boolean) {
  const server=new McpServer({name:"branchfolk",version:"1.0.0"})
  // Always start with a freshly projected snapshot: grants can change without
  // a tree revision bump. Relationship indices are local to this projection.
  const snapshot=(id:string)=>request<Snapshot>(`/${id}`)
  function summary(p:Person) {
    return {personId:p.uid,recordId:p.id,name:p.name,birth:p.birth,death:p.death,
      access:!writable?"read":p.editable?"edit":p.suggestible?"suggest":"read"}
  }
  function relations(p:Person,people:Person[]) {
    const ids=(indices:number[])=>indices.map(i=>people[i].uid)
    return {parents:ids(p.parents),partners:ids(p.partners),children:ids(p.children),siblings:ids(p.siblings)}
  }
  const read={readOnlyHint:true,openWorldHint:false}
  server.registerTool("list_trees",{
    description:desktop?"List local, unlinked trees on this Mac.":"List the signed-in account's active family trees and roles. Counts may be hidden.",
    inputSchema:page,annotations:read
  },({offset,limit})=>result(async()=>{
    const trees=await request<Listing[]>("")
    return paginate(trees.map(({id,title,role,revision,people})=>({treeId:id,title,role,revision,people})),offset,limit)
  }))
  server.registerTool("get_tree",{
    description:"Page through visible people and their family links. Relationships contain stable person IDs.",
    inputSchema:{treeId,...page},annotations:read
  },({treeId,offset,limit})=>result(async()=>{
    const tree=await snapshot(treeId)
    const people=tree.tree.people
    const slice=paginate(people,offset,limit)
    return {...metadata(tree),...slice,items:slice.items.map(p=>({...summary(p),...relations(p,people)}))}
  }))
  server.registerTool("search_people",{
    description:"Search visible people by display name, other names, family code, place or record ID.",
    inputSchema:{treeId,query:z.string().trim().min(1).max(200),...page},annotations:read
  },({treeId,query,offset,limit})=>result(async()=>{
    const tree=await snapshot(treeId)
    const people=tree.tree.people
    indexCodes(people,tree.numbering)
    const slice=paginate<number>(findPeople(people,query),offset,limit)
    return {...metadata(tree),...slice,items:slice.items.map(i=>summary(people[i]))}
  }))
  server.registerTool("get_person",{
    description:"Read a visible profile, events, aliases, family codes, relatives, access and current tree revision.",
    inputSchema:{treeId,personId},annotations:read
  },({treeId,personId})=>result(async()=>{
    const tree=await snapshot(treeId)
    const people=tree.tree.people
    const p=personIn(tree,personId)
    indexCodes(people,tree.numbering)
    return {...metadata(tree),...summary(p),...core(p),sex:p.sex,aliases:p.aliases,
      codes:p.numbering.map(({name,recorded,calculated})=>({name,recorded,calculated})),
      events:p.events.map(({tag,label,value,date,place})=>({tag,label,value,date,place})),
      ...relations(p,people)}
  }))
  if(writable) server.registerTool("update_person",{
    description:"After get_person, apply only the requested profile fields using its revision. Empty strings clear optional values. Death details require deceased=true. Contributor edits replace the pending suggestion for this person, subject to review.",
    inputSchema:{treeId,personId,revision,changes:details.partial().refine(v=>Object.keys(v).length>0,"Provide at least one field.")},
    annotations:{readOnlyHint:false,destructiveHint:true,openWorldHint:false,idempotentHint:false}
  },({treeId,personId,revision,changes})=>result(async()=>{
    const tree=await snapshot(treeId)
    const p=personIn(tree,personId)
    if(!p.editable && !p.suggestible) throw new ToolError("You cannot edit this person.")
    if(tree.revision!==revision) throw new ToolError("Tree changed. Re-read the person before editing.")
    const next={...core(p),...changes}
    if(!next.deceased && (next.death || next.deathplace)) throw new ToolError("Set deceased to true or clear death and deathplace.")
    const saved=await request<{status?:"submitted_for_review";revision:number}>(`/${treeId}/details`,{
      id:p.uid,revision,details:next
    })
    return {treeId,personId,status:saved.status??"updated",revision:saved.revision??revision}
  }))
  return server
}

if(import.meta.main) {
  try {
    const server=createServer(process.env.BRANCHFOLK_URL??"http://127.0.0.1:3070",process.env.BRANCHFOLK_MCP_TOKEN??"")
    await server.connect(new StdioServerTransport())
  } catch {
    console.error("Cannot start Branchfolk MCP. Check BRANCHFOLK_URL and BRANCHFOLK_MCP_TOKEN.")
    process.exitCode=1
  }
}
