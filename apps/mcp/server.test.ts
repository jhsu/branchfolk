import {expect,test} from "bun:test"
import {Client} from "@modelcontextprotocol/sdk/client/index.js"
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js"
import {fixture} from "../web/server-fixture"
import {createServer} from "./server"

test("rejects insecure remote origins, paths and ordinary session tokens",()=>{
  const token="bf_read_"+"a".repeat(64)
  for(const url of ["http://example.com","https://example.com/api","https://user@example.com"])
    expect(()=>createServer(url,token)).toThrow()
  expect(()=>createServer("https://branchfolk.com","a".repeat(64))).toThrow()
})

test("stdio tools enforce token scope, current membership, per-person permissions and review",async()=>{
  const f=await fixture()
  const owner=f.client(),member=f.client()
  const clients:Client[]=[]
  async function connect(token:string) {
    const client=new Client({name:"test",version:"1"})
    clients.push(client)
    await client.connect(new StdioClientTransport({
      command:process.execPath,args:[import.meta.dir+"/server.ts"],
      env:{BRANCHFOLK_URL:f.origin,BRANCHFOLK_MCP_TOKEN:token}
    }))
    const call=(name:string,args:Record<string,unknown>={})=>client.callTool({name,arguments:args})
    async function read(name:string,args:Record<string,unknown>={}) {
      const response=await call(name,args)
      expect(response.isError).toBeFalsy()
      const content=response.content as {text:string}[]
      return JSON.parse(content[0].text)
    }
    return {client,call,read}
  }
  try {
    const password="testing-credentials-only"
    await owner("register",{username:"owner",password,code:f.code})
    const {id:treeId,tree}= (await owner("example",{})).data
    const path="trees/"+treeId
    const [first,parent,hidden]=tree.people
    const grant=(role:string)=>owner(path+"/members",{username:"guest",policy:{
      role,read:{people:[first.uid,parent.uid]},edit:{people:[first.uid]},sync:false,media:false
    }})
    const invite=await grant("editor")
    expect((await member("register",{username:"guest",password,code:invite.data.code})).status).toBe(200)
    const issue=async(mode:string)=>(await member("mcp/access",{mode})).data.token
    const readToken=await issue("read")
    const readonly=await connect(readToken)
    expect((await readonly.client.listTools()).tools.map(t=>t.name)).not.toContain("update_person")
    expect((await readonly.read("list_trees")).items).toMatchObject([{treeId,role:"editor",people:null}])
    const getArgs={treeId,personId:first.uid}
    expect((await readonly.read("get_person",getArgs)).access).toBe("read")
    const direct=(token:string,endpoint:string,body?:object)=>fetch(f.origin+"/api/"+endpoint,{
      method:body?"POST":"GET",headers:{origin:f.origin,Authorization:`Bearer ${token}`,"Content-Type":"application/json"},
      body:body?JSON.stringify(body):undefined
    })
    expect((await direct(readToken,path+"/details",{})).status).toBe(401)
    const ownerToken=(await owner("mcp/access",{mode:"edit"})).data.token
    const ownerRead=await (await direct(ownerToken,path)).json() as typeof tree
    expect(ownerRead.tree.objects).toEqual([])
    expect(ownerRead.tree.people[0].media).toEqual([])
    const forbidden={id:first.uid,revision:0,details:{name:"Changed",birth:"",birthplace:"",death:"",deathplace:"",deceased:false}}
    expect((await direct(ownerToken,path+"/details",{...forbidden,links:[{other:parent.uid,relation:"partner"}]})).status).toBe(403)
    expect((await direct(ownerToken,path+"/details",{...forbidden,details:{...forbidden.details,extended:true}})).status).toBe(403)
    const editToken=await issue("edit")
    expect((await readonly.call("list_trees")).isError).toBe(true)
    const mcp=await connect(editToken)
    expect((await direct(editToken,"mcp/access",{mode:"edit"})).status).toBe(401)
    expect((await direct(editToken,path+"/members")).status).toBe(401)
    expect((await direct(editToken,"sync/trees")).status).toBe(401)
    expect((await direct(editToken,path+"/details",{id:first.uid,revision:0,links:[{other:parent.uid,relation:"partner"}]})).ok).toBe(false)
    const page=await mcp.read("get_tree",{treeId,limit:1})
    expect(page).toMatchObject({total:2,nextOffset:1,items:[{personId:first.uid,parents:[parent.uid],access:"edit"}]})
    expect(JSON.stringify(page)).not.toContain(hidden.uid)
    expect((await mcp.read("search_people",{treeId,query:"Portland"})).items[0].personId).toBe(first.uid)
    expect((await mcp.read("search_people",{treeId,query:hidden.name})).items).toEqual([])
    expect((await mcp.call("get_person",{treeId,personId:hidden.uid})).isError).toBe(true)
    const update={...getArgs,revision:page.revision,changes:{birthplace:"Cork"}}
    expect((await mcp.call("update_person",{...update,personId:parent.uid})).isError).toBe(true)
    expect((await mcp.call("update_person",{...update,changes:{editable:true}})).isError).toBe(true)
    expect(await mcp.read("update_person",update)).toMatchObject({status:"updated",revision:1})
    expect((await mcp.call("update_person",update)).isError).toBe(true)
    const person=await mcp.read("get_person",getArgs)
    expect(person).toMatchObject({birthplace:"Cork",birth:first.birth,name:first.name,parents:[parent.uid]})
    expect(person.events[0].tag).toBe("GRAD")
    const suggestion={...getArgs,revision:1,changes:{name:"Proposed"}}
    await grant("viewer")
    expect((await mcp.call("update_person",suggestion)).isError).toBe(true)
    await grant("contributor")
    expect(await mcp.read("update_person",suggestion)).toMatchObject({status:"submitted_for_review",revision:1})
    expect((await mcp.read("get_person",getArgs)).name).toBe(first.name)
    expect((await owner(path+"/proposals")).data[0].details.name).toBe("Proposed")
    await owner(path+"/remove",{username:"guest"})
    expect((await mcp.read("list_trees")).items).toEqual([])
    expect((await mcp.call("get_tree",{treeId})).isError).toBe(true)
    expect((await member("mcp/access",{mode:"revoke"})).status).toBe(204)
    expect((await mcp.call("list_trees")).isError).toBe(true)
  } finally {
    await Promise.allSettled(clients.map(c=>c.close()))
    await f.close()
  }
},15000)
