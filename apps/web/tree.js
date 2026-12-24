import {signIn, configureAccount, chooseTree, request} from "./account.js"
import { fillPortrait, mediaPanel, setMedia, linkFolder } from "./media.js"
import { findPeople } from "./find.js"
import { familyFan, directLine, layout, bounds, route, W, H } from "./layout.js"
const $ = id => document.getElementById(id)
const graph = $("graph"), canvas = $("canvas"), profile = $("profile")
const search = $("search"), results = $("results")
const trail = []
let transfers=0
function transfer(active) {
  transfers+=active ? 1 : -1
  $("transfer").hidden=transfers===0
  $("account").setAttribute("aria-busy",String(transfers>0))
}
let people = [], current = 0, scale = 1, x = 0, y = 0

function element(tag, className = "", text = "") {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

function avatar(i) {
  const words = people[i].name.split(/\s+/)
  const initials = [words[0], ...words.slice(1).slice(-1)].map(w => Array.from(w)[0]).join("")
  const el = element("span", "avatar", initials.toUpperCase())
  el.style.setProperty("--tone", ["#dce9d2","#d3e5e8","#f3ddce","#e9e2cd","#e6dfee"][i % 5])
  el.setAttribute("aria-hidden", "true")
  fillPortrait(el, people[i])
  return el
}

function button(i, style = "relative") {
  const p = people[i]
  const year = date => date.match(/\b\d{4}$/)?.[0] || date
  const dates = p.death ? (year(p.birth) || "?") + " – " + year(p.death)
    : p.birth ? "b. " + year(p.birth) : p.id
  const el = element("button", style)
  const copy = element("span", "copy")
  copy.append(element("strong", "", p.name), element("small", "", dates))
  el.append(avatar(i), copy)
  el.title = p.name + " · " + p.id
  el.onclick = () => focusPerson(i, true, style === "relative")
  return el
}

function setDetails(open) {
  if (!open) profile.querySelectorAll("audio,video").forEach(player => player.pause())
  document.body.classList.toggle("wide", !open)
  resizeCanvas()
  $("fullscreen").setAttribute("aria-expanded", String(open))
  $("fullscreen").title = open ? "Hide person details" : "Show person details"
  $("fullscreen").setAttribute("aria-label", $("fullscreen").title)
}

let access
function accessBar(p) {
  const bar = element("div","access")
  if (!p.editable && !p.suggestible) {
    bar.classList.add("restricted")
    bar.setAttribute("role","status")
    bar.append(element("strong","","View only · " + access.actor),
      element("span","","You don’t have permission to edit this person."))
    return bar
  }
  const edit = element("button","primary",p.suggestible ? "Suggest changes" : "Edit details")
  edit.onclick = () => showProfile(true)
  bar.append(element("span","",access.actor + (access.admin ? " · Admin" : p.suggestible ? " · Contributor" : " · Can edit")), edit)
  return bar
}

function detailsForm(p) {
  const form = element("form","details-form")
  function field(key, label) {
    const row = element("label","",label)
    const input = element("input")
    input.name = key
    input.value = p[key]
    row.append(input)
    form.append(row)
    return input
  }
  const name = field("name","Display name")
  name.required = true
  field("birth","Birth date")
  field("birthplace","Birthplace")
  const toggle = element("label","deceased","Deceased")
  const deceased = element("input")
  deceased.type = "checkbox"
  deceased.checked = Boolean(p.deceased || p.death || p.deathplace)
  toggle.prepend(deceased)
  form.append(toggle)
  const death = field("death","Death date")
  const place = field("deathplace","Place of death")
  function showDeathFields() {
    death.parentElement.hidden = place.parentElement.hidden = !deceased.checked && !death.value && !place.value
  }
  deceased.onchange = showDeathFields
  showDeathFields()
  const save = element("button","primary",p.suggestible ? "Submit for review" : "Save")
  const cancel = element("button","","Cancel")
  cancel.type = "button"
  cancel.onclick = () => { showProfile(); profile.querySelector(".access button")?.focus() }
  const error = element("small")
  error.setAttribute("role","alert")
  form.append(error,save,cancel)
  form.onkeydown = e => {
    if (e.key === "Escape") { e.stopPropagation(); cancel.click() }
  }
  form.onsubmit = async e => {
    e.preventDefault()
    const snapshot = access
    const details = {...Object.fromEntries(new FormData(form)),deceased:deceased.checked}
    transfer(true)
    for (const control of form.elements) control.disabled = true
    try {
      const res = await request(`/api/trees/${snapshot.id}/details`, {
        method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({revision:snapshot.revision,id:p.uid,details})
      })
      if (access !== snapshot) return
      if (res.status === 403) {
        p.suggestible = p.editable = false
        if (form.isConnected) showProfile()
        return
      }
      if (!res.ok) throw Error(await res.text() || "Unable to save these details.")
      if (res.status === 202) {
        if (form.isConnected) showProfile()
        notice("Suggestion submitted for review.")
        return
      }
      const result = await res.json()
      if (access !== snapshot) return
      access.revision = result.revision
      Object.assign(p, result.details)
      if(fan) drawFan(fan[0].id)
      savedLabel()
      for (const card of cards.values()) card.remove()
      cards.clear()
      if (form.isConnected || !profile.querySelector("form")) showProfile()
      schedule()
      if (command.open) refresh()
    } catch (err) {
      if (!form.isConnected) { if (access === snapshot) notice(err.message); return }
      error.textContent = err.message
      for (const control of form.elements) control.disabled = false
    } finally { transfer(false) }
  }
  return form
}

let line, original
const lineButton=$("lineage"), maternalButton=$("maternal"), eye=$("others")
function updateLineControls() {
  lineButton.setAttribute("aria-pressed",String(line?.kind==="paternal"))
  maternalButton.setAttribute("aria-pressed",String(line?.kind==="maternal"))
  eye.hidden=!line
  eye.classList.toggle("isolated",Boolean(original))
  eye.title=original ? "Show other relatives" : "Hide other relatives"
  eye.setAttribute("aria-label",eye.title)
  if (scene) $("summary").textContent=line ? line.scene.nodes.size+" on "+line.kind+" line" : scene.nodes.size+" of "+people.length+" on canvas"
}
function swapScene(next) {
  scene=next
  extent=bounds(scene.nodes)
  graph.replaceChildren()
  cards.clear()
}
function renderLine(move=false,kind=line.kind) {
  const opening=document.body.classList.contains("wide")
  line=directLine(people,current,kind)
  if (original) swapScene(line.scene)
  updateLineControls()
  showProfile()
  setDetails(true)
  if (original) fit()
  else if (opening || move) fit(true)
  else schedule()
}
function clearLine() {
  line=null
  original=null
  updateLineControls()
}
function toggleOthers() {
  if (!line) return
  if (!original) {
    original={current,x,y,scale,scene}
    swapScene(line.scene)
    fit()
  } else {
    const saved=original
    original=null
    swapScene(saved.scene)
    x=saved.x; y=saved.y; scale=saved.scale
    if (saved.current!==current) center()
    else schedule()
  }
  updateLineControls()
}
function toggleLine(kind) {
  if (!access || profile.querySelector("form")) return
  if (kind && line?.kind!==kind) return renderLine(false,kind)
  if (original) toggleOthers()
  clearLine()
  showProfile()
  schedule()
}
eye.onclick=toggleOthers
lineButton.onclick=()=>toggleLine("paternal")
maternalButton.onclick=()=>toggleLine("maternal")
function linePanel() {
  const exit=element("button","exit-line","Stop tracing")
  exit.onclick=()=>toggleLine()
  const maternal=line.kind==="maternal"
  profile.append(exit,element("p","line-note",`This trace follows GEDCOM records. It can guide ${maternal?"mtDNA":"Y-DNA"} research, but does not confirm genetic inheritance.`))
  for (const [label,ids,empty] of [
    [maternal?"Maternal ancestors":"Paternal ancestors",line.ancestors,maternal?"No clear mother link.":"No clear father link."],
    [maternal?"Maternal descendants":"Paternal descendants",line.descendants,"No descendants on this line."]
  ]) {
    profile.append(element("h3","",label+" · "+ids.length))
    if (!ids.length) profile.append(element("small","",empty))
    for (const id of ids) {
      const row=element("div","line-entry")
      const depth=Math.abs(line.scene.nodes.get(id).level)
      const person=button(id)
      if (ids===line.ancestors && people[id].role_only) person.querySelector("strong").append(" *")
      row.append(element("span","",String(depth)),person)
      profile.append(row)
    }
  }
  if (line.cycle) profile.append(element("p","line-note","Stopped at a repeated person."))
  profile.append(element("p","line-note","Numbers show generations from the selected person. Select another person to trace their line. "+(maternal?"* Mother inferred from the GEDCOM WIFE role. Each step follows a mother–child link.":"* Father inferred from the GEDCOM husband role. Each step follows a father–child link.")))
}

function attachButton(p) {
  const button=element("button","folder","Attach media")
  const input=element("input")
  input.type="file"
  input.accept=".jpg,.jpeg,.png,.gif,.webp,.avif,.heic,.tif,.tiff,.wav,.mp3,.m4a,.ogg,.flac,.mp4,.m4v,.mov,.webm,.pdf,.txt"
  button.title="Photo, audio, video, PDF or text · up to 8 MiB"
  button.onclick=()=>input.click()
  const snapshot=access
  input.onchange=async()=>{
    const file=input.files[0]
    if(!file || !button.isConnected) return
    input.value=""
    if(!file.size || file.size>8388608) return notice("Choose a nonempty file up to 8 MiB.")
    button.disabled=true
    button.textContent="Attaching…"
    try {
      const res=await request(`/api/trees/${snapshot.id}/media`,{
        method:"POST",body:file,headers:{"X-Person":encodeURIComponent(p.id),"X-Filename":encodeURIComponent(file.name),"X-Revision":String(snapshot.revision)}
      })
      if(!res.ok) throw Error(await res.text() || "Could not attach this file.")
      const result=await res.json()
      if(access!==snapshot) return
      access.revision=result.revision
      const updated=new Map(result.tree.people.map(row=>[row.uid,row]))
      for(const person of people) {
        const next=updated.get(person.uid)
        if(!next) return location.reload()
        person.media=next.media
        person.version=next.version
      }
      setMedia(result.tree,result.example,result.id,true)
      savedLabel()
      for(const card of cards.values()) card.remove()
      cards.clear()
      schedule()
      if(button.isConnected) {
        showProfile()
        profile.querySelector(".media:last-of-type")?.scrollIntoView({block:"nearest"})
      }
      notice("Attached "+file.name)
    } catch(err) { if(access===snapshot) notice(err.message) }
    finally {button.disabled=false;button.textContent="Attach media"}
  }
  return button
}

function showProfile(editing = false) {
  maternalButton.disabled=editing || !Array.isArray(people[current]?.maternal)
  maternalButton.title=Array.isArray(people[current]?.maternal) ? "Trace the recorded maternal line (mtDNA research)" : "Restart the updated server for maternal tracing"
  lineButton.disabled=editing || !Array.isArray(people[current]?.paternal)
  lineButton.title=Array.isArray(people[current]?.paternal) ? "Trace the recorded paternal line (Y-DNA research)" : "Restart the updated server for paternal tracing"
  const p = people[current]
  const heading = element("div", "panel-heading")
  const close = element("button", "close", "×")
  close.setAttribute("aria-label", "Close person details")
  close.onclick = () => {
    setDetails(false)
    canvas.focus({preventScroll:true})
  }
  heading.append(element("strong", "", "Person details"), close)
  profile.replaceChildren(heading, avatar(current), element("h2", "", p.name), element("small", "", "Record " + p.id))
  if (line) { heading.firstChild.textContent=line.kind==="maternal"?"Maternal line":"Paternal line"; linePanel(); profile.scrollTop=0; return }
  if (editing && (p.editable || p.suggestible)) {
    heading.firstChild.textContent = p.suggestible ? "Suggest changes" : "Edit details"
    const form = detailsForm(p)
    profile.append(form)
    profile.scrollTop = 0
    form.elements.namedItem("name").focus({preventScroll:true})
    return
  }
  if (p.aliases.length) profile.append(element("small","","Also known as: " + p.aliases.join(" · ")))
  profile.append(accessBar(p),element("h3", "", "Life events"))
  const events=[{label:"Born",date:p.birth,place:p.birthplace},...(p.events||[])]
  if(p.death || p.deathplace || p.deceased) events.push({label:"Died",date:p.death,place:p.deathplace})
  for (const {label,date,place,partners=[]} of events) {
    const row = element("div", "event")
    const data = element("div", "", date || "Date unknown")
    for (const id of partners) {
      const link=element("button","partner",people[id].name)
      link.onclick=()=>focusPerson(id)
      data.append(link)
    }
    if (place) data.append(element("small", "", place))
    row.append(element("span", "", label), data)
    profile.append(row)
  }
  mediaPanel(profile, p, () => $("folder").click(), access.attach && p.editable ? attachButton(p) : null)
  for (const [label, ids] of [["Parents", p.parents], ["Children", p.children]]) {
    profile.append(element("h3", "", label + " · " + ids.length))
    if (!ids.length) profile.append(element("span", "", "None recorded"))
    for (const id of ids) {
      const row=button(id)
      const [child,parent]=label==="Parents"?[p,id]:[people[id],current]
      const role=child.adoptive?.includes(parent)?(label==="Parents"?"Adoptive":"Adopted"):child.foster?.includes(parent)?"Foster":""
      if (role) row.querySelector("small").prepend(role+" · ")
      profile.append(row)
    }
  }
  profile.scrollTop = 0
}

const lines = element("canvas", "connections")
canvas.prepend(lines)
const map = $("map")
const cards = new Map(), offsets = new Map(), origins = new Map()
let scene, extent, mini, frame, startId
const pointers = new Map()
let gesture, suppressClick = false

let fan=null, treeCamera
function drawFan(root) {
  fan=familyFan(people,root)
  graph.replaceChildren()
  cards.clear()
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg")
  svg.style.cssText="overflow:visible;width:1px;height:1px;position:absolute"
  graph.append(svg)
  const polar=(r,t)=>[r*Math.cos(t),r*Math.sin(t)]
  for(const {id,depth,start,end,branch,down} of fan) {
    const person=people[id], inner=100+(depth-1)*136, outer=inner+136
    const group=document.createElementNS(svg.namespaceURI,"g")
    group.dataset.id=id
    const relation=down?["","Child","Grandchild","Great-grandchild"][depth]:["Center","Parent","Grandparent","Great-grandparent"][depth]
    group.dataset.relation=relation
    group.setAttribute("tabindex","0")
    group.setAttribute("role","button")
    group.setAttribute("aria-label",person.name+" · "+relation+" · Center in fan")
    const shape=document.createElementNS(svg.namespaceURI,depth?"path":"circle")
    if(depth) {
      const arc=+(end-start>Math.PI)
      shape.setAttribute("d",`M${polar(inner,start)} A${inner} ${inner} 0 ${arc} 1 ${polar(inner,end)} L${polar(outer,end)} A${outer} ${outer} 0 ${arc} 0 ${polar(outer,start)} Z`)
    } else shape.setAttribute("r",100)
    const palette=[["#80c8b2","#a5d9c5","#c7e9d8"],["#ebba82","#f4d09c","#f9e1bb"],["#91c8e3","#b4dbee","#d0eaf7"]]
    shape.setAttribute("fill",down?["#bfa5e8","#d6c2f4","#e8dcfa"][depth-1]:depth?palette[branch%3][depth-1]:"#174e42")
    group.append(shape)
    const [cx,cy]=depth?polar(inner+68,(start+end)/2):[0,0]
    const labelScale=depth?Math.min(1,(inner+68)*(end-start)/145):1
    const words=person.name.split(" "), last=words.length>1?words.pop():""
    const date=[person.birth,person.death].map(d=>d?.match(/\d{4}/)?.[0]).filter(Boolean).join(" – ")
    svg.append(group)
    const labels=[words.join(" "),last,date].filter(Boolean)
    labels.forEach((value,i)=>{
      const text=document.createElementNS(svg.namespaceURI,"text")
      text.setAttribute("x",cx)
      text.setAttribute("y",cy+(i-(labels.length-1)/2)*24*labelScale)
      text.setAttribute("fill",depth?"#14382f":"white")
      text.setAttribute("font-size",labelScale*(value===date?17:depth?21:25))
      text.setAttribute("font-weight",value===date?450:650)
      text.textContent=value
      group.append(text)
      if(text.getComputedTextLength()>112*labelScale) {
        text.setAttribute("textLength",112*labelScale)
        text.setAttribute("lengthAdjust","spacingAndGlyphs")
      }
    })
    group.onclick=e=>focusPerson(id,true,e.detail===0)
    group.ondblclick=()=>{if(!suppressClick) focusPerson(id)}
    group.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();focusPerson(id)}}
  }
  for(const down of [false,true]) {
    const depth=fan.reduce((d,n)=>n.down===down?Math.max(d,n.depth):d,0)
    if(!depth) continue
    const label=element("div","fan-direction"+(down?" below":""),down?"↓ Descendants":"↑ Ancestors")
    label.dataset.offset=(down?1:-1)*(100+136*depth)
    graph.append(label)
  }
  if(fan.length===1) {
    const empty=element("div","fan-empty","No recorded parents or children")
    graph.append(empty)
  }
  fit()
}
function switchView(active) {
  if(!scene || active===Boolean(fan)) return
  if(line) toggleLine()
  document.body.classList.toggle("fan",active)
  $("treeView").setAttribute("aria-pressed",String(!active))
  $("fanView").setAttribute("aria-pressed",String(active))
  document.querySelector(".hint").textContent=active?"Double-click a relative to recenter":"Drag canvas or cards · Scroll to zoom"
  if(active) {
    setDetails(true)
    treeCamera={x,y,scale,current}
    drawFan(current)
  } else {
    fan=null
    graph.replaceChildren()
    if(!scene.nodes.has(current)) build(current)
    if(current===treeCamera.current) ({x,y,scale}=treeCamera)
    else center()
    schedule()
  }
}
$("treeView").onclick=()=>switchView(false)
$("fanView").onclick=()=>switchView(true)

function build(start) {
  startId = origins.get(start) ?? start
  scene = layout(people, startId)
  for (const id of scene.nodes.keys()) origins.set(id,startId)
  for (const [id, delta] of offsets) {
    const n = scene.nodes.get(id)
    if (n) { n.x += delta.x; n.y += delta.y; n.moved=true }
  }
  if(offsets.size) route(scene)
  extent = bounds(scene.nodes)
  graph.replaceChildren()
  cards.clear()
  $("summary").textContent = scene.nodes.size + " of " + people.length + " on canvas"
}

function schedule() {
  if (!frame) frame = requestAnimationFrame(render)
}

function overview() {
  const ctx = map.getContext("2d")
  const {left, top, width, height} = extent
  const s = Math.min(312/width, 186/height)
  const dx = (map.width - width*s)/2 - left*s, dy = (map.height - height*s)/2 - top*s
  mini = {s, dx, dy}
  ctx.clearRect(0,0,map.width,map.height)
  for (const n of scene.nodes.values()) {
    ctx.fillStyle = line?.scene.nodes.has(n.id) ? (line.kind==="maternal"?"#8653b8":"#c5770a") : "#a1b8ac"
    ctx.fillRect(dx + n.x*s, dy + n.y*s, Math.max(2,W*s), Math.max(1,H*s))
  }
  const selected = scene.nodes.get(current)
  ctx.fillStyle = "#195844"
  ctx.beginPath()
  ctx.arc(dx + (selected.x+W/2)*s, dy + (selected.y+H/2)*s, 6, 0, Math.PI*2)
  ctx.fill()
  ctx.strokeStyle = "#357564"
  ctx.lineWidth = 3
  ctx.fillStyle = "#4e94751a"
  const l = Math.max(2, dx-x*s/scale), t = Math.max(2, dy-y*s/scale)
  const r = Math.min(map.width-2, dx+(canvas.clientWidth-x)*s/scale)
  const b = Math.min(map.height-2, dy+(canvas.clientHeight-y)*s/scale)
  if (r > l && b > t) {
    ctx.fillRect(l,t,r-l,b-t)
    ctx.strokeRect(l,t,r-l,b-t)
  }
}

// Draw edges in a viewport-sized bitmap. Only mount interactive cards near the
// viewport, and use simple silhouettes at overview scales.
function render() {
  frame = 0
  if (!scene) return
  const w = canvas.clientWidth, h = canvas.clientHeight
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  if (lines.width !== Math.round(w*ratio)) lines.width = Math.round(w*ratio)
  if (lines.height !== Math.round(h*ratio)) lines.height = Math.round(h*ratio)
  const ctx = lines.getContext("2d")
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,lines.width,lines.height)
  ctx.setTransform(scale*ratio,0,0,scale*ratio,x*ratio,y*ratio)
  graph.style.transform = "translate(" + x + "px," + y + "px) scale(" + scale + ")"
  const grid = 22 * scale * Math.pow(2, -Math.floor(Math.log2(scale)))
  canvas.style.backgroundSize = grid + "px " + grid + "px"
  canvas.style.backgroundPosition = x + "px " + y + "px"
  $("fit").textContent = (scale < .01 ? "<1" : Math.round(scale * 100)) + "%"
  if(fan) {
    for(const label of graph.querySelectorAll(".fan-direction")) {
      const offset=Number(label.dataset.offset)
      label.style.transform=`translateY(${offset+Math.sign(offset)*22/scale}px) scale(${1/scale}) translate(-50%,-50%)`
    }
    for(const g of graph.querySelectorAll("g")) g.classList.toggle("selected",+g.dataset.id===current && current!==fan[0].id)
    return
  }
  const left = -x/scale - 70, top = -y/scale - 70
  const right = (w-x)/scale + 70, bottom = (h-y)/scale + 70
  if(scene.dirty) { route(scene); scene.dirty=false }
  ctx.lineJoin="round"
  ctx.lineCap="round"
  const highlights=[]
  function drawArrow(path,active,traced) {
    if(!path.length || path.every(p=>p.x<left) || path.every(p=>p.x>right) ||
       path.every(p=>p.y<top) || path.every(p=>p.y>bottom)) return
    ctx.strokeStyle=traced ? (line.kind==="maternal"?"#8950c2":"#ce7b09") : active ? "#29745e" : "#829f93"
    ctx.lineWidth=Math.max(traced?4.5:active?3:2, (traced?2.5:.7)/scale)
    ctx.beginPath()
    ctx.moveTo(path[0].x,path[0].y)
    for(const p of path.slice(1)) ctx.lineTo(p.x,p.y)
    const tip=path.at(-1)
    const d=Math.min(13,Math.max(8,4/scale))
    ctx.moveTo(tip.x-d*.65,tip.y-d-2)
    ctx.lineTo(tip.x,tip.y-2)
    ctx.lineTo(tip.x+d*.65,tip.y-d-2)
    ctx.stroke()
  }
  for(const e of scene.edges) {
    const child=e.from.id,parent=e.to.id
    const traced=line?.scene.nodes.get(child)?.links.some(link=>link.from.id===child && link.to.id===parent)
    if(traced || (!line && (child===current || parent===current))) highlights.push(e)
    else drawArrow(e.path,false,false)
  }
  for(const e of highlights) drawArrow(e.path,true,Boolean(line))
  for (const n of scene.nodes.values()) {
    let card = cards.get(n.id)
    const visible = n.x+W >= left && n.x <= right && n.y+H >= top && n.y <= bottom
    if (!visible || scale < .22) {
      if (card && ![...pointers.keys()].some(id => card.hasPointerCapture(id))) {
        card.remove()
        cards.delete(n.id)
      }
      if (visible) {
        ctx.fillStyle = n.id === current ? "#195844" : line?.scene.nodes.has(n.id) ? (line.kind==="maternal"?"#8653b8":"#c5770a") : "#90ab9d"
        ctx.fillRect(n.x,n.y,W,H)
      }
      continue
    }
    if (!card) {
      card = button(n.id, "node")
      card.dataset.id = n.id
      graph.append(card)
      cards.set(n.id, card)
    }
    const traced=Boolean(line?.scene.nodes.has(n.id))
    card.classList.toggle("paternal",traced && line.kind==="paternal")
    card.classList.toggle("maternal",traced && line.kind==="maternal")
    card.classList.toggle("root", n.id === current)
    card.setAttribute("aria-pressed", String(n.id === current))
    card.style.transform = "translate(" + n.x + "px," + n.y + "px)"
  }
  overview()
}

function center(id = current) {
  if (!scene) return
  if(fan) return focusPerson(id)
  const n = scene.nodes.get(id)
  scale = Math.max(.85,scale)
  x = canvas.clientWidth/2 - (n.x+W/2)*scale
  y = canvas.clientHeight/2 - (n.y+H/2)*scale
  schedule()
}
function fit(initial = false) {
  if (!scene) return
  if(fan) {
    const radius=100+136*Math.max(1,...fan.map(n=>n.depth))
    x=canvas.clientWidth/2
    y=canvas.clientHeight/2
    scale=Math.max(.12,Math.min(1.35,(x-16)/radius,(y-103)/radius))
    return schedule()
  }
  scale = Math.min(1.15, Math.max(100,canvas.clientWidth-68)/extent.width,
    Math.max(100,canvas.clientHeight-174)/extent.height)
  if (initial && scale < .48) return center()
  x = (canvas.clientWidth-extent.width*scale)/2 - extent.left*scale
  y = (canvas.clientHeight-extent.height*scale)/2 - extent.top*scale
  schedule()
}
function zoom(factor, cx = canvas.clientWidth/2, cy = canvas.clientHeight/2) {
  const next = Math.min(3, Math.max(Math.min(.05,scale), scale*factor))
  x = cx + (x-cx)*next/scale
  y = cy + (y-cy)*next/scale
  scale = next
  schedule()
}

$("fit").onclick = () => fit()
$("plus").onclick = () => zoom(1.25)
$("minus").onclick = () => zoom(.8)
$("center").onclick = () => center()
$("arrange").onclick = () => {
  if (!scene) return
  if (original) return renderLine()
  for (const id of scene.nodes.keys()) offsets.delete(id)
  build(startId)
  updateLineControls()
  fit()
}
$("fullscreen").onclick = () => {
  setDetails(document.body.classList.contains("wide"))
}
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !$("accountDialog").open && !document.querySelector(".photo-view[open]") && !command.open && !command.contains(e.target)) setDetails(false)
})
let lastWidth = canvas.clientWidth, lastHeight = canvas.clientHeight
function resizeCanvas() {
  x += (canvas.clientWidth-lastWidth)/2
  y += (canvas.clientHeight-lastHeight)/2
  lastWidth = canvas.clientWidth
  lastHeight = canvas.clientHeight
  if(fan) return fit()
  schedule()
}
new ResizeObserver(resizeCanvas).observe(canvas)

function locate(e) {
  if (!mini) return
  const rect = map.getBoundingClientRect()
  const mx = (e.clientX-rect.left)*map.width/rect.width
  const my = (e.clientY-rect.top)*map.height/rect.height
  x = canvas.clientWidth/2 - (mx-mini.dx)*scale/mini.s
  y = canvas.clientHeight/2 - (my-mini.dy)*scale/mini.s
  schedule()
}
map.onpointerdown = e => { map.setPointerCapture(e.pointerId); locate(e) }
map.onpointermove = e => { if (map.hasPointerCapture(e.pointerId)) locate(e) }

canvas.onwheel = e => {
  e.preventDefault()
  const rect = canvas.getBoundingClientRect()
  zoom(Math.exp(-e.deltaY*(e.deltaMode ? .035 : .002)), e.clientX-rect.left, e.clientY-rect.top)
}
canvas.onkeydown = e => {
  const delta = {ArrowLeft:[72,0], ArrowRight:[-72,0], ArrowUp:[0,72], ArrowDown:[0,-72]}[e.key]
  if (delta) { x += delta[0]; y += delta[1]; schedule() }
  else if (e.key === "+" || e.key === "=") zoom(1.25)
  else if (e.key === "-") zoom(.8)
  else if (e.key === "f") fit()
  else return
  e.preventDefault()
}

function point(e) {
  const rect = canvas.getBoundingClientRect()
  return {x:e.clientX-rect.left, y:e.clientY-rect.top}
}
function pinch() {
  const [a,b] = pointers.values()
  return {x:(a.x+b.x)/2, y:(a.y+b.y)/2, distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
}
canvas.onpointerdown = e => {
  if (!scene || e.button > 1 || pointers.size >= 2) return
  const card = e.target.closest(".node")
  const p = point(e)
  pointers.set(e.pointerId,p)
  suppressClick = pointers.size === 2
  gesture = pointers.size === 2 ? pinch() : {...p, node:card && e.button === 0 ? scene.nodes.get(Number(card.dataset.id)) : null}
  // Capture on the card so an ordinary tap retains native button behavior.
  const capture = card || e.target.closest("#graph g") || canvas
  capture.setPointerCapture(e.pointerId)
}
canvas.onpointermove = e => {
  if (!pointers.has(e.pointerId)) return
  const p = point(e)
  pointers.set(e.pointerId,p)
  if (pointers.size === 2) {
    const next = pinch()
    zoom(next.distance/gesture.distance, gesture.x,gesture.y)
    x += next.x-gesture.x
    y += next.y-gesture.y
    gesture = next
    return
  }
  const dx = p.x-gesture.x, dy = p.y-gesture.y
  if (!suppressClick && Math.hypot(dx,dy) < 4) return
  suppressClick = true
  const n = gesture.node
  if (n) {
    const offset = (!original && offsets.get(n.id)) || {x:0,y:0}
    offset.x += dx/scale
    offset.y += dy/scale
    if (!original) offsets.set(n.id,offset)
    n.x += dx/scale
    n.y += dy/scale
    n.moved=true
    scene.dirty=true
    extent = bounds(scene.nodes)
  } else {
    x += dx
    y += dy
  }
  gesture.x = p.x
  gesture.y = p.y
  canvas.classList.add("dragging")
  schedule()
}
canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = e => {
  if (!pointers.delete(e.pointerId)) return
  gesture = pointers.values().next().value
  if (!gesture) canvas.classList.remove("dragging")
  schedule()
}
canvas.addEventListener("click", e => {
  if (suppressClick && e.detail) e.stopPropagation()
},true)

function focusPerson(i, remember = true, move = true) {
  if (!people[i]) return
  if(fan) {
    if(move && remember && i!==fan[0].id) trail.push(fan[0].id)
    current=i
    $("back").disabled=!trail.length
    if(command.open) command.close()
    showProfile()
    if(move) drawFan(i)
    else schedule()
    return
  }
  if (remember && current !== i) trail.push(current)
  current = i
  $("back").disabled = !trail.length
  if (command.open) command.close()
  if (line && origins.get(i)===startId) return renderLine(move)
  if (line) clearLine()
  showProfile()
  const opening = document.body.classList.contains("wide") && (remember || move)
  setDetails(remember || move)
  if (!scene?.nodes.has(i)) {
    build(i)
    if (move) center()
    else fit(true)
  } else if (move || opening) center()
  else schedule()
}
$("back").onclick = () => focusPerson(trail.pop(), false)
$("home").onclick = () => focusPerson(0)
const command = $("command")
let found = [], cursor = 0
function highlight(index) {
  if (!found.length) return
  cursor = (index + found.length) % found.length
  if (cursor >= results.childElementCount) appendMatches(cursor + 50)
  const active = results.children[cursor]
  results.querySelector('[aria-selected="true"]')?.setAttribute("aria-selected", "false")
  active.setAttribute("aria-selected", "true")
  search.setAttribute("aria-activedescendant", active.id)
  active.scrollIntoView({block:"nearest"})
}
function refresh() {
  found = findPeople(people, search.value)
  cursor = 0
  results.replaceChildren()
  search.removeAttribute("aria-activedescendant")
  appendMatches(50)
  if (!found.length) results.textContent = "No matching people"
  $("matches").textContent = found.length === 1 ? "1 result" : found.length + " results"
  results.scrollTop = 0
  highlight(0)
}
function appendMatches(limit) {
  const batch = document.createDocumentFragment()
  for (const id of found.slice(results.childElementCount,limit)) {
    const row = button(id)
    row.id = "person-" + id
    row.setAttribute("role", "option")
    row.tabIndex = -1
    const meta = row.querySelector("small")
    if (meta.textContent !== people[id].id) meta.textContent += "  ·  " + people[id].id
    batch.append(row)
  }
  results.append(batch)
}
results.onscroll = () => {
  if (results.scrollTop + results.clientHeight >= results.scrollHeight - 100 && results.childElementCount < found.length) {
    appendMatches(results.childElementCount + 50)
  }
}
function openCommand() {
  if (!people.length) return
  if (!command.open) {
    command.showModal()
    search.value = ""
    refresh()
  }
  search.focus()
  search.select()
}
$("find").onclick = openCommand
$("dismiss").onclick = () => command.close()
search.oninput = refresh
command.addEventListener("click", e => {
  if (e.target === command) {
    const r = command.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) command.close()
  }
})
document.addEventListener("keydown", e => {
  if ($("accountDialog").open || e.isComposing || document.querySelector(".photo-view[open]")) return
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
    e.preventDefault()
    if (!e.repeat) openCommand()
    return
  }
  if (!command.open || e.target !== search) return
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault()
    highlight(cursor + (e.key === "ArrowDown" ? 1 : -1))
  } else if (e.key === "Enter") {
    e.preventDefault()
    if (found.length) focusPerson(found[cursor])
  }
}, true)

function notice(message) {
  $("status").textContent = message
  $("status").hidden = !message
}
function savedLabel() {
  $("filename").textContent = access.title
  $("count").textContent = people.length + (people.length === 1 ? " person" : " people") + " · Saved v" + access.revision
}

async function listTrees() {
  const res = await request("/api/trees")
  if (!res.ok) throw Error("Could not list saved trees.")
  return res.json()
}

async function load(file, id) {
  transfer(true)
  $("open").disabled = $("saved").disabled = true
  try {
    if (file?.size > 32 * 1024 * 1024) throw Error("Choose a GEDCOM or GEDZIP up to 32 MiB.")
    const response = file
      ? await request("/api/trees", {method:"POST",body:file,headers:{"X-Filename":encodeURIComponent(file.name)}})
      : id ? await request("/api/trees/" + id)
      : await request("/api/example", {method:"POST"})
    if (!response.ok) throw Error(await response.text() || "Unable to load file.")
    const {tree, example, ...snapshot} = await response.json()
    document.body.classList.remove("no-tree")
    access = {...snapshot, actor:tree.actor, admin:tree.admin, attach:tree.attach}
    setMedia(tree, example, snapshot.id)
    if(fan) switchView(false)
    people = tree.people
    configureAccount(access, people, tree.families)
    trail.length = 0
    clearLine()
    scene = null
    offsets.clear()
    origins.clear()
    savedLabel()
    history.replaceState(null,"","#" + access.id)
    notice(tree.unresolved ? tree.unresolved + " unresolved links skipped." : "")
    focusPerson(0, false, false)
  } catch (err) {
    notice(err.message)
  } finally {
    transfer(false)
    $("open").disabled = $("saved").disabled = false
    if (!access) {
      document.body.classList.add("no-tree")
    }
  }
}
$("folder").onchange = e => {
  if (e.target.files.length) {
    linkFolder(e.target.files)
    for (const card of cards.values()) card.remove()
    cards.clear()
    showProfile()
    schedule()
  }
  e.target.value = ""
}
$("open").onclick = () => $("file").click()
$("file").onchange = e => {
  const file = e.target.files[0]
  if (file) load(file)
  e.target.value = ""
}
$("saved").onclick=()=>chooseTree(access,load)
window.addEventListener("tree-catalog-changed",()=>{
  if(access) savedLabel()
})
window.addEventListener("open-server-tree",e=>load(null,e.detail))
async function start(setup=false) {
  const requested = location.hash.slice(1)
  if (/^([0-9a-f]{64}|[0-9a-f-]{36})$/.test(requested)) return load(null,requested)
  const items = await listTrees()
  if(!setup && !items.length) {
    document.body.classList.add("no-tree")
    return notice("No active trees. Import a file or use Switch trees to add the example.")
  }
  return load(null,items[0]?.id)
}
signIn(start)
