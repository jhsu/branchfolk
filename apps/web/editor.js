import {make,action,card,choice,input,dateInput,placeInput,fields,eventFields,identifierFields,nameCard,eventPicker,shared,coupleEvents,events} from "./person-form.js"
import {numberingEditor} from "./numbering.js"
import {findPeople} from "./find.js"

const dialog=document.getElementById("editor")
const kinds=[["parent","Parents"],["partner","Partners"],["sibling","Siblings"],["child","Children"]]
const lists={parent:"parents",partner:"partners",sibling:"siblings",child:"children"}
const pedigrees=[["","Type not specified"],["BIRTH","Birth"],["ADOPTED","Adoptive"],["FOSTER","Foster"]]
const pedigree=(child,parent)=>child.parent_links?.find(link=>link.person===parent)?.pedigree
  || (child.adoptive?.includes(parent) ? "ADOPTED" : child.foster?.includes(parent) ? "FOSTER" : "")

export const editorOpen=()=>dialog.open

// One draft covers every section. Nothing reaches the server until Save.
export function openEditor({people,index,access,relation="",target={},avatar,save,addRelative,done}) {
  const adding=Boolean(relation), anchor=people[index]
  const p=adding ? {} : anchor
  const admin=access.admin
  const form=make("form","editor")
  const title=adding ? relation==="person" ? "New person" : `New ${relation} of ${anchor.name}` : p.name
  const role=admin ? "You can edit everything, including relationships"
    : p.suggestible ? "Your changes will be sent to a tree admin for review" : "You can edit this person’s details"

  const head=make("header","editor-head"), identity=make("div")
  const heading=make("h2","",title)
  heading.id="editorTitle"
  identity.append(heading,make("small","",role))
  if(!adding) head.append(avatar(index))
  head.append(identity)
  action(head,"×",()=>guard(close),"close").setAttribute("aria-label","Close editor")
  const nav=make("nav","editor-nav"), body=make("div","editor-body")
  nav.setAttribute("aria-label","Sections")
  const panes=new Map()
  function pane(name) {
    const box=make("div","editor-pane"), tab=action(nav,name,()=>show(name)), count=make("span")
    tab.append(count)
    box.hidden=true
    body.append(box)
    panes.set(name,{box,tab,count})
    return box
  }
  function show(name) {
    for(const [key,{box,tab}] of panes) {
      box.hidden=key!==name
      if(key===name) tab.setAttribute("aria-current","true")
      else tab.removeAttribute("aria-current")
    }
    body.scrollTop=0
  }
  const tally=(name,n)=>{panes.get(name).count.textContent=n || ""}

  const places=make("datalist")
  places.id="known-places"
  const known=new Set(people.flatMap(q=>[q.birthplace,q.deathplace,...(q.events||[]).map(e=>e.place)]).filter(Boolean))
  places.append(...[...known].sort().map(value=>new Option("",value)))

  // Basics
  const basics=pane("Basics")
  let family
  if(adding && relation!=="person") family=relationCard()
  const who=card(basics), grid=make("div","editor-grid")
  who.append(grid)
  const display=input(grid,"Display name",p.name)
  display.required=true
  display.name="name"
  display.maxLength=200
  const sex=choice(grid,"Sex",[["","Not recorded"],["F","Female"],["M","Male"],["X","Other"],["U","Unknown"]],p.sex)
  function vital(key,name,defaults) {
    const box=card(basics,name), row=make("div","editor-grid")
    const inner=make("div")
    box.append(inner)
    inner.append(row)
    const date=dateInput(row,"Date",p[key]), where=placeInput(row,"Place",p[key+"place"])
    const more=make("details")
    more.append(make("summary","","More about this "+name.toLowerCase()))
    more.open=Boolean(p[key+"_fields"]?.length)
    inner.append(more)
    return {box,inner,date,where,more,extra:eventFields(more,p[key+"_fields"],admin,defaults)}
  }
  const birth=vital("birth","Birth",["DATE.TIME"]), death=vital("death","Death",["CAUS","AGE"])
  const toggle=make("label","check","This person has died"), deceased=make("input")
  deceased.type="checkbox"
  deceased.checked=Boolean(p.deceased||p.death||p.deathplace||p.death_fields?.length||p.death_witnesses?.length)
  toggle.prepend(deceased)
  death.inner.before(toggle)
  const showDeath=()=>{death.inner.hidden=!deceased.checked}
  deceased.onchange=showDeath
  showDeath()

  // Names
  const namesPane=pane("Names"), nameRows=make("div"), names=new Set()
  namesPane.append(make("p","editor-note","Record birth, married, translated and other names. The display name on the tree stays under Basics."),nameRows)
  function addName(name={}) {
    const row=nameCard(nameRows,name,admin,()=>{names.delete(row);tally("Names",names.size)})
    names.add(row)
    tally("Names",names.size)
    return row
  }
  for(const name of p.names||[]) addName(name)
  action(namesPane,"+ Add another name",()=>addName().focus(),"add")

  // Timeline
  const timeline=pane("Timeline")
  const eventRows=make("div","event-rows"), own=new Map(), couples=new Map(), removed=[]
  const chooser=make("div")
  action(timeline,"+ Add event or fact",()=>{
    if(chooser.hidden) startEvent()
    else chooser.hidden=true
  },"add primary")
  chooser.hidden=true
  timeline.append(chooser,eventRows)
  const picker=eventPicker(chooser,(tag,label)=>{
    chooser.hidden=true
    addEvent({tag,label:label||events[tag]},{open:true,fresh:true})
  })
  const startEvent=()=>{chooser.hidden=false;picker.open()}
  const countEvents=()=>tally("Timeline",own.size+couples.size)
  function milestone(name,date,where,edit) {
    const row=make("div","event-card fixed"), text=make("div")
    text.append(make("strong","",name),make("small","",[date,where].filter(Boolean).join(" · ") || "Not recorded"))
    row.append(text)
    action(row,"Edit in Basics",edit,"quiet")
    return row
  }
  function addEvent(e,{open=false,fresh=false,row}={}) {
    const together=shared(e)
    const partners=(e.partners||[]).map(i=>people[i].name).join(", ")
    if(together && !admin) {
      const box=make("div","event-card fixed"), text=make("div")
      text.append(make("strong","",e.label),make("small","",[e.date,partners,e.place].filter(Boolean).join(" · ")),
        make("small","","Shared family event. Only tree admins can edit it."))
      box.append(text)
      eventRows.append(box)
      return
    }
    const box=make("details","event-card"), summary=make("summary"), head=make("div")
    const name=make("strong"), detail=make("small")
    head.append(name,detail)
    summary.append(head)
    box.append(summary)
    box.open=open
    const inner=make("div","event-form"), grid=make("div","editor-grid")
    inner.append(grid)
    box.append(inner)
    const custom=["EVEN","FACT"].includes(e.tag)
    const label=custom ? input(grid,e.tag==="EVEN" ? "Event name" : "Fact name",e.label===events[e.tag] && fresh ? "" : e.label) : null
    if(label) label.placeholder=e.tag==="EVEN" ? "Military service, award…" : "Eye color, hobby…"
    let partner
    if(fresh && admin && !adding && coupleEvents.includes(e.tag)) {
      const options=(p.partners||[]).map(i=>[people[i].uid,people[i].name])
      partner=choice(grid,"Partner",[...options,["","Not recorded, add to this person only"]],options[0]?.[0])
      if(!options.length) inner.prepend(make("p","editor-note","To record this for both people, add the partner under Family and save first."))
    }
    const date=dateInput(grid,"Date",e.date), where=placeInput(grid,"Place",e.place)
    const flag=e.value==="Y"
    const value=input(grid,({OCCU:"Occupation",EDUC:"School or degree",RELI:"Religion",NATI:"Nationality",TITL:"Title",NCHI:"Number of children",NMR:"Number of marriages",IDNO:"Identification number"})[e.tag]||"Description",flag ? "" : e.value)
    const extra=eventFields(inner,e.fields,admin)
    const read=()=>({tag:e.tag,witness_key:e.witness_key||"",label:label?.value.trim()||e.label||events[e.tag],
      value:flag && !value.value ? "Y" : value.value,date:date.read(),place:where.value,fields:extra.read()})
    function refresh() {
      const current=read()
      const other=partner ? partner.value && partner.selectedOptions[0].text : partners
      name.textContent=current.label
      detail.textContent=[current.date,other && "with "+other,current.value!=="Y" && current.value,current.place].filter(Boolean).join(" · ") || "No date yet"
    }
    box.addEventListener("input",refresh)
    box.addEventListener("change",refresh)
    refresh()
    if(together) inner.prepend(make("p","editor-note",partners ? `Shared with ${partners}. Changes appear on both profiles.` : "Recorded on this person’s family."))
    if(e.witnesses?.length) inner.append(make("p","editor-note","Witnesses: "+e.witnesses.map(w=>people[w.person].name).join(", ")+". They stay linked."))
    if(together) couples.set(box,{index:row,before:JSON.stringify(read()),read})
    else own.set(box,{read,partner})
    if(!e.witness_key || together) action(inner,together ? "Remove for everyone" : "Remove",()=>{
      if(together) removed.push(row)
      own.delete(box)
      couples.delete(box)
      box.remove()
      countEvents()
    },"quiet danger")
    if(fresh) eventRows.prepend(box)
    else eventRows.append(box)
    countEvents()
    if(fresh) (label||date.control).focus()
    return box
  }
  const opened=new Map()
  if(!adding) eventRows.append(milestone("Born",p.birth,p.birthplace,()=>{show("Basics");birth.date.control.focus()}))
  for(const [row,e] of (p.events||[]).entries()) opened.set(e,addEvent(e,{row}))
  if(!adding && deceased.checked) eventRows.append(milestone("Died",p.death,p.deathplace,()=>{show("Basics");death.date.control.focus()}))
  countEvents()

  // Family
  const links=new Map()
  let findRelative=()=>{}
  if(!adding) familyPane()
  function familyPane() {
    const box=pane("Family")
    const explain=admin ? "Changes apply to both people when you save. Relationships can also affect who sees a branch you’ve shared by ancestors or descendants."
      : "Only tree owners and admins can change relationships."
    box.append(make("p","editor-note",explain))
    const siblings=new Set((p.parents||[]).flatMap(i=>people[i].children).filter(i=>i!==index && !p.siblings?.includes(i)))
    let total=0
    for(const [kind,name] of kinds) {
      const section=card(box,name), rows=make("div"), base=p[lists[kind]]||[]
      section.append(rows)
      const listed=new Set()
      const empty=make("p","editor-note","None recorded")
      rows.append(empty)
      const count=change=>{total+=change;empty.hidden=listed.size>0;tally("Family",total)}
      function link(i,original) {
        listed.add(i)
        const row=make("div","family-row"), copy=make("div")
        copy.append(make("strong","",people[i].name),make("small","",[people[i].birth && "b. "+people[i].birth,people[i].id].filter(Boolean).join(" · ")))
        row.append(avatar(i),copy)
        const before=original ? kind==="parent" ? pedigree(p,i) : kind==="child" ? pedigree(people[i],index) : "" : null
        let select
        if(kind==="parent" || kind==="child") {
          select=choice(row,"",pedigrees,before||"")
          select.setAttribute("aria-label",`Relationship type with ${people[i].name}`)
          select.disabled=!admin
        }
        const key=kind+i
        const set=()=>{
          const type=select?.value||""
          if(original && type===before) links.delete(key)
          else links.set(key,{other:people[i].uid,relation:kind,pedigree:type})
        }
        if(!original) set()
        if(select) select.onchange=set
        if(admin) action(row,"Unlink",()=>{
          if(original) links.set(key,{other:people[i].uid,relation:kind,remove:true})
          else links.delete(key)
          listed.delete(i)
          count(-1)
          if(!original) return row.remove()
          row.classList.add("unlinked")
          row.querySelectorAll("button,select").forEach(control=>{control.hidden=true})
          const undo=action(row,"Undo",()=>{
            undo.remove()
            row.classList.remove("unlinked")
            row.querySelectorAll("button,select").forEach(control=>{control.hidden=false})
            listed.add(i)
            links.delete(key)
            if(select) set()
            count(1)
          })
        },"quiet danger").setAttribute("aria-label",`Unlink ${people[i].name}`)
        rows.append(row)
        count(1)
      }
      for(const i of base) link(i,true)
      if(kind==="sibling") for(const i of siblings) {
        const row=make("div","family-row"), copy=make("div")
        copy.append(make("strong","",people[i].name),make("small","","Shares a parent"))
        row.append(avatar(i),copy)
        rows.append(row)
        empty.hidden=true
      }
      if(!admin) continue
      const tools=make("div","editor-tools")
      action(tools,`+ New ${kind}`,()=>guard(()=>addRelative(kind)))
      const search=personSearch(`Find an existing ${kind}`,i=>i!==index && !listed.has(i) && !(kind==="sibling" && siblings.has(i)),i=>{
        // Choosing someone just unlinked restores the original row.
        const previous=links.get(kind+i)
        if(previous?.remove) return [...rows.children].find(row=>row.classList.contains("unlinked") && row.textContent.includes(people[i].id))?.querySelector("button:last-child").click()
        link(i,false)
      })
      action(tools,"Link existing person",search.toggle)
      section.append(tools,search.box)
      const previous=findRelative
      findRelative=wanted=>wanted===kind ? search.toggle() : previous(wanted)
    }
  }
  function personSearch(name,allowed,choose) {
    const box=make("div","person-search"), query=input(box,name), results=make("div")
    query.type="search"
    query.placeholder="Name, family code or place"
    box.hidden=true
    box.append(results)
    function draw() {
      results.replaceChildren()
      const found=findPeople(people,query.value).filter(allowed).slice(0,8)
      for(const i of found) {
        const row=action(results,"",()=>{box.hidden=true;choose(i);changed()})
        const copy=make("span")
        copy.append(make("strong","",people[i].name),make("small","",[people[i].birth && "b. "+people[i].birth,people[i].id].filter(Boolean).join(" · ")))
        row.append(avatar(i),copy)
      }
      if(!found.length) results.append(make("p","editor-note","No matching people"))
    }
    query.oninput=draw
    query.onkeydown=e=>{
      if(e.key==="Enter") {e.preventDefault();results.querySelector("button")?.click()}
      if(e.key==="Escape") {e.preventDefault();e.stopPropagation();box.hidden=true}
    }
    return {box,toggle(){box.hidden=!box.hidden;if(!box.hidden){query.value="";draw();query.focus()}}}
  }
  // A new child or sibling often shares parents. Show the guess; never hide it.
  function relationCard() {
    const box=card(basics,"Relationship")
    let type=null
    const checks=[]
    if(relation!=="partner") {
      const row=make("div","editor-grid")
      box.append(row)
      const list=relation==="child" ? anchor.partners||[] : relation==="sibling" ? anchor.parents||[] : []
      if(relation!=="sibling" || list.length) type=choice(row,relation==="parent" ? "Type of parent" : "Type of parent link",pedigrees)
      if(list.length) {
        const group=make("fieldset")
        group.append(make("legend","",relation==="child" ? "Other parent" : "Shared parents"))
        for(const i of list) {
          const label=make("label","check",people[i].name), check=make("input")
          check.type="checkbox"
          check.checked=relation==="sibling" || list.length===1
          label.prepend(check)
          group.append(label)
          checks.push([check,people[i].id])
        }
        box.append(group)
      }
    }
    if(!box.querySelector("select,fieldset")) box.append(make("p","editor-note",`Will be linked as ${relation} of ${anchor.name}.`))
    return ()=>({pedigree:type?.value||"",parents:checks.filter(([check])=>check.checked).map(([,id])=>id)})
  }

  // Notes & sources
  const other=pane("Notes & sources")
  let notes, sources, ids
  const numbering=admin ? numberingEditor(pane("Numbering"),people,index,access.numbering,adding) : null
  const personal=numbering?.other || p.fields || []
  const noteItems=personal.filter(f=>["NOTE","SNOTE"].includes(f.path)), sourceItems=personal.filter(f=>f.path==="SOUR"||f.path.startsWith("SOUR."))
  const rest=personal.filter(f=>!noteItems.includes(f) && !sourceItems.includes(f))
  if(admin) {
    const a=card(other,"Notes"), b=card(other,"Sources"), c=card(other,"Identifiers")
    notes=fields(a,noteItems,{admin,evidence:false})
    action(a,"+ Add note",()=>notes.addNote().focus(),"add")
    sources=fields(b,sourceItems,{admin,evidence:false})
    action(b,"+ Add source",()=>sources.addSource().focus(),"add")
    ids=identifierFields(c,rest,admin)
    tally("Notes & sources",noteItems.length+sourceItems.filter(f=>f.path==="SOUR").length)
  } else {
    other.append(make("p","editor-note","Notes, sources and identifiers can mention relatives you don’t have access to, so only tree owners and admins can see or change them."))
    if(rest.length) ids=identifierFields(card(other,"Other details"),rest,admin)
  }

  const footer=make("footer","editor-foot"), message=make("p")
  message.setAttribute("role","alert")
  const cancel=action(footer,"Cancel",()=>guard(close))
  const submit=make("button","primary",adding ? "Add "+relation : p.suggestible ? "Submit for review" : "Save changes")
  submit.type="submit"
  footer.prepend(message)
  footer.append(submit)
  form.append(head,nav,body,footer,places)

  function details() {
    const dead=deceased.checked
    return {name:display.value,sex:sex.value,extended:true,deceased:dead,
      birth:birth.date.read(),birthplace:birth.where.value,birth_fields:birth.extra.read(),
      death:dead ? death.date.read() : "",deathplace:dead ? death.where.value : "",death_fields:dead ? death.extra.read() : [],
      names:[...names].map(row=>row.read()).filter(n=>n.text.trim()||n.parts.length),
      events:[...own.values()].filter(row=>!row.partner?.value).map(row=>row.read()),
      fields:[...(numbering?.read()||[]),...(ids?.read()||[]),...(notes?.read()||[]),...(sources?.read()||[])]}
  }
  function relations() {
    return {links:[...links.values()],couples:[
      ...[...couples.values()].filter(row=>JSON.stringify(row.read())!==row.before).map(row=>({index:row.index,event:{...row.read(),witness_key:""}})),
      ...removed.map(index=>({index,remove:true})),
      ...[...own.values()].filter(row=>row.partner?.value).map(row=>({partner:row.partner.value,event:row.read()}))
    ]}
  }
  const original=JSON.stringify(details())
  const state=()=>{
    const {links,couples}=relations()
    return {details:JSON.stringify(details())!==original,links:links.length>0||couples.length>0}
  }
  const dirty=()=>{const now=state();return now.details||now.links}
  let busy=false
  function changed() {
    const now=dirty()
    submit.disabled=busy || (!now && !adding)
    if(!busy) {message.className="";message.textContent=now ? "Unsaved changes" : ""}
  }
  form.addEventListener("input",changed)
  form.addEventListener("change",changed)
  // Clicks can add or remove rows, but must not clear an error just shown.
  form.addEventListener("click",()=>queueMicrotask(()=>{if(message.className!=="issue") changed()}))
  function close() {
    dialog.close()
    dialog.replaceChildren()
    done?.()
  }
  function guard(next) {
    if(busy) return
    if(!dirty()) return next()
    footer.querySelector(".discard")?.remove()
    const ask=make("div","discard")
    ask.append(make("strong","","Discard your unsaved changes?"))
    action(ask,"Keep editing",()=>{ask.remove();submit.focus()}).focus()
    action(ask,"Discard",next,"danger")
    footer.append(ask)
    ask.querySelector("button").focus()
  }
  form.noValidate=true
  form.onsubmit=async e=>{
    e.preventDefault()
    if(busy || (!adding && !dirty())) return
    if(!display.value.trim()) {
      show("Basics")
      display.focus()
      message.className="issue"
      message.textContent="Enter a display name."
      return
    }
    const now=state(), changes=relations()
    const payload=adding ? {details:details(),...(family?.()||{})}
      : {...(now.details ? {details:details()} : {}),...(changes.links.length ? {links:changes.links} : {}),...(changes.couples.length ? {couples:changes.couples} : {})}
    busy=true
    submit.disabled=cancel.disabled=true
    body.inert=true
    message.className=""
    message.textContent="Saving…"
    let failure=""
    try { await save(payload) }
    catch(err) { failure=err.message }
    busy=false
    if(!form.isConnected) return
    if(!failure) return close()
    body.inert=false
    submit.disabled=cancel.disabled=false
    message.className="issue"
    message.textContent=failure
  }
  form.onkeydown=e=>{
    if((e.metaKey||e.ctrlKey) && (e.key==="s"||e.key==="Enter")) {
      e.preventDefault()
      document.activeElement?.blur()
      form.requestSubmit()
    }
  }
  dialog.oncancel=e=>{
    // Search fields cancel with Escape too; only the dialog's own event closes.
    if(e.target!==dialog) return
    e.preventDefault()
    guard(close)
  }
  dialog.replaceChildren(form)
  if(!dialog.open) dialog.showModal()

  show(target.pane||"Basics")
  if(target.newRegister) form.querySelector("[data-new-register]")?.click()
  changed()
  if(target.event) {
    const box=opened.get(target.event)
    if(box) {box.open=true;box.scrollIntoView({block:"center"});box.querySelector("input,select")?.focus()}
  } else if(target.focus==="birth") birth.date.control.focus()
  else if(target.focus==="death") {birth.box.nextElementSibling.scrollIntoView();(deceased.checked?death.date.control:deceased).focus()}
  else if(target.create==="event") startEvent()
  else if(target.create==="note") notes?.addNote().focus()
  else if(target.create==="source") sources?.addSource().focus()
  else if(target.find) findRelative(target.find)
  else if(!target.pane) display.focus()
}
