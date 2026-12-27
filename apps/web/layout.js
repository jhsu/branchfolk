export const W = 228, H = 88
const STEP = W + 32, ROW = H + 106

// Walk both directions once. A relative shared by several branches gets one
// position. In inconsistent pedigrees the shortest path seeds the generation.
export function layout(people, start, seeds = []) {
  const nodes = new Map(), rows = new Map(), edges = []
  const queue = []
  function add(id, level) {
    if (nodes.has(id)) return
    const node = {id, level, x: 0, y: -level*ROW, links: []}
    nodes.set(id, node)
    queue.push(node)
  }
  add(start, 0)
  for (const id of seeds) add(id,0)
  for (const node of queue) {
    const p = people[node.id]
    for (const id of p.partners||[]) add(id,node.level)
    for (const id of p.siblings||[]) add(id,node.level)
    for (const id of p.parents) add(id, node.level + 1)
    for (const id of p.children) add(id, node.level - 1)
  }
  // Relax generation constraints in topological order. Cycles keep their BFS ranks.
  const ready=[]
  for (const n of queue) {
    n.pending=people[n.id].parents.length
    if (!n.pending) ready.push(n)
  }
  for(const n of ready) for(const id of people[n.id].children) {
    const child=nodes.get(id)
    child.level=Math.min(child.level,n.level-1)
    if (!--child.pending) ready.push(child)
  }
  const origin=nodes.get(start).level
  for (const node of queue) {
    node.level-=origin
    node.y=-node.level*ROW
    if (!rows.has(node.level)) rows.set(node.level,[])
    rows.get(node.level).push(node)
    for (const id of people[node.id].parents) {
      const parent = nodes.get(id)
      const link = {from: node, to: parent}
      node.links.push(link)
      parent.links.push(link)
      edges.push(link)
    }
  }
  const layers=[...rows.keys()].sort((a,b)=>b-a).map(k=>rows.get(k))
  for(const row of layers) row.forEach((n,i)=>n.x=(i-(row.length-1)/2)*STEP)
  // Alternate barycenter ordering and symmetric packing in both directions.
  for(let pass=0;pass<6;pass++) for(const row of layers.reverse()) {
    for(const n of row) {
      const ids=pass%2 ? people[n.id].parents : people[n.id].children
      const others=pass%2 ? people[n.id].children : people[n.id].parents
      if(ids.length) n.target=[...ids,...others].reduce((sum,id)=>sum+nodes.get(id).x,0)/(ids.length+others.length)
      else n.target=n.x
    }
    row.sort((a,b)=>a.target-b.target)
    // Transpose adjacent cards only when the pair's edge inversions decrease.
    for(let k=0;k<6;k++) {
      let changed=false
      for(let i=1;i<row.length;i++){
        const a=row[i-1], b=row[i]
        if(a.links.length*b.links.length>4096) continue
        let gain=0
        for(const kind of ["parents","children"]) for(const u of people[a.id][kind])
          for(const v of people[b.id][kind]) gain+=Math.sign(nodes.get(u).x-nodes.get(v).x)
        if(gain>0) {
          row[i-1]=b; row[i]=a
          const temp=a.target; a.target=b.target; b.target=temp
          changed=true
        }
      }
      if(!changed) break
    }
    let right=-Infinity, left=Infinity
    for(const n of row) n.x=right=Math.max(n.target,right+STEP)
    for(let i=row.length-1;i>=0;i--) {
      left=Math.min(row[i].target,left-STEP)
      row[i].x=(left+row[i].x)/2
    }
  }
  const scene={nodes,edges}
  route(scene)
  return scene
}

// Seed every component so isolated members also get a card.
export function listLayout(people, members) {
  const links = {}
  for (const id of members) links[id] = {parents:[], children:[]}
  for (const id of members) for (const parent of people[id].parents) {
    if (!members.has(parent)) continue
    links[id].parents.push(parent)
    links[parent].children.push(id)
  }
  return layout(links, members.values().next().value, members)
}

export function bounds(nodes) {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
  for (const n of nodes.values()) {
    left = Math.min(left, n.x)
    right = Math.max(right, n.x + W)
    top = Math.min(top, n.y)
    bottom = Math.max(bottom, n.y + H)
  }
  return {left, top, width: right - left, height: bottom - top}
}


const pad=10
function clear(a,b,boxes) {
  return !boxes.some(n=>Math.max(a.x,b.x)>n.x-pad && Math.min(a.x,b.x)<n.x+W+pad &&
    Math.max(a.y,b.y)>n.y-pad && Math.min(a.y,b.y)<n.y+H+pad)
}

// Search a rectilinear grid on the padded sides of nearby obstacles.
// Each hop spans a visible straight run, favoring routes with fewer bends.
function detour(a,b,boxes) {
  // A long link can often bypass many ranks with one vertical run.
  let left=Infinity, right=-Infinity
  for(const n of boxes) {
    left=Math.min(left,n.x-pad)
    right=Math.max(right,n.x+W+pad)
  }
  const sides=[left,right].sort((u,v)=>Math.abs(a.x-u)+Math.abs(b.x-u)-Math.abs(a.x-v)-Math.abs(b.x-v))
  for(const side of sides) {
    const u={x:side,y:a.y},v={x:side,y:b.y}
    if(clear(a,u,boxes) && clear(v,b,boxes)) return [a,u,v,b]
  }
  const xs=new Set([a.x,b.x]), ys=new Set([a.y,b.y])
  for(const n of boxes) {
    xs.add(n.x-pad).add(n.x+W+pad)
    ys.add(n.y-pad).add(n.y+H+pad)
  }
  const x=[...xs].sort((a,b)=>a-b), y=[...ys].sort((a,b)=>a-b)
  const width=x.length, key=p=>y.indexOf(p.y)*width+x.indexOf(p.x)
  const start=key(a), end=key(b)
  const queue=[start], prev=new Map([[start,start]])
  const point=i=>({x:x[i%width],y:y[Math.floor(i/width)]})
  for(const i of queue) {
    if(prev.has(end)) break
    const p=point(i)
    for(const step of [width,-width,1,-1]) {
      for(let j=i+step;j>=0 && j<width*y.length;j+=step) {
        const q=point(j)
        if(Math.abs(step)===1 && q.y!==p.y) break
        if(!clear(p,q,boxes)) break
        if(!prev.has(j)) { prev.set(j,i); queue.push(j) }
      }
    }
  }
  if(!prev.has(end)) return []
  const path=[]
  for(let i=end;i!==start;i=prev.get(i)) path.push(point(i))
  return [a,...path.reverse()]
}

export function connector(parent,child,boxes,lane=0,port=0) {
  const start={x:parent.x+W/2+port,y:parent.y+H}, end={x:child.x+W/2,y:child.y}
  // A dragged card can block the center of a port. Slide the port
  // along the same edge before giving up on an overlapping endpoint.
  function portAt(tip,node,dy) {
    const others=boxes.filter(n=>n!==node)
    for(const offset of [tip.x-node.x-W/2,0,-40,40,-80,80]) {
      tip.x=node.x+W/2+offset
      const stub={x:tip.x,y:tip.y+dy}
      if(clear(tip,stub,others)) return stub
    }
  }
  const a=portAt(start,parent,16), b=portAt(end,child,-16)
  if(!a || !b) return []
  const mid=(start.y+end.y)/2+lane
  const l={x:a.x,y:mid}, r={x:b.x,y:mid}
  if(mid>=a.y && mid<=b.y && clear(a,l,boxes) && clear(l,r,boxes) && clear(r,b,boxes))
    return [start,l,r,end]
  const path=detour(a,b,boxes)
  return path.length ? [start,...path,end] : []
}

export function route(scene) {
  const nodes=[...scene.nodes.values()], moved=nodes.filter(n=>n.moved)
  // Overlapping family spans get separate tracks in the generation gutter.
  const rows=new Map()
  for(const n of nodes) {
    const parents=n.links.filter(e=>e.from===n).map(e=>e.to)
    if(!parents.length) continue
    if(!rows.has(n.level)) rows.set(n.level,new Map())
    const row=rows.get(n.level)
    n.family=parents.map(p=>p.id).sort((a,b)=>a-b).join(",")
    if(!row.has(n.family)) row.set(n.family,{left:n.x,right:n.x,children:[]})
    const span=row.get(n.family)
    span.children.push(n)
    for(const p of [n,...parents]) {
      span.left=Math.min(span.left,p.x)
      span.right=Math.max(span.right,p.x)
    }
  }
  for(const row of rows.values()) {
    const ends=[]
    const spans=[...row.values()].sort((a,b)=>a.left-b.left || a.right-b.right)
    for(const span of spans) {
      const slot=ends.findIndex(x=>x+16<span.left)
      span.slot=slot<0 ? ends.length : slot
      ends[span.slot]=span.right
    }
    const gap=Math.min(18,68/Math.max(1,ends.length-1))
    for(const span of spans) for(const n of span.children)
      n.track=(span.slot-(ends.length-1)/2)*gap
  }
  // Give each co-parent group a separate exit on a shared parent's card.
  for(const n of nodes) {
    const children=n.links.filter(e=>e.to===n).sort((a,b)=>a.from.x-b.from.x)
    const ports=new Map()
    for(const e of children) if(!ports.has(e.from.family)) ports.set(e.from.family,ports.size)
    for(const e of children) e.port=(ports.get(e.from.family)-(ports.size-1)/2)*Math.min(32,160/ports.size)
  }
  for(const e of scene.edges) {
    const {from:c,to:p}=e
    const regular=!c.moved && !p.moved && p.level===c.level+1
    if(regular && !moved.some(n=>n.y+H+pad>p.y+H && n.y-pad<c.y && n.x-pad<Math.max(c.x,p.x+e.port)+W/2 && n.x+W+pad>Math.min(c.x,p.x+e.port)+W/2)) e.path=connector(p,c,[],c.track,e.port)
    else {
      const boxes=nodes.filter(n=>n.x+W>=Math.min(p.x,c.x)-W && n.x<=Math.max(p.x,c.x)+2*W &&
        n.y+H>=Math.min(p.y,c.y)-ROW && n.y<=Math.max(p.y,c.y)+ROW+H)
      e.path=connector(p,c,boxes,c.track,e.port)
      // A detour can leave the local search area. Verify it against all cards.
      if(e.path.length>4 && boxes.length<nodes.length) {
        const local=new Set(boxes), extra=nodes.filter(n=>!local.has(n))
        if(e.path.some((pt,i)=>i>0 && !clear(e.path[i-1],pt,extra)))
          e.path=connector(p,c,nodes,c.track,e.port)
      }
    }
  }
}
// The server already resolved ambiguous and non-birth links and removed
// private people. Follow only those edges, keeping the original visible IDs.
export function directLine(people, root, kind) {
  const links = new Map(), ancestors=[], descendants=[]
  const add = id => links.set(id,{parents:[],children:[]})
  const connect = (child,parent) => {
    links.get(child).parents.push(parent)
    links.get(parent).children.push(child)
  }
  add(root)
  let cursor=root, cycle=false
  while (people[cursor][kind]?.length) {
    const parentId=people[cursor][kind][0]
    if (links.has(parentId)) { cycle=true; break }
    add(parentId)
    connect(cursor,parentId)
    ancestors.push(parentId)
    cursor=parentId
  }
  const queue=[root]
  for (const parent of queue) {
    for (const child of people[parent].children) {
      const p=people[child]
      if (links.has(child) || p[kind]?.[0]!==parent) continue
      add(child)
      connect(child,parent)
      descendants.push(child)
      queue.push(child)
    }
  }
  return {kind,ancestors,descendants,cycle,scene:layout(Object.fromEntries(links),root)}
}

function birthParent(person, parent) {
  const links=person.parent_links?.filter(link=>link.person===parent)
  if (!links?.length) return !person.adoptive?.includes(parent) && !person.foster?.includes(parent)
  return links.some(link=>(!link.pedigree || link.pedigree==="BIRTH") && (!link.status || link.status==="PROVEN"))
}

export function bloodline(people,root) {
  // Separate walks prevent a parent's other children or a child's other parents
  // from becoming part of the selected person's line.
  const ids=new Set([root])
  for (const direction of ["parents","children"]) {
    const queue=new Set([root])
    for (const id of queue) for (const next of people[id][direction]) {
      if (direction==="parents" ? birthParent(people[id],next) : birthParent(people[next],id)) {
        queue.add(next)
        ids.add(next)
      }
    }
  }
  const links={}
  for (const id of ids) links[id]={parents:[],children:[]}
  for (const id of ids) for (const parent of people[id].parents) {
    if (!ids.has(parent) || !birthParent(people[id],parent)) continue
    links[id].parents.push(parent)
    links[parent].children.push(id)
  }
  return layout(links,root)
}

// Upper and lower fans share one center. Each child inherits part of its
// parent's arc, so descendants remain grouped even across households.
export function familyFan(people,root,{members,birthOnly=false,editable=false}={}) {
  function relatives(id,down) {
    return (down?people[id].children:people[id].parents).filter(p=>people[p] && p!==id &&
      (!members || members.has(p)) && (!birthOnly || (down?birthParent(people[p],id):birthParent(people[id],p))))
  }
  const slots=editable && !members && !birthOnly
  const partners=birthOnly?[]:(people[root].partners||[]).filter(id=>people[id] && id!==root && (!members || members.has(id)))
  const sectors=[]
  function visit(id,depth,start,end,branch,path,down) {
    if(depth || !down) sectors.push({id,depth,start,end,branch,down})
    if(depth===3) return
    const ids=relatives(id,down).filter(p=>!path.includes(p))
    if(slots && !down) while(ids.length<2) ids.push(null)
    if(!ids.length) return
    // Reserve extra space for sibling groups in the next visible ring.
    const weights=ids.map(p=>down && depth<2?Math.max(2,relatives(p,true).length):1)
    const total=Math.max(down?1:2,weights.reduce((a,b)=>a+b,0))
    let used=0
    ids.forEach((p,i)=>{
      const left=start+(end-start)*used/total
      used+=weights[i]
      const right=start+(end-start)*used/total
      if(p===null) sectors.push({anchor:id,slot:"parent",depth:depth+1,start:left,end:right,down})
      else visit(p,depth+1,left,right,depth?branch:i,[...path,id],down)
    })
  }
  const parents=relatives(root,false), children=relatives(root,true)
  const degrees=!children.length && !partners.length && !slots?60:!parents.length?180:children.length>=3?135:100
  const split=Math.PI/2-degrees*Math.PI/360
  // Keep the lower fan wide enough for siblings; leave two blank seams.
  const upper=children.length && parents.length ? split-Math.PI/14 : split
  visit(root,0,-Math.PI-upper,upper,0,[],false)
  if(!partners.length && !slots) visit(root,0,split,Math.PI-split,0,[],true)
  else {
    // Keep children with their recorded co-parent. An unmatched child has
    // its own sector rather than implying a relationship to a partner.
    const groups=partners.map(id=>({id,kids:[]}))
    const other={kids:[]}
    for(const child of children) (groups.find(g=>people[child].parents.includes(g.id))||other).kids.push(child)
    if(other.kids.length || !groups.length) groups.push(other)
    if(slots && !children.length) groups[0].kids.push(null)
    const width=g=>Math.max(1,g.kids.length)
    const step=(Math.PI-2*split)/groups.reduce((sum,g)=>sum+width(g),0)
    let left=split
    for(const group of groups) {
      const end=left+step*width(group)
      if(group.id!==undefined || (slots && !partners.length))
        sectors.push({id:group.id,anchor:root,slot:group.id===undefined?"partner":null,partner:true,depth:1,start:left,end,down:true})
      group.kids.forEach((id,i)=>{
        const start=left+i*step
        if(id===null) sectors.push({slot:"child",anchor:root,depth:2,start,end:start+step,down:true})
        else visit(id,1,start,start+step,i,[root],true)
      })
      left=end
    }
    for(const part of sectors) if(part.down && !part.partner && !part.slot) part.depth++
  }
  return sectors
}
