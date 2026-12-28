import {connect} from "node:net"
import {createInterface} from "node:readline"
import {homedir} from "node:os"
import {join} from "node:path"
import {StdioServerTransport} from "@modelcontextprotocol/sdk/server/stdio.js"
import {ToolError,treeServer} from "./server"

const root=process.env.FAMILY_DESKTOP_DATA||join(homedir(),"Library/Application Support/Branchfolk")
const socket=connect(join(root,"mcp.sock"))
const lines=createInterface({input:socket,crlfDelay:Infinity})[Symbol.asyncIterator]()
const stop=()=>{
  console.error("Open Branchfolk and approve the local MCP connection on your Mac.")
  process.exit(1)
}
socket.on("error",stop)
process.stdin.on("end",()=>process.exit(0))
socket.on("close",()=>process.exit(0))

async function start() {
  const mode=(await lines.next()).value
  if(mode!=="read" && mode!=="edit") return stop()
  // The desktop worker answers in order, including concurrent MCP calls.
  async function request<T>(path:string,edit?:object):Promise<T> {
    socket.write(JSON.stringify({tree:path.split("/")[1]??"",edit})+"\n")
    const {value}=await lines.next()
    if(!value) throw new ToolError("Branchfolk disconnected.")
    const reply=JSON.parse(value)
    if(typeof reply==="number") {
      if(reply===409) throw new ToolError("Tree changed. Re-read the person before editing.")
      if(reply===422) throw new ToolError("Invalid profile. Check the dates, places and deceased status.")
      throw new ToolError("Local tree unavailable or access denied.")
    }
    return reply
  }
  await treeServer(request,mode==="edit",true).connect(new StdioServerTransport())
}

start().catch(stop)
