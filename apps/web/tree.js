import {indexCodes,numberingGedcom,openCodes} from "./numbering.js"
import {PeopleLists} from "./lists.js"
import {openEditor,editorOpen} from "./editor.js"
import {shared} from "./person-form.js"
import {signIn, configureAccount, chooseTree, request} from "./account.js"
import { fillPortrait, mediaPanel, openTimeline, setMedia, linkFolder } from "./media.js"
import {openMap,coordinates} from "./map.js"
import { codeHit, findPeople, matchingPlace } from "./find.js"
import { bloodline, familyFan, directLine, layout, listLayout, bounds, route, W, H } from "./layout.js"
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

let access, units=[]
function updateNumbering(snapshot,tree) {
  $("codes").hidden=!access.admin
  units=tree.families
  access.numbering=snapshot.numbering||[]
  indexCodes(people,access.numbering)
  search.placeholder="Name, initials, family code or place"
}
function numberingPanel(p) {
  for(const row of p.numbering||[]) {
    const note=row.issue || (row.recorded && row.recorded!==row.calculated ? `Calculated: ${row.calculated}` : row.recorded ? "Recorded" : "Calculated")
    const code=element("button","register-code")
    code.append(element("small","",row.name),element("strong","",row.recorded||row.calculated||"Review order"),
      element("small","",row.conflict ? `Check discrepancy · ${note}` : note))
    code.onclick=()=>editPerson({pane:"Numbering"})
    profile.append(code)
  }
  const edit=element("button","register-tools","Edit order and codes")
  edit.onclick=()=>editPerson({pane:"Numbering"})
  profile.append(edit)
}

$("codes").onclick=()=>manageCodes()
function manageCodes(state) {
  if(!access?.admin) return
  openCodes({people,registers:access.numbering,jump:i=>focusPerson(i),download:downloadCodes,
    edit:(i,creating,previous)=>{
      const ids=access.numbering.map(r=>r.system.id)
      focusPerson(i)
      editPerson({pane:"Numbering",newRegister:creating},()=>{
        const added=access.numbering.find(r=>!ids.includes(r.system.id))
        manageCodes(added ? {id:added.system.id} : previous)
      })
    }
  },state)
}

function downloadCodes() {
    if(!confirm("Export all names, birth dates, sex, family links, sibling orders and numbering records? This private extract omits other profile data and media.")) return
    try {
      const file=new Blob([numberingGedcom(people,units,access.numbering)],{type:"text/vnd.familysearch.gedcom"})
      const a=element("a")
      a.download="branchfolk-numbering.ged"
      a.href=URL.createObjectURL(file)
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),1000)
    } catch(err) {notice(err.message)}
}
function accessBar(p) {
  const bar = element("div","access")
  if (!p.editable && !p.suggestible) {
    bar.classList.add("restricted")
    bar.setAttribute("role","status")
    bar.append(element("strong","","View only · " + access.actor),
      element("span","","You don’t have permission to edit this person. Ask a tree owner for access."))
    return bar
  }
  const edit = element("button","primary",p.suggestible ? "Suggest changes" : "Edit details")
  edit.onclick = () => editPerson()
  bar.append(element("span","",access.actor + (access.admin ? " · Admin" : p.suggestible ? " · Contributor" : " · Can edit")), edit)
  return bar
}

// Permission checks here only shape the controls. The server enforces them.
const canEdit = p => Boolean(p.editable || p.suggestible)
function editPerson(target={},done) {
  const p=people[current]
  if (!access || !canEdit(p)) return
  const snapshot=access, index=current
  openEditor({people,index,access,target,avatar,addRelative:startAdd,
    save:changes=>saveDetails(p,snapshot,changes),
    done:done||(()=>profile.querySelector(".access button")?.focus())})
}
function startAdd(relation) {
  if (!access?.admin) return
  if (line) toggleLine(line.kind)
  const snapshot=access, anchor=relation==="person" ? "" : people[current].id, key=crypto.randomUUID()
  openEditor({people,index:current,access,relation,avatar,
    save:({details,pedigree="",parents=[]})=>createPerson(snapshot,{key,anchor,relation,pedigree,parents,details})})
}
$("addPerson").onclick=()=>startAdd("person")

function relativeButtons() {
  const actions=element("div","add-relatives")
  for(const kind of ["Parent","Partner","Sibling","Child"]) {
    const control=element("button","","+ "+kind)
    control.setAttribute("aria-label","Add "+kind.toLowerCase())
    control.onclick=()=>startAdd(kind.toLowerCase())
    actions.append(control)
  }
  const manage=element("button","manage","Link existing people or fix relationships")
  manage.onclick=()=>editPerson({pane:"Family"})
  actions.append(manage)
  profile.append(element("h3","","Add relative"),actions)
}

async function createPerson(snapshot,addition) {
  transfer(true)
  try {
    const res=await request(`/api/trees/${snapshot.id}/people`,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({revision:snapshot.revision,addition})
    })
    if (!res.ok) throw Error(await res.text() || "Unable to add person. Check your tree access.")
    const {tree,example,...meta}=await res.json()
    if (access!==snapshot) return
    const root=fan && filterMode==="all" && addition.anchor ? fan[0].id : null
    if(fan || filterMode!=="all") switchView(false,"all")
    clearLine()
    access={...meta,actor:tree.actor,admin:tree.admin,attach:tree.attach}
    people=tree.people
    updateNumbering(meta,tree)
    configureAccount(access,people,tree.families)
    setMedia(tree,example,meta.id,true)
    scene=null
    origins.clear()
    savedLabel()
    if(root!==null) {
      current=root
      build(root)
      center()
      switchView(true)
      focusPerson(people.length-1,false,false)
    } else focusPerson(people.length-1)
    if(command.open) refresh()
  } finally { transfer(false) }
}

async function saveDetails(p,snapshot,changes) {
  transfer(true)
  try {
    const res = await request(`/api/trees/${snapshot.id}/details`, {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({revision:snapshot.revision,id:p.uid,snapshot:true,...changes})
    })
    if (res.status === 403) throw Error(await res.text() || "You no longer have permission to edit this person.")
    if (!res.ok) throw Error(await res.text() || "Unable to save these details.")
    if (access !== snapshot) return
    if (res.status === 202) return notice("Suggestion submitted for review.")
    const result = await res.json()
    if (access !== snapshot) return
    if (!result.tree) throw Error("Update the server before editing.")
    access.revision = result.revision
    const updated=new Map(result.tree.people.map(person=>[person.uid,person]))
    for(const person of people) {
      const next=updated.get(person.uid)
      if(!next) return location.reload()
      Object.assign(person,next)
    }
    updateNumbering(result,result.tree)
    configureAccount(access,people,result.tree.families)
    savedLabel()
    if(changes.links || changes.couples) {
      // Links decide who is on the canvas and where.
      if(line) toggleLine(line.kind)
      origins.clear()
      if(treeCamera) treeCamera.scene=null
      if(filterMode==="list") showList()
      else if(filterMode==="bloodline") showBloodline()
      else if(!fan) { build(current); center() }
    }
    if(fan) drawFan(fan[0].id)
    for (const card of cards.values()) card.remove()
    cards.clear()
    showProfile(section)
    schedule()
    if (command.open) refresh()
  } finally { transfer(false) }
}

let line, original
const lineButton=$("lineage"), maternalButton=$("maternal"), eye=$("others")
function updateLineControls() {
  lineButton.setAttribute("aria-pressed",String(line?.kind==="paternal"))
  maternalButton.setAttribute("aria-pressed",String(line?.kind==="maternal"))
  $("traceOff").setAttribute("aria-pressed",String(!line))
  eye.hidden=!line || !!fan || filterMode!=="all"
  eye.classList.toggle("isolated",Boolean(original))
  eye.setAttribute("aria-pressed",String(Boolean(original)))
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
  if (!access || editorOpen()) return
  if (kind && line?.kind!==kind) return renderLine(false,kind)
  if (original) toggleOthers()
  clearLine()
  showProfile()
  schedule()
}
$("traceOff").onclick=()=>{ if(line) toggleLine() }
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
        showProfile("Media")
        profile.querySelector(".media:last-of-type")?.scrollIntoView({block:"nearest"})
      }
      notice("Attached "+file.name)
    } catch(err) { if(access===snapshot) notice(err.message) }
    finally {button.disabled=false;button.textContent="Attach media"}
  }
  return button
}

let section="Overview"
function showProfile(name="Overview") {
  section=name
  maternalButton.disabled=!Array.isArray(people[current]?.maternal)
  maternalButton.title=Array.isArray(people[current]?.maternal) ? "Trace the recorded maternal line (mtDNA research)" : "Restart the updated server for maternal tracing"
  lineButton.disabled=!Array.isArray(people[current]?.paternal)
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
  const editable=canEdit(p)
  function tool(text,target) {
    const control=element("button","panel-tool",text)
    control.onclick=()=>editPerson(target)
    profile.append(control)
  }
  const events=[{label:"Born",tag:"BIRT",date:p.birth,place:p.birthplace,fields:p.birth_fields,witnesses:p.birth_witnesses},...(p.events||[])]
  if(p.death || p.deathplace || p.deceased || p.death_fields?.length || p.death_witnesses?.length)
    events.push({label:"Died",tag:"DEAT",date:p.death,place:p.deathplace,fields:p.death_fields,witnesses:p.death_witnesses})
  const dateKey=date=>{
    const match=date?.match(/\b(?:(?:(\d{1,2}) )?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{4})\b/)
    if(!match) return Infinity
    const month="JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ").indexOf(match[2])+1
    return Number(match[3])*10000+month*100+Number(match[1]||0)
  }
  events.sort((a,b)=>dateKey(a.date)-dateKey(b.date))
  const start=dateKey(p.birth), end=dateKey(p.death)
  const exact=d=>d%10000>=101 && d%100>0 && d%100<=31
  const age=exact(start) && exact(end) && end>=start && [p.birth,p.death].every(d=>d.split(" ").length===3)
    ? `Age ${Math.floor(end/10000)-Math.floor(start/10000)-Number(end%10000<start%10000)}` : ""
  const summary=[p.birth && `Born ${p.birth}`,p.death && `Died ${p.death}`,age,p.events?.find(e=>e.tag==="OCCU")?.value].filter(Boolean)
  if(summary.length) profile.append(element("small","life-summary",summary.join(" · ")))
  const membership=element("button","panel-tool","Add to list…")
  membership.setAttribute("aria-haspopup","dialog")
  membership.onclick=()=>manageLists(current)
  profile.append(membership)
  const tabs=element("div","profile-tabs")
  tabs.setAttribute("role","group")
  tabs.setAttribute("aria-label","Person details")
  profile.append(tabs)
  const sections=["Overview","Timeline","Family","Media","Sources","Notes"]
  function title(text) { profile.append(element("h3","",text)) }
  function field(label,value) {
    if(!value) return
    const row=element("div","event")
    row.append(element("span","",label),element("div","field-text",value))
    profile.append(row)
  }
  const group=item=>item.path.startsWith("SOUR")?"Sources":item.path.includes("NOTE")?"Notes":"Overview"
  const typeNames={BIRTH:"Birth name",MARRIED:"Married name",AKA:"Also known as",ADOPTED:"Adopted name",IMMIGRANT:"Immigrant name",RELIGIOUS:"Religious name"}
  const roleLabel=role=>({WITN:"Witness",GODP:"Godparent",FRIEND:"Friend",OFFICIATOR:"Officiant",CLERGY:"Clergy",FATH:"Father",MOTH:"Mother",HUSB:"Husband",WIFE:"Wife",BOTH:"Both parents"})[role]||role
  function timeline(list) {
    for(const e of list) {
      const row=element("div","milestone")
      row.append(element("strong","",e.label))
      if(editable && (access.admin || !shared(e))) {
        const pencil=element("button","edit-event","Edit")
        pencil.setAttribute("aria-label",`Edit ${e.label}${e.date ? ", "+e.date : ""}`)
        pencil.onclick=()=>editPerson(e.tag==="BIRT" ? {focus:"birth"} : e.tag==="DEAT" ? {focus:"death"} : {pane:"Timeline",event:e})
        row.append(pencil)
      }
      if(e.date) row.append(element("small","",e.date))
      if(e.value && e.value!=="Y") row.append(element("div","field-text",e.value))
      for(const id of e.partners||[]) {
        const link=element("button","partner",people[id].name)
        link.onclick=()=>focusPerson(id)
        row.append(link)
      }
      for(const a of e.witnesses||[]) {
        const link=element("button","partner",roleLabel(a.role)+" · "+people[a.person].name)
        link.onclick=()=>focusPerson(a.person)
        row.append(link)
      }
      if(e.place) row.append(element("div","",e.place))
      for(const item of e.fields||[]) row.append(element("small","field-text",`${item.label}: ${item.path==="FAMC.ADOP"?roleLabel(item.value):item.value}`))
      const point=coordinates(e)
      if(point) {
        const [lon,lat]=point
        const link=element("a","map-link","View on OpenStreetMap ↗")
        link.href=`https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=13/${lat}/${lon}`
        link.target="_blank"
        link.rel="noreferrer noopener"
        row.append(link)
      }
      if(!row.querySelector(":scope>:not(strong,.edit-event)")) row.append(element("small","","Date unknown"))
      profile.append(row)
    }
  }
  if(section==="Overview") {
    profile.append(accessBar(p))
    if(access.admin) numberingPanel(p)
    const about=p.fields?.find(f=>group(f)==="Notes")
    if(about) { title("About"); profile.append(element("p","field-text",about.value)) }
    title("Names")
    for(const [i,name] of (p.names||[]).entries()) {
      const type=name.parts.find(f=>f.path==="TYPE")?.value
      field(typeNames[type] || type || (i?"Other name":"Recorded name"),name.text)
      for(const f of name.parts) if(f.path!=="TYPE" && group(f)==="Overview") field(f.label,f.value)
    }
    if(!p.names?.length) field("Display name",p.name)
    if(p.aliases?.length && !p.names?.length) field("Also known as",p.aliases.join(" · "))
    title("Personal details")
    field("Sex",({F:"Female",M:"Male",X:"Other",U:"Unknown"})[p.sex] || p.sex)
    for(const f of p.fields||[]) if(group(f)==="Overview" && f.path!=="_BFNUM" && !f.path.startsWith("REFN._BF")) field(f.label,f.value)
    for(const e of events) if(e.value && e.value!=="Y") field(e.label,e.value)
    title("Life events")
    timeline(events.filter(e=>e.tag==="BIRT" || e.tag==="DEAT" || e.date))
    if(access.admin) relativeButtons()
  } else if(section==="Timeline") {
    title("Life events")
    if(editable) tool("+ Add event or fact",{pane:"Timeline",create:"event"})
    timeline(events)
  } else if(section==="Family") {
    if(access.admin) relativeButtons()
    const siblings=new Set(p.siblings||[])
    for(const parent of p.parents) for(const id of people[parent].children) if(id!==current) siblings.add(id)
    for(const [label,ids] of [["Parents",p.parents],["Partners",p.partners||[]],["Siblings",[...siblings]],["Children",p.children]]) {
      title(`${label} · ${ids.length}`)
      if(!ids.length) profile.append(element("small","","None recorded"))
      for(const id of ids) {
        const row=button(id)
        if(label==="Parents" || label==="Children") {
          const [child,parent]=label==="Parents"?[p,id]:[people[id],current]
          const role=child.adoptive?.includes(parent)?(label==="Parents"?"Adoptive":"Adopted"):child.foster?.includes(parent)?"Foster":""
          const recorded=child.parent_links?.find(link=>link.person===parent)
          const status=({CHALLENGED:"Challenged",DISPROVEN:"Disproven",PROVEN:"Proven"})[recorded?.status]
          const relationship=[role || (recorded?.pedigree==="BIRTH"?"Birth":""),status].filter(Boolean)
          if(relationship.length) row.querySelector("small").prepend(relationship.join(" · ")+" · ")
        }
        profile.append(row)
      }
    }
    for(const a of p.associations||[]) {
      title([a.context,roleLabel(a.role)].filter(Boolean).join(" · "))
      profile.append(button(a.person))
    }
  } else if(section==="Media") {
    mediaPanel(profile,p,()=>$("folder").click(),access.attach && p.editable ? attachButton(p) : null)
    if(!p.media.length) profile.append(element("p","","No media attached."))
  } else {
    if(editable && access.admin) tool(section==="Notes" ? "+ Add note" : "+ Add source",{pane:"Notes & sources",create:section==="Notes" ? "note" : "source"})
    let count=0
    for(const item of [{label:"Person",fields:p.fields},...(p.names||[]).map(n=>({label:n.text,fields:n.parts})),...events]) {
      const fields=item.fields?.filter(f=>group(f)===section)
      if(!fields?.length) continue
      count++
      title([item.label,item.date].filter(Boolean).join(" · "))
      for(const f of fields) field(f.label,f.value)
    }
    if(!count) profile.append(element("p","",`No ${section.toLowerCase()} available.`))
  }
  for(const name of sections) {
    const tab=element("button","",name)
    tab.setAttribute("aria-pressed",String(section===name))
    tab.onclick=()=>{
      showProfile(name)
      profile.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})
    }
    tabs.append(tab)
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

let filterMode="all", fan=null, treeCamera
function chooseSlot(anchor,kind) {
  const dialog=$("fanSlot")
  dialog.querySelector("h2").textContent="Add "+kind+" for "+people[anchor].name
  dialog.querySelectorAll("button").forEach((button,i)=>button.onclick=()=>{
    dialog.close()
    if(i===2) return
    focusPerson(anchor,false,false)
    if(i===0) startAdd(kind)
    else editPerson({pane:"Family",find:kind})
  })
  dialog.showModal()
}
function drawFan(root) {
  fan=familyFan(people,root,{editable:access?.admin,members:filterMode==="list"?members:null,birthOnly:filterMode==="bloodline"})
  graph.replaceChildren()
  cards.clear()
  const svg=document.createElementNS("http://www.w3.org/2000/svg","svg")
  svg.style.cssText="overflow:visible;width:1px;height:1px;position:absolute"
  graph.append(svg)
  const polar=(r,t)=>[r*Math.cos(t),r*Math.sin(t)]
  const partnerRing=fan.some(p=>p.partner)?1:0
  for(const {id,depth,start,end,branch,down,partner,slot,anchor} of fan) {
    const person=slot?{name:"+ Add "+slot}:people[id], inner=100+(depth-1)*136, outer=inner+136
    const group=document.createElementNS(svg.namespaceURI,"g")
    if(!slot) group.dataset.id=id
    const relation=slot?"Add "+slot:partner?"Partner":down?["","Child","Grandchild","Great-grandchild"][depth-partnerRing]:["Center","Parent","Grandparent","Great-grandparent"][depth]
    group.dataset.relation=relation
    group.setAttribute("tabindex","0")
    group.setAttribute("role","button")
    group.setAttribute("aria-label",slot?relation+" for "+people[anchor].name:person.name+" · "+relation+" · Center in fan")
    const shape=document.createElementNS(svg.namespaceURI,depth?"path":"circle")
    if(depth) {
      const arc=+(end-start>Math.PI)
      shape.setAttribute("d",`M${polar(inner,start)} A${inner} ${inner} 0 ${arc} 1 ${polar(inner,end)} L${polar(outer,end)} A${outer} ${outer} 0 ${arc} 0 ${polar(outer,start)} Z`)
    } else shape.setAttribute("r",100)
    const palette=[["#80c8b2","#a5d9c5","#c7e9d8"],["#ebba82","#f4d09c","#f9e1bb"],["#91c8e3","#b4dbee","#d0eaf7"]]
    shape.setAttribute("fill",slot?"#dde8e1":partner?"#88c9ce":down?["#bfa5e8","#d6c2f4","#e8dcfa","#efe6fc"][depth-1]:depth?palette[branch%3][depth-1]:"#174e42")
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
    if(slot) {
      group.onclick=()=>chooseSlot(anchor,slot)
      group.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();chooseSlot(anchor,slot)}}
      continue
    }
    group.onclick=e=>focusPerson(id,true,e.detail===0)
    group.ondblclick=()=>{if(!suppressClick) focusPerson(id)}
    group.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();focusPerson(id)}}
  }
  for(const down of [false,true]) {
    const depth=fan.reduce((d,n)=>n.down===down?Math.max(d,n.depth):d,0)
    if(!depth) continue
    const label=element("div","fan-direction"+(down?" below":""),down?"↓ Family":"↑ Ancestors")
    label.dataset.offset=(down?1:-1)*(100+136*depth)
    graph.append(label)
  }
  if(fan.length===1) {
    const empty=element("div","fan-empty",filterMode==="all"?"No recorded parents or children":"No parents or children match this filter")
    graph.append(empty)
  }
  fit()
}
const listDialog=$("peopleList"), listMenu=$("listMenu")
let lists=new PeopleLists(), members=new Set()
function listKey() {
  return "branchfolk:list:"+JSON.stringify([access.actor,access.id])
}
function loadList() {
  let saved
  try { saved=JSON.parse(localStorage.getItem(listKey())) } catch {}
  lists=new PeopleLists(saved)
  members=lists.members(people)
  listDialog.close()
  if(listMenu.matches(":popover-open")) listMenu.hidePopover()
  listCount()
}
function listCount() {
  const label=filterMode==="list" ? lists.active.name+" ("+members.size+")" : "List"
  $("listLabel").textContent=label
  $("listView").title="Choose list · "+label
}
function saveLists(refresh=false) {
  try {
    localStorage.setItem(listKey(),JSON.stringify(lists))
  } catch { notice("List changes are available for this session only.") }
  if(refresh) {
    members=lists.members(people)
    if(filterMode==="list") {
      if(members.size) showList()
      else setFilter("all")
    }
  }
  listCount()
}
function applyList(index) {
  lists.selected=index
  saveLists(true)
  if(members.size) setFilter("list")
  else editList(index)
}
function listRow(name,detail,action,run) {
  const row=element("button","list-row"), copy=element("span","copy")
  copy.append(element("strong","",name),element("small","",detail))
  row.append(copy,element("span","list-action",action))
  row.onclick=run
  return row
}
listMenu.addEventListener("beforetoggle",e=>{
  if(e.newState!=="open") return
  const rect=$("listView").getBoundingClientRect()
  listMenu.style.left=Math.max(8,Math.min(rect.left,innerWidth-288))+"px"
  listMenu.style.bottom=innerHeight-rect.top+6+"px"
  listMenu.style.maxHeight=Math.max(80,rect.top-16)+"px"
  const rows=$("listOptions")
  rows.replaceChildren()
  lists.items.forEach((item,index)=>{
    const row=element("button","",item.name)
    row.append(element("span","",item.ids.length ? String(item.ids.length) : "Empty"))
    row.setAttribute("aria-pressed",String(filterMode==="list" && index===lists.selected))
    row.onclick=()=>{
      listMenu.hidePopover()
      if(item.ids.length) applyList(index)
      else editList(index)
    }
    rows.append(row)
  })
})
$("manageLists").onclick=()=>{listMenu.hidePopover(); manageLists()}
$("listClose").onclick=()=>listDialog.close()
function listScreen(title) {
  $("listTitle").textContent=title
  for(const id of ["listForm","listSearch","listFooter"]) $(id).hidden=true
  $("listActions").hidden=false
  $("listActions").replaceChildren()
  $("listResults").replaceChildren()
  $("listResults").scrollTop=0
  if(!listDialog.open) listDialog.showModal()
}
function listAction(text,run) {
  const button=element("button","",text)
  button.onclick=run
  $("listActions").append(button)
}
function manageLists(person=null) {
  listScreen(person===null ? "Manage lists" : "Add "+people[person].name+" to a list")
  const results=$("listResults")
  listAction("+ Create list",()=>nameList(null,person))
  lists.items.forEach((item,index)=>{
    const onList=person!==null && lists.has(people[person],index)
    const row=listRow(item.name,item.ids.length+" "+(item.ids.length===1?"person":"people"),
      person===null?"Edit":onList?"Added":"Add",()=>{
        if(person===null) return editList(index)
        lists.setMember(people[person],true,index)
        saveLists(index===lists.selected)
        manageLists(person)
      })
    row.disabled=onList
    results.append(row)
  })
}
function nameList(index,person=null) {
  const rename=index!==null
  $("listForm").hidden=false
  $("listActions").hidden=true
  $("listError").textContent=""
  $("listSave").textContent=rename ? "Rename" : person===null ? "Create" : "Create & add"
  $("listName").value=rename ? lists.items[index].name : ""
  $("listName").focus()
  $("listName").select()
  $("listCancel").onclick=()=>{
    $("listForm").hidden=true
    $("listActions").hidden=false
  }
  $("listForm").onsubmit=e=>{
    e.preventDefault()
    const error=lists.nameList($("listName").value,index)
    if(error) {
      $("listError").textContent=error
      return
    }
    const target=rename ? index : lists.items.length-1
    if(person!==null) lists.setMember(people[person],true,target)
    saveLists()
    if(person!==null) manageLists(person)
    else editList(target)
  }
}
function editList(index) {
  listScreen(lists.items[index].name)
  listAction("← Lists",()=>manageLists())
  listAction("Rename",()=>nameList(index))
  const search=$("listSearch"), results=$("listResults")
  search.hidden=false
  search.value=""
  $("listFooter").hidden=false
  $("listApply").onclick=()=>{listDialog.close();applyList(index)}
  const selected=lists.members(people,index)
  function count() {
    $("listCount").textContent=selected.size+(selected.size===1?" member":" members")
    $("listApply").disabled=!selected.size
  }
  function render() {
    const query=search.value.trim()
    const ids=query ? findPeople(people,query) : [...selected]
    results.replaceChildren()
    results.scrollTop=0
    if(!ids.length) results.textContent=query ? "No matching people" : "Search above to add the first person."
    const more=element("button","","Show more")
    let offset=0
    function page() {
      more.remove()
      for(const i of ids.slice(offset,offset+50)) {
        const p=people[i]
        const row=listRow(p.name,[p.birth,p.id].filter(Boolean).join(" · "),selected.has(i)?"Remove":"Add",()=>{
          const add=!selected.has(i)
          lists.setMember(p,add,index)
          if(add) selected.add(i)
          else selected.delete(i)
          saveLists(index===lists.selected)
          count()
          if(!query) return render()
          row.lastChild.textContent=add?"Remove":"Add"
        })
        results.append(row)
      }
      offset+=50
      if(offset<ids.length) results.append(more)
    }
    more.onclick=page
    page()
  }
  search.oninput=render
  count()
  render()
  search.focus()
}
function showList() {
  if(!members.has(current)) {
    current=members.values().next().value
    if(line) line=directLine(people,current,line.kind)
    showProfile()
  }
  if(fan) return drawFan(current)
  swapScene(listLayout(people,members))
  updateLineControls()
  fit()
}

function showBloodline() {
  swapScene(bloodline(people,current))
  updateLineControls()
  fit(true)
}

function setFilter(filter) {
  switchView(!!fan,filter)
}
function switchView(useFan,filter=filterMode) {
  if(!scene || (useFan===!!fan && filter===filterMode)) return
  if(original) toggleOthers()
  if(!fan && filterMode==="all") treeCamera={x,y,scale,current,scene}
  filterMode=filter
  listCount()
  fan=useFan?[]:null
  $("treeView").setAttribute("aria-pressed",String(!useFan))
  $("fanView").setAttribute("aria-pressed",String(useFan))
  $("allView").setAttribute("aria-pressed",String(filterMode==="all"))
  $("bloodlineView").setAttribute("aria-pressed",String(filterMode==="bloodline"))
  $("listView").setAttribute("aria-pressed",String(filterMode==="list"))
  document.body.classList.toggle("fan",useFan)
  document.querySelector(".hint").textContent=useFan?"Double-click a relative to recenter":
    filterMode==="bloodline"?"Select a person to see their ancestors and descendants":"Drag canvas or cards · Scroll to zoom"
  if(useFan) setDetails(true)
  if(filterMode==="list") showList()
  else if(useFan) drawFan(current)
  else if(filterMode==="bloodline") showBloodline()
  else {
    if(treeCamera.scene?.nodes.has(current)) swapScene(treeCamera.scene)
    else build(current)
    if(treeCamera.scene && current===treeCamera.current) ({x,y,scale}=treeCamera)
    else center()
    treeCamera=null
    schedule()
  }
  updateLineControls()
}
$("treeView").onclick=()=>switchView(false)
function visiblePeople() {
  return filterMode==="list"?members:filterMode==="bloodline"?bloodline(people,current).nodes:null
}
function showTimeline() {
  openTimeline($("mediaTimeline"),people,visiblePeople(),()=>$("folder").click())
}
$("mediaView").onclick=showTimeline
$("mapView").onclick=()=>{
  const visible=visiblePeople()
  openMap($("residences"),people,id=>focusPerson(id),id=>!visible || visible.has(id))
}
$("fanView").onclick=()=>switchView(true)
$("allView").onclick=()=>setFilter("all")
$("bloodlineView").onclick=()=>setFilter("bloodline")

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
    for(const g of graph.querySelectorAll("g")) {
      const id=+g.dataset.id, traced=line?.scene.nodes.has(id)
      g.classList.toggle("selected",id===current && current!==fan[0].id)
      for(const kind of ["maternal","paternal"]) g.classList.toggle(kind,!!traced && line.kind===kind)
    }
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
  if(filterMode!=="bloodline") for(const n of scene.nodes.values()) {
    const p=people[n.id]
    for(const id of [...p.partners||[],...p.siblings||[]]) {
      const other=scene.nodes.get(id)
      if (!other || id<=n.id) continue
      ctx.strokeStyle=[id,n.id].includes(current)?"#29745e":"#829f93"
      ctx.lineWidth=2
      ctx.beginPath()
      ctx.moveTo(n.x+W/2,n.y+H/2)
      ctx.lineTo(other.x+W/2,other.y+H/2)
      ctx.stroke()
    }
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
  if (filterMode==="list") return showList()
  if (filterMode==="bloodline") return showBloodline()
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
  if (e.key === "Escape" && !$("mediaTimeline").open && !$("codesDialog").open && !listMenu.matches(":popover-open") && !listDialog.open && !editorOpen() && !$("accountDialog").open && !document.querySelector(".photo-view[open]") && !command.open && !command.contains(e.target)) setDetails(false)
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
    const offset = (filterMode==="all" && !original && offsets.get(n.id)) || {x:0,y:0}
    offset.x += dx/scale
    offset.y += dy/scale
    if (filterMode==="all" && !original) offsets.set(n.id,offset)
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
  if(filterMode==="list" && !members.has(i)) setFilter("all")
  if(fan) {
    if(move && remember && i!==fan[0].id) trail.push(fan[0].id)
    current=i
    if(line) line=directLine(people,i,line.kind)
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
  if (line && filterMode==="bloodline") {
    line=directLine(people,i,line.kind)
    showProfile()
    return showBloodline()
  }
  if (line && (filterMode==="list" || origins.get(i)===startId)) return renderLine(move)
  if (line) clearLine()
  showProfile()
  const opening = document.body.classList.contains("wide") && (remember || move)
  setDetails(remember || move)
  if (filterMode==="bloodline") return showBloodline()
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
    const hit=codeHit(people[id],search.value)
    const place=matchingPlace(people[id],search.value)
    if(place) meta.textContent=place+" · "+meta.textContent
    if(hit) meta.textContent=hit.label+"  ·  "+meta.textContent
    else if (meta.textContent !== people[id].id) meta.textContent += "  ·  " + people[id].id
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
  if ($("mediaTimeline").open || $("fanSlot").open || $("residences").open || $("codesDialog").open || listDialog.open || $("accountDialog").open || editorOpen() || e.isComposing || document.querySelector(".photo-view[open]")) return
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
    $("addPerson").hidden=!access.admin
    setMedia(tree, example, snapshot.id)
    if(fan || filterMode!=="all") switchView(false,"all")
    people = tree.people
    updateNumbering(snapshot,tree)
    loadList()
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
    if ($("mediaTimeline").open) showTimeline()
    if (profile.childElementCount) showProfile(section)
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
