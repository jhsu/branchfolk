import {make,action,card,choice,input} from "./person-form.js"

const attr=(path,value)=>({path,value,label:path,reference:""})
const value=(fields,path)=>fields.find(f=>f.path===path)?.value||""

// Keep each GEDCOM reference together, including unrelated identifiers.
export function assignments(fields,registers) {
  const other=[], records=new Map()
  for(let i=0;i<fields.length;) {
    const f=fields[i++]
    if(f.path!=="REFN") {other.push(f);continue}
    const group=[f]
    while(fields[i]?.path.startsWith("REFN.")) group.push(fields[i++])
    const id=value(group,"REFN._BFID"), name=value(group,"REFN.TYPE")
    const matches=registers.filter(r=>id ? r.system.id===id : r.system.name===name)
    if(matches.length!==1 || records.has(matches[0].system.id)) {other.push(...group);continue}
    records.set(matches[0].system.id,group)
  }
  return {other,records}
}

export function reference(system,group,code,accepted) {
  const previous=value(group,"REFN")
  if(!code) return []
  const fields=[attr("REFN",code),attr("REFN.TYPE",system.name),attr("REFN._BFID",system.id)]
  if(accepted && previous===code) fields.push(attr("REFN._BFKEEP",accepted))
  fields.push(...group.filter(f=>f.path==="REFN._BFOLD"))
  if(previous && previous!==code) fields.push(attr("REFN._BFOLD",previous))
  return fields
}

export function indexCodes(people,registers=[]) {
  people.forEach((p,i)=>{
    const {records}=assignments(p.fields||[],registers)
    p.numbering=[]
    for(const r of registers) {
      const group=records.get(r.system.id)||[]
      const recorded=value(group,"REFN"), calculated=r.codes[i], issue=r.issues[i]
      if(!recorded && !calculated && !issue) continue
      const conflict=Boolean(recorded && calculated && recorded!==calculated && value(group,"REFN._BFKEEP")!==calculated)
      p.numbering.push({id:r.system.id,recorded,calculated,issue,conflict,name:r.system.name})
    }
  })
}

export function numberingEditor(box,people,index,registers=[],adding=false) {
  const person=adding ? {} : people[index]
  const {other,records}=assignments(person.fields||[],registers)
  const orders=card(box,"Sibling order","Leave blank to use birth dates or GEDCOM child order. Changes can affect descendants. Recorded codes stay unchanged.")
  const grid=make("div","editor-grid")
  orders.append(grid)
  const reads=[]
  for(const [key,title] of [["_BFBIRTH","Birth order"],["_BFSEX","Same-sex sibling order"]]) {
    const control=input(grid,title,value(other,key))
    control.inputMode="numeric"
    reads.push(()=>control.value.trim() ? [attr(key,control.value.trim())] : [])
  }
  if(!adding) for(const r of registers) {
    const group=records.get(r.system.id)||[], recorded=value(group,"REFN")
    const calculated=r.codes[index], issue=r.issues[index]
    if(!recorded && !calculated && !issue) continue
    const panel=card(box,r.system.name,issue || `Calculated from saved details: ${calculated}`)
    const control=input(panel,"Recorded code",recorded)
    const status=make("p","editor-note")
    panel.append(status)
    let accepted=value(group,"REFN._BFKEEP")
    const refresh=()=>{
      status.textContent=control.value && calculated && control.value!==calculated
        ? accepted===calculated && control.value===recorded ? "Recorded code kept." : "Recorded and calculated codes differ." : ""
    }
    control.oninput=refresh
    if(calculated) action(panel,recorded ? "Use calculated" : "Record calculated code",()=>{
      control.value=calculated; accepted=""; refresh()
    },"add")
    if(recorded && calculated && calculated!==recorded) action(panel,"Keep recorded",()=>{
      control.value=recorded; accepted=calculated; refresh()
    },"add")
    refresh()
    const history=group.filter(f=>f.path==="REFN._BFOLD").map(f=>f.value)
    if(history.length) panel.append(make("small","",`Previous: ${history.join(", ")}`))
    reads.push(()=>reference(r.system,group,control.value.trim(),accepted))
  }

  const definitions=other.filter(f=>f.path==="_BFNUM")
  const partners=adding ? new Set() : partnersOf(people,index)
  const options=[...partners].map(i=>[people[i].id,people[i].name])
  function configure(system,original) {
    const panel=card(box,"Founding couple","Children shared with this partner start the first generation. Descendants count all their children across marriages.")
    const name=input(panel,"Register name",system.name)
    name.maxLength=120
    const partner=choice(panel,"Partner",options,system.partner)
    const start=choice(panel,"First child generation",[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map(l=>[l,l]),system.start)
    if(!original) {name.focus();name.select()}
    let removed=false
    action(panel,original ? "Remove system" : "Cancel",()=>{
      if(original && !confirm("Remove this system? Existing references will remain as identifiers.")) return
      removed=true
      panel.remove()
    },"quiet")
    reads.push(()=>{
      if(removed) return []
      const next={...system,name:name.value.trim(),partner:partner.value,start:start.value}
      if(original && JSON.stringify(system)===JSON.stringify(next)) return [original]
      return [attr("_BFNUM",JSON.stringify(next))]
    })
  }
  for(const f of definitions) {
    const r=registers.find(r=>r.founder===index && r.system.id===safeSystem(f)?.id)
    if(r) configure(r.system,f)
    else reads.push(()=>[f])
  }
  if(!adding) {
    const section=card(box,"Numbering systems","Optional · Start a register on one founder’s profile. Spouses do not receive a code through marriage.")
    if(options.length && registers.length<16) action(section,"+ Add numbering system",()=>configure({
      id:crypto.randomUUID(),name:"Family register",partner:options[0][0],algorithm:"generation-v1",start:"A"
    }),"add").dataset.newRegister="true"
    else if(!options.length) section.append(make("small","","Link a partner or co-parent first."))
    for(const r of registers) section.append(make("p","editor-note",`${r.system.name} · Manage on ${people[r.founder].name}’s profile`))
  }
  return {other:other.filter(f=>!["_BFBIRTH","_BFSEX","_BFNUM"].includes(f.path)),read:()=>reads.flatMap(read=>read())}
}

function safeSystem(f) {
  try {return JSON.parse(f.value)} catch {return null}
}

// A deliberately narrow interchange file, not a replacement for the original archive.
export function numberingGedcom(people,families,registers) {
  const lines=["0 HEAD","1 GEDC","2 VERS 7.0","1 SCHMA"]
  for(const tag of ["_BFBIRTH","_BFSEX","_BFNUM","_BFID","_BFKEEP","_BFOLD"])
    lines.push(`2 TAG ${tag} https://branchfolk.com/gedcom/7/${tag}`)
  const ids=new Map(people.map((p,i)=>[p.id,`@I${i+1}@`]))
  const groups=new Map(), links=people.map(()=>[])
  const slots=new Map()
  for(const f of families) for(const l of f.links||[]) if(l.ordinal) slots.set(l.person,[f.id,l.ordinal])
  function family(parents) {
    const key=[...parents].sort((a,b)=>a-b).join(",")
    if(!groups.has(key)) {
      const id=`@F${groups.size+1}@`
      const ordered=[...parents].sort((a,b)=>Number(people[a].sex==="F")-Number(people[b].sex==="F"))
      const rows=[`0 ${id} FAM`]
      ordered.forEach((p,i)=>{
        rows.push(`1 ${i || (parents.length===1 && people[p].sex==="F")?"WIFE":"HUSB"} @I${p+1}@`)
        links[p].push(`1 FAMS ${id}`)
      })
      groups.set(key,{id,rows,children:[]})
    }
    return groups.get(key)
  }
  people.forEach((p,i)=>{
    if(p.parents.length>2) throw Error("Numbering export supports up to two parents per person.")
    if(p.parents.length) {
      const g=family(p.parents)
      links[i].push(`1 FAMC ${g.id}`)
      g.children.push(i)
    }
    for(const j of p.partners) if(i<j) family([i,j])
  })
  const text=(key,s)=>{if(s) lines.push(`${key} ${s.replace(/[\r\n]+/g," ").replace(/^@/,"@@")}`)}
  people.forEach((p,i)=>{
    lines.push(`0 @I${i+1}@ INDI`)
    text("1 NAME",p.name)
    text("1 SEX",p.sex)
    if(p.birth) {lines.push("1 BIRT");text("2 DATE",p.birth)}
    const {other,records}=assignments(p.fields,registers)
    for(const f of other) {
      if(f.path==="_BFNUM") {
        const d=safeSystem(f)
        if(d && ids.has(d.partner)) text("1 _BFNUM",JSON.stringify({...d,partner:ids.get(d.partner)}))
      } else if(["_BFBIRTH","_BFSEX"].includes(f.path)) text(`1 ${f.path}`,f.value)
    }
    for(const r of registers) {
      const group=records.get(r.system.id)
      if(!group) continue
      for(const f of reference(r.system,group,value(group,"REFN"),value(group,"REFN._BFKEEP")))
        text(f.path==="REFN"?"1 REFN":`2 ${f.path.slice(5)}`,f.value)
    }
    lines.push(...links[i])
  })
  for(const {rows,children} of groups.values()) {
    lines.push(...rows)
    const source=slots.get(children[0])?.[0]
    const preserve=source && children.every(i=>slots.get(i)?.[0]===source)
    const order=i=>preserve ? slots.get(i)[1] : Number(value(people[i].fields,"_BFBIRTH"))||Infinity
    let pos=1
    for(const i of children.sort((a,b)=>order(a)-order(b))) {
      if(preserve) while(pos<order(i)) {lines.push("1 CHIL @VOID@");pos++}
      lines.push(`1 CHIL @I${i+1}@`)
      pos++
    }
  }
  return [...lines,"0 TRLR",""].join("\n")
}

export function codeRows(people,register,filter,query) {
  const needle=query.trim().toLowerCase()
  const compact=s=>s.toLowerCase().replace(/[- ‑–—]/g,"")
  const key=compact(needle)
  const rows=[]
  let review=0, pending=0
  people.forEach((person,i)=>{
    const row=person.numbering?.find(c=>c.id===register)
    if(register && !row) return
    if(!register && !partnersOf(people,i).size) return
    const needs=row && (row.conflict || row.issue || !row.calculated)
    const only=row && !row.recorded && row.calculated
    if(needs) review++
    if(only) pending++
    if(filter==="review" && !needs || filter==="pending" && !only) return
    if(needle && ![person.name,person.id,...person.aliases||[]].some(s=>s.toLowerCase().includes(needle)) &&
      !(key && row && [row.recorded,row.calculated].some(s=>compact(s).startsWith(key)))) return
    const status=!row ? "" : needs ? row.conflict ? "Mismatch" : "Check details" :
      only ? "Calculated" : row.recorded===row.calculated ? "Recorded" : "Kept"
    rows.push({i,row,status,needs})
  })
  return {rows,review,pending}
}

function partnersOf(people,i) {
  const partners=new Set(people[i].partners||[])
  for(const child of people[i].children||[]) for(const p of people[child].parents) if(p!==i) partners.add(p)
  return partners
}

export function openCodes({people,registers,edit,jump,download},state={}) {
  const dialog=document.getElementById("codesDialog")
  dialog.replaceChildren()
  const register=state.creating ? null : registers.find(r=>r.system.id===state.id)||registers[0]
  const header=make("div","commandHead")
  header.append(make("strong","","Family codes"))
  if(register && registers.length<16) action(header,"+ New register",()=>openCodes(options,{creating:true}))
  if(!register && registers.length) action(header,"Back to codes",()=>openCodes(options))
  action(header,"Done",()=>dialog.close())
  const options={people,registers,edit,jump,download}
  const controls=make("div","codeControls")
  const launch=(i,creating=false)=>{
    dialog.close()
    edit(i,creating,{...state,id:register?.system.id,query:search.value,filter,start})
  }
  if(register) {
    const picker=choice(controls,"Register",registers.map(r=>[r.system.id,`${r.system.name} · ${people[r.founder].name}`]),register.system.id)
    picker.onchange=()=>openCodes(options,{id:picker.value})
    action(controls,"Edit register",()=>launch(register.founder))
  } else controls.append(make("p","","Choose a founder and their partner. Their shared children start at generation A."))
  const search=make("input")
  search.type="search"
  search.placeholder=register ? "Search by name or code" : "Find a founder by name"
  search.setAttribute("aria-label",search.placeholder)
  search.value=state.query||""
  const filters=make("div","codeFilters"), list=make("div","codeRows"), footer=make("div","codeFooter")
  let start=state.start||0, filter=state.filter||"all"
  function render() {
    const {rows,review,pending}=codeRows(people,register?.system.id,filter,search.value)
    if(start>=rows.length) start=0
    filters.replaceChildren()
    if(register) for(const [id,label] of [["all","All"],["review",`Needs review · ${review}`],["pending",`Calculated only · ${pending}`]]) {
      const button=action(filters,label,()=>{filter=id;start=0;render()})
      button.setAttribute("aria-pressed",String(filter===id))
    }
    const table=make("table"), head=table.createTHead().insertRow()
    for(const text of register ? ["Person","Recorded","Calculated","Status",""] : ["Founder","Partner",""]) head.append(make("th","",text))
    const body=table.createTBody()
    for(const {i,row,status,needs} of rows.slice(start,start+40)) {
      const tr=body.insertRow()
      action(tr.insertCell(),people[i].name,()=>{dialog.close();jump(i)},"codePerson")
      if(row) {
        for(const code of [row.recorded,row.calculated]) tr.insertCell().append(make("code","",code||"—"))
        const cell=tr.insertCell()
        cell.textContent=status
        if(needs) cell.className="codeWarning"
        if(row.issue) cell.title=row.issue
      } else tr.insertCell().textContent=[...partnersOf(people,i)].map(j=>people[j].name).join(", ")
      action(tr.insertCell(),row ? "Edit" : "Start",()=>launch(i,!row)).setAttribute("aria-label",`${row?"Edit codes for":"Start register with"} ${people[i].name}`)
    }
    list.replaceChildren(rows.length ? table : make("p","",register ? "No people match this filter." : "No matching founders. Link a partner or co-parent first."))
    list.scrollTop=0
    footer.replaceChildren()
    action(footer,"Export numbering GEDCOM",download)
    footer.append(make("span","",rows.length ? `${start+1}–${Math.min(start+40,rows.length)} of ${rows.length}` : "0 people"))
    if(start) action(footer,"Previous",()=>{start-=40;render()})
    if(start+40<rows.length) action(footer,"Next",()=>{start+=40;render()})
  }
  search.oninput=()=>{start=0;render()}
  dialog.append(header,controls,search,filters,list,footer)
  render()
  if(!dialog.open) dialog.showModal()
  search.focus()
}
