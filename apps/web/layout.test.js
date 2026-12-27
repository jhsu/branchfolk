import {test, expect} from "bun:test"
import {bloodline, familyFan, layout, listLayout, directLine, bounds, route, connector, W, H} from "./layout.js"

function family(parents) {
  const people = parents.map(ids => ({parents:ids, children:[]}))
  people.forEach((p,i) => p.parents.forEach(id => people[id].children.push(i)))
  return people
}

test("list shows disconnected members and only links between selected people", () => {
  const people=family([[1,2],[3],[],[],[]])
  const members=new Set([0,2,3,4])
  const {nodes,edges}=listLayout(people,members)
  expect([...nodes.keys()]).toEqual([...members])
  expect(edges.map(e=>[e.from.id,e.to.id])).toEqual([[0,2]])
  expect(nodes.get(2).y).toBeLessThan(nodes.get(0).y)
  members.delete(2)
  expect(listLayout(people,members).edges).toHaveLength(0)
  members.add(1)
  expect(listLayout(people,members).edges).toHaveLength(2)
  expect(layout(people,0).nodes.size).toBe(4)
})

test("shared ancestor, siblings and isolated records", () => {
  const people = family([[1,2],[3],[3],[],[1],[]])
  const {nodes, edges} = layout(people,0)
  expect(nodes.size).toBe(5)
  expect(edges.length).toBe(5)
  expect(nodes.get(3).links.length).toBe(2)
  expect(layout(people,5).nodes.size).toBe(1)
  for (const a of nodes.values()) for (const b of nodes.values()) {
    if (a !== b) expect(Math.abs(a.x-b.x) >= W || Math.abs(a.y-b.y) >= H).toBe(true)
  }
})

test("cycles stop and connectors point down into child cards", () => {
  const {nodes, edges} = layout(family([[1],[2],[0]]),0)
  expect(nodes.size).toBe(3)
  expect(edges.length).toBe(3)
  const a = {x:0,y:0}, b = {x:0,y:200}
  expect(connector(a,b,[a,b]).at(-1)).toEqual({x:W/2,y:200})
  for(const e of edges) expect(e.path.length).toBeGreaterThan(1)
  expect(bounds(new Map([[0,a],[1,b]]))).toEqual({left:0,top:0,width:W,height:200+H})
})

test("deep ancestry is iterative", () => {
  const people = family(Array.from({length:10000},(_,i) => i ? [i-1] : []))
  const {nodes} = layout(people,9999)
  expect(nodes.size).toBe(10000)
  expect(nodes.get(0).level).toBe(9999)
})

test("paternal line keeps the selected person's ancestors and children linked through the father",()=>{
  const people=[
    {paternal:[1],children:[2,3,4]},
    {paternal:[5],children:[0]},
    {paternal:[0],sex:"M",children:[]},
    {paternal:[0],sex:"F",children:[]},
    {paternal:[],sex:"M",children:[]},
    {paternal:[1],children:[1]}
  ]
  const line=directLine(people,0,"paternal")
  expect(line.ancestors).toEqual([1,5])
  expect(line.descendants).toEqual([2,3])
  expect(line.cycle).toBe(true)
  expect(line.scene.edges).toHaveLength(4)
})

test("maternal trace includes children of any sex and continues through mothers",()=>{
  const people=[
    {maternal:[1],paternal:[2],children:[3,4,5]},
    {maternal:[],children:[0]}, {children:[0]},
    {maternal:[0],sex:"F",children:[6]},
    {maternal:[0],sex:"M",children:[]},
    {maternal:[0],children:[]},
    {maternal:[3],sex:"F",children:[]}
  ]
  const line=directLine(people,0,"maternal")
  expect(line.ancestors).toEqual([1])
  expect(line.descendants).toEqual([3,4,5,6])
  expect(line.scene.nodes.get(6).level).toBe(-2)
})

test("parent ranks, centered siblings and detours after moving a third card",()=>{
  const scene=layout(family([[1,2],[],[],[1,2]]),0)
  const [a,b,c,d]=[0,1,2,3].map(i=>scene.nodes.get(i))
  expect(b.y).toBeLessThan(a.y)
  expect(c.y).toBe(b.y)
  expect(d.y).toBe(a.y)
  expect(b.x+c.x).toBeCloseTo(a.x+d.x)
  a.y+=300; a.moved=true
  d.x=b.x; d.y=b.y+160; d.moved=true
  route(scene)
  for(const {path,from,to} of scene.edges) {
    expect(path[0]).toEqual({x:to.x+W/2,y:to.y+H})
    expect(path.at(-1)).toEqual({x:from.x+W/2,y:from.y})
    for(let i=1;i<path.length;i++){
      const p=path[i-1],q=path[i]
      expect(p.x===q.x || p.y===q.y).toBe(true)
      for(const n of scene.nodes.values()) {
        expect(Math.max(p.x,q.x)<=n.x || Math.min(p.x,q.x)>=n.x+W ||
          Math.max(p.y,q.y)<=n.y || Math.min(p.y,q.y)>=n.y+H).toBe(true)
      }
    }
  }
})

test("unequal-length paths to one ancestor keep every parent above their child",()=>{
  const scene=layout(family([[1,2],[2],[]]),0)
  for(const e of scene.edges) {
    expect(e.to.y).toBeLessThan(e.from.y)
    expect(e.path.length).toBeGreaterThan(1)
  }
})

test("a partially blocked exit slides along the card; different households use separate ports",()=>{
  const top={x:0,y:0}, bottom={x:0,y:400}, block={x:W/2-15,y:H+12}
  const path=connector(top,bottom,[top,bottom,block])
  expect(path[0].x).toBeLessThan(block.x)
  const {edges}=layout(family([[],[],[],[0,1],[0,2],[0,1]]),0)
  const exit=id=>edges.find(e=>e.from.id===id && e.to.id===0).path[0].x
  expect(exit(3)).toBe(exit(5))
  expect(exit(3)).not.toBe(exit(4))
})

test("interleaved siblings reserve their entire span before track reuse",()=>{
  // Connect the two households via a shared ancestor.
  const connected=layout(family([[3],[4],[3],[5],[5],[]]),0)
  for(const [id,x] of [0,400,800,0,400].entries()) connected.nodes.get(id).x=x
  route(connected)
  const lane=id=>connected.nodes.get(id).track
  expect(lane(0)).toBe(lane(2))
  expect(lane(0)).not.toBe(lane(1))
})

test("fan follows each path for three generations and stops at cyclic links",()=>{
  const people=family([[1,2],[3],[3],[4],[5],[]])
  const fan=familyFan(people,0)
  expect(fan[0].id).toBe(0)
  expect(fan.filter(p=>p.id===3)).toHaveLength(2)
  expect(fan.filter(p=>p.id===4)).toHaveLength(2)
  expect(fan.some(p=>p.id===5)).toBe(false)
  expect(familyFan(people,3).filter(p=>!p.down).map(p=>p.id)).toEqual([3,4,5])
  expect(familyFan(family([[1],[0]]),0).filter(p=>!p.down).map(p=>p.id)).toEqual([0,1])
  expect(familyFan(family([[1,2,3,4],[],[],[],[]]),0)).toHaveLength(5)
})

test("lower fan groups descendants by parent and stops at three rings",()=>{
  const people=family([[1],[],[0],[0],[2],[2],[3],[4],[7]])
  const fan=familyFan(people,0)
  const below=fan.filter(p=>p.down)
  expect(below.map(p=>p.id)).toEqual([2,4,7,5,3,6])
  expect(fan.filter(p=>!p.depth)).toHaveLength(1)
  for(const p of below) {
    const parent=fan.find(n=>n.id===people[p.id].parents[0])
    expect(p.depth).toBe(parent.depth+1)
    if(parent.depth) {
      expect(p.start).toBeGreaterThanOrEqual(parent.start)
      expect(p.end).toBeLessThanOrEqual(parent.end)
    }
  }
  expect(familyFan(people,2).some(p=>p.id===8)).toBe(true)
  expect(familyFan(family([[1],[0]]),0).filter(p=>p.down).map(p=>p.id)).toEqual([1])
})

test("larger descendant groups receive more space without crossing adjacent branches",()=>{
  const fan=familyFan(family([[],[0],[0],[1],[1],[1],[2]]),0)
  const [a,b]=fan.filter(n=>n.depth===1)
  expect(a.end).toBeCloseTo(b.start)
  expect(a.end-a.start).toBeGreaterThan(b.end-b.start)
})

test("the two fan directions have a visible gap on both sides",()=>{
  const fan=familyFan(family([[1,2],[],[],[0],[0],[0]]),0)
  const up=fan.filter(n=>n.depth===1&&!n.down)
  const down=fan.filter(n=>n.down)
  expect(down[0].start-up.at(-1).end).toBeGreaterThan(.2)
  expect(up[0].start+2*Math.PI-down.at(-1).end).toBeGreaterThan(.2)
})

test("bloodline walks both ways without branching into siblings or co-parents",()=>{
  const people=family([[1,2],[3],[3],[],[1],[0,6],[],[5],[7],[8],[0],[0],[0]])
  people[0].partners=[6]
  people[0].siblings=[4]
  people[10].parent_links=[{person:0,pedigree:"ADOPTED"}]
  people[11].parent_links=[{person:0,status:"CHALLENGED"}]
  people[12].parent_links=[{person:0,pedigree:"FOSTER"}]
  const scene=bloodline(people,0)
  expect([...scene.nodes.keys()].sort()).toEqual([0,1,2,3,5,7,8,9])
  expect(scene.edges.length).toBe(8)
  expect(scene.nodes.get(9).level).toBe(-4)
  expect([...bloodline(people,10).nodes.keys()]).toEqual([10])
  expect(bloodline(family([[1],[0],[1]]),0).nodes.size).toBe(3)
})

test("fan filters follow visible links, including birth status in both directions",()=>{
  const people=family([[1,2],[3],[],[],[0],[0]])
  people[0].adoptive=[2]
  people[5].foster=[0]
  expect(familyFan(people,0,{birthOnly:true}).map(n=>n.id)).toEqual([0,1,3,4])
  expect(familyFan(people,0,{members:new Set([0,2,3,5])}).map(n=>n.id)).toEqual([0,2,5])
})

test("editable fan slots attach to the closest known person and respect filters",()=>{
  const people=family([[1],[]])
  const fan=familyFan(people,0,{editable:true})
  expect(fan.filter(n=>n.slot).map(n=>[n.anchor,n.slot])).toEqual([
    [1,"parent"],[1,"parent"],[0,"parent"],[0,"partner"],[0,"child"]
  ])
  for(const options of [{},{editable:true,birthOnly:true},{editable:true,members:new Set([0])}])
    expect(familyFan(people,0,options).some(n=>n.slot)).toBe(false)
})

test("partner sectors cover only their shared children and retain three generations",()=>{
  const people=family([[],[],[],[0,2],[0,1],[0],[4],[6]])
  people[0].partners=[1,2]
  const fan=familyFan(people,0)
  const part=id=>fan.find(n=>n.id===id)
  for(const [partner,child] of [[1,4],[2,3]]) {
    expect(part(partner).depth).toBe(1)
    expect(part(child).depth).toBe(2)
    expect(part(child).start).toBeCloseTo(part(partner).start)
    expect(part(child).end).toBeCloseTo(part(partner).end)
  }
  expect(part(5).start).toBeGreaterThanOrEqual(part(2).end)
  expect(part(7).depth).toBe(4)
})
