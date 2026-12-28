import {expect,test} from "bun:test"
import {mkdtempSync,rmSync} from "node:fs"
import {createServer} from "node:net"
import {once} from "node:events"
import {createInterface} from "node:readline"
import {Client} from "@modelcontextprotocol/sdk/client/index.js"
import {StdioClientTransport} from "@modelcontextprotocol/sdk/client/stdio.js"

test("desktop stdio helper uses the approved mode and ends with its socket",async()=>{
  const root=mkdtempSync(".mcp-test-")
  const id="93263e34-72cc-4391-a045-cbe619441192"
  const server=createServer()
  try {
    server.listen(root+"/mcp.sock")
    await once(server,"listening")
    for(const mode of ["read","edit"]) {
      const client=new Client({name:"test",version:"1"})
      const connection=once(server,"connection")
      const start=client.connect(new StdioClientTransport({
        command:process.execPath,args:[import.meta.dir+"/desktop.ts"],
        env:{FAMILY_DESKTOP_DATA:root}
      }))
      const [socket]=await connection
      try {
        socket.write(mode+"\n")
        await start
        const tools=(await client.listTools()).tools.map(t=>t.name)
        expect(tools.includes("update_person")).toBe(mode==="edit")
        const lines=createInterface({input:socket})[Symbol.asyncIterator]()
        const list=client.callTool({name:"list_trees",arguments:{}})
        expect(JSON.parse((await lines.next()).value??"")).toEqual({tree:""})
        socket.write("[]\n")
        expect((await list).isError).toBeFalsy()
        const get=client.callTool({name:"get_tree",arguments:{treeId:id}})
        expect(JSON.parse((await lines.next()).value??"")).toEqual({tree:id})
        socket.write("403\n")
        expect((await get).isError).toBe(true)
        const closed=new Promise<void>(resolve=>{client.onclose=resolve})
        socket.end()
        await closed
      } finally {
        socket.destroy()
        await client.close()
      }
    }
  } finally {
    server.close()
    rmSync(root,{force:true,recursive:true})
  }
})
