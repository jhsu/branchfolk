import {calendarDate,gedcomDate} from "./dates.js"
export const events={
  "BIRT": "Born",
  "DEAT": "Died",
  "MARR": "Married",
  "DIV": "Divorced",
  "ENGA": "Engaged",
  "ADOP": "Adopted",
  "GRAD": "Graduated",
  "IMMI": "Immigrated",
  "NATU": "Naturalized",
  "EVEN": "Event",
  "FACT": "Fact",
  "TITL": "Title",
  "OCCU": "Occupation",
  "EDUC": "Education",
  "RESI": "Residence",
  "RELI": "Religion",
  "NATI": "Nationality",
  "CENS": "Census",
  "EMIG": "Emigrated",
  "RETI": "Retired",
  "BURI": "Buried",
  "CREM": "Cremated",
  "BAPM": "Baptized",
  "CHR": "Christened",
  "CHRA": "Adult christening",
  "CONF": "Confirmation",
  "BARM": "Bar mitzvah",
  "BASM": "Bat mitzvah",
  "BLES": "Blessing",
  "FCOM": "First communion",
  "ORDN": "Ordained",
  "WILL": "Will",
  "PROB": "Probate",
  "PROP": "Property",
  "DSCR": "Physical description",
  "MARL": "Marriage license",
  "MARC": "Marriage contract",
  "MARB": "Marriage banns",
  "MARS": "Marriage settlement",
  "DIVF": "Divorce filed",
  "ANUL": "Annulment",
  "NCHI": "Recorded children",
  "NMR": "Recorded marriages",
  "CAST": "Caste",
  "IDNO": "Identification number"
}
const labels={
  "GIVN": "Given names",
  "SURN": "Surname",
  "NICK": "Nickname",
  "NPFX": "Prefix",
  "NSFX": "Suffix",
  "SPFX": "Surname prefix",
  "TYPE": "Type",
  "TYPE.PHRASE": "Description",
  "TRAN": "Translation",
  "TRAN.LANG": "Language",
  "CAUS": "Cause",
  "AGE": "Age",
  "HUSB.AGE": "Husband’s age",
  "WIFE.AGE": "Wife’s age",
  "AGNC": "Agency",
  "RELI": "Religion",
  "DATE.TIME": "Time",
  "DATE.PHRASE": "Recorded date",
  "PLAC.FORM": "Place hierarchy",
  "PLAC.MAP.LATI": "Latitude",
  "PLAC.MAP.LONG": "Longitude",
  "PLAC.TRAN": "Place translation",
  "PLAC.TRAN.LANG": "Place language",
  "ADDR": "Address",
  "ADDR.ADR1": "Street",
  "ADDR.ADR2": "Address line 2",
  "ADDR.ADR3": "Address line 3",
  "ADDR.CITY": "City",
  "ADDR.STAE": "State / province",
  "ADDR.POST": "Postal code",
  "ADDR.CTRY": "Country",
  "NOTE": "Note",
  "SNOTE": "Shared note",
  "PLAC.NOTE": "Place note",
  "SOUR": "Source",
  "SOUR.PAGE": "Page",
  "SOUR.QUAY": "Evidence quality",
  "SOUR.DATA.TEXT": "Transcript",
  "SOUR.DATA.DATE": "Record date",
  "SOUR.NOTE": "Citation note",
  "FAMC.ADOP": "Adopting parent",
  "UID": "Unique identifier",
  "EXID": "External identifier",
  "_BFBIRTH": "Birth order",
  "_BFSEX": "Same-sex sibling order",
  "REFN": "Reference",
  "EXID.TYPE": "Identifier type",
  "REFN.TYPE": "Reference type",
  "CHAN.DATE": "Last changed",
  "CREA.DATE": "Created"
}

// Reusable controls for GEDCOM records. Attributes are ordered and repeatable:
// two pages, nicknames or translations must not collapse into a single key.
const nameParts=["TYPE","NPFX","GIVN","NICK","SPFX","SURN","NSFX","TRAN","TRAN.LANG","TYPE.PHRASE"]
const place=["PLAC.FORM","PLAC.TRAN","PLAC.TRAN.LANG","PLAC.MAP.LATI","PLAC.MAP.LONG","ADDR","ADDR.ADR1","ADDR.ADR2","ADDR.ADR3","ADDR.CITY","ADDR.STAE","ADDR.POST","ADDR.CTRY","PLAC.NOTE"]
const eventParts=["TYPE","TYPE.PHRASE","CAUS","AGE","AGNC","RELI","DATE.TIME","DATE.PHRASE","HUSB.AGE","WIFE.AGE",...place]
const identifiers=["UID","EXID","EXID.TYPE","REFN","REFN.TYPE","CREA.DATE","CHAN.DATE"]
const isPrivate=key=>/^_BF|NOTE|^SOUR|^EXID|^REFN|^UID$/.test(key)
const multiline=key=>/NOTE|^SOUR.DATA.TEXT$|^ADDR$/.test(key)
const isNote=key=>key==="NOTE" || key==="SNOTE"
const isSource=key=>key==="SOUR" || key.startsWith("SOUR.")
const enums={
  "SOUR.QUAY":[["","Not rated"],["3","Direct evidence"],["2","Secondary evidence"],["1","Questionable"],["0","Unreliable"]]
}
const nameTypes=[["","Not specified"],["BIRTH","Birth name"],["MAIDEN","Maiden name"],["MARRIED","Married name"],["AKA","Also known as"],["IMMIGRANT","Immigrant name"],["PROFESSIONAL","Professional name"],["OTHER","Other"]]
export const coupleEvents=["ENGA","MARB","MARC","MARL","MARS","MARR","DIVF","DIV","ANUL"]
const groups=[
  ["Family",["MARR","ENGA","DIV","ANUL","ADOP"]],
  ["Life",["RESI","OCCU","EDUC","GRAD","RETI","IMMI","EMIG","NATU","BURI","CREM"]],
  ["Faith",["BAPM","CHR","CHRA","CONF","FCOM","BARM","BASM","BLES","ORDN","RELI"]],
  ["Facts",["NATI","TITL","DSCR","CAST","IDNO","PROP","NCHI","NMR"]],
  ["Records",["CENS","WILL","PROB","MARL","MARC","MARB","MARS","DIVF"]],
  ["Custom",["EVEN","FACT"]]
]
export const shared=e=>Boolean(e.linked || e.partners?.length)
export const make=(tag,className="",text="")=>{
  const node=document.createElement(tag)
  if(className) node.className=className
  if(text) node.textContent=text
  return node
}
export function action(parent,text,run,className="") {
  const button=make("button",className,text)
  button.type="button"
  button.onclick=run
  parent.append(button)
  return button
}
export function card(parent,title,note="") {
  const box=make("section","editor-card")
  if(title) box.append(make("h3","",title))
  if(note) box.append(make("p","editor-note",note))
  parent.append(box)
  return box
}
export function choice(parent,title,items,value="") {
  const label=make("label","",title), control=make("select")
  for(const [key,text] of items) control.append(new Option(text,key))
  // Keep imported values outside the standard list.
  if(value && !items.some(([key])=>key===value)) control.append(new Option(value,value))
  control.value=value
  label.append(control)
  parent.append(label)
  return control
}
export function input(parent,title,value="",area=false) {
  const label=make("label","",title), control=make(area?"textarea":"input")
  if(area) control.rows=3
  control.value=value
  label.append(control)
  parent.append(label)
  return control
}
export function dateInput(parent,title,value="") {
  const field=make("div","date-field"), hint=make("small","date-hint")
  parent.append(field)
  const control=input(field,title,value)
  control.placeholder="14 Apr 1988, about 1900…"
  const picker=make("input","calendar")
  picker.type="date"
  picker.max="9999-12-31"
  picker.setAttribute("aria-label","Choose "+title.toLowerCase())
  if(picker.type==="date") {
    field.append(picker)
    if(picker.showPicker) {
      picker.tabIndex=-1
      picker.classList.add("anchored")
      const button=action(field,"",()=>{
        try { picker.showPicker() }
        catch {
          button.remove()
          picker.classList.remove("anchored")
          picker.tabIndex=0
          picker.focus()
        }
      },"calendar-button")
      button.innerHTML='<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 15h2m4 0h2"/></svg>'
      button.title="Choose "+title.toLowerCase()+" from calendar"
      button.setAttribute("aria-label",button.title)
    }
    const sync=()=>{picker.value=calendarDate(control.value)}
    sync()
    control.oninput=sync
    picker.onchange=()=>{
      control.value=gedcomDate(picker.value).value
      hint.textContent=""
    }
  }
  field.append(hint)
  control.onchange=()=>{
    const date=gedcomDate(control.value)
    control.value=date.value
    hint.textContent=date.known ? "" : "Saved exactly as typed. Try 14 Apr 1988, about 1900 or 1900–1910 so it sorts on the timeline."
  }
  // Enter submits before a change event, so read the converted value.
  return {control,read:()=>control.value===value ? value : gedcomDate(control.value).value}
}
export function placeInput(parent,title,value="") {
  const control=input(parent,title,value)
  control.placeholder="City, region, country"
  control.setAttribute("list","known-places")
  return control
}

// Details, notes and citations of one record. Sources keep their page,
// transcript and quality together, in the order GEDCOM expects.
export function fields(parent,original,{keys=[],admin,defaults=[],evidence=true,label="+ Add detail"}) {
  const known=original||[]
  const grid=make("div","editor-grid"), notes=make("div"), sources=make("div")
  const reads=new Map(), noteReads=new Map(), sourceReads=new Map()
  parent.append(grid,notes,sources)
  const finish=(item,value)=>({...item,label:labels[item.path]||item.label,value,reference:value===item.value ? item.reference||"" : ""})
  function detailInput(parent,title,item) {
    if(item.path.endsWith(".DATE")) return dateInput(parent,title,item.value)
    const control=enums[item.path] ? choice(parent,title,enums[item.path],item.value) : input(parent,title,item.value,multiline(item.path))
    return {control,read:()=>control.value}
  }
  function add(item) {
    const row=make("div","attribute-row")
    const title=labels[item.path]||item.label
    const {control,read:readValue}=detailInput(row,title,item)
    if(item.path==="PLAC.MAP.LATI") control.placeholder="N51.8985"
    if(item.path==="PLAC.MAP.LONG") control.placeholder="W8.4756"
    if(!defaults.includes(item.path)) action(row,"×",()=>{reads.delete(row);row.remove()}).setAttribute("aria-label","Remove "+title)
    grid.append(row)
    reads.set(row,()=>finish(item,readValue()))
    return control
  }
  function addNote(item={path:"NOTE",value:""}) {
    const box=make("div","evidence")
    const control=input(box,labels[item.path],item.value,true)
    control.rows=4
    action(box,"Remove note",()=>{noteReads.delete(box);box.remove()},"quiet")
    notes.append(box)
    noteReads.set(box,()=>[finish(item,control.value)])
    return control
  }
  const citation=["SOUR","SOUR.PAGE","SOUR.QUAY","SOUR.DATA.DATE","SOUR.DATA.TEXT","SOUR.NOTE"]
  function addSource(items=[]) {
    const box=make("div","evidence"), rows=make("div","editor-grid"), read=[]
    box.append(make("strong","","Source"),rows)
    let first
    const values=[...items]
    for(const path of citation) if(!values.some(f=>f.path===path)) values.push({path,value:""})
    for(const item of values) {
      const title=({SOUR:"Title","SOUR.PAGE":"Page or location"})[item.path]||labels[item.path]||item.label
      const {control,read:readValue}=detailInput(rows,title,item)
      if(item.path==="SOUR") control.placeholder="1901 Census, parish register, interview…"
      first??=control
      read.push(()=>finish(item,readValue()))
    }
    action(box,"Remove source",()=>{sourceReads.delete(box);box.remove()},"quiet")
    sources.append(box)
    sourceReads.set(box,()=>{
      const result=read.map(value=>value()).filter(f=>f.value.trim())
      // Later parts attach to the title above them; never to another source.
      if(result.length && result[0].path!=="SOUR") result.unshift({path:"SOUR",label:"Source",value:"Untitled source",reference:""})
      return result
    })
    return first
  }
  const cited=[]
  for(const item of known) {
    if(isNote(item.path)) addNote(item)
    else if(isSource(item.path)) {
      if(item.path==="SOUR" || !cited.length) cited.push([])
      cited.at(-1).push(item)
    } else add(item)
  }
  for(const items of cited) addSource(items)
  for(const path of defaults) if(!known.some(f=>f.path===path)) add({path,value:""})
  const allowed=keys.filter(key=>(admin||!isPrivate(key)) && !defaults.includes(key))
  const tools=make("div","editor-tools")
  if(allowed.length) {
    const select=choice(tools,"",[["",label],...allowed.map(key=>[key,labels[key]])])
    select.setAttribute("aria-label",label.replace("+ ",""))
    select.onchange=()=>{
      const control=select.value && add({path:select.value,value:""})
      select.value=""
      control?.focus()
    }
  }
  if(admin && evidence) {
    action(tools,"+ Note",()=>addNote().focus())
    action(tools,"+ Source",()=>addSource().focus())
  }
  if(tools.childElementCount) parent.append(tools)
  return {addNote,addSource,
    read:()=>[...[...reads.values()].map(read=>read()),...[...noteReads.values(),...sourceReads.values()].flatMap(read=>read())].filter(f=>f.value.trim())}
}
export const eventFields=(parent,e,admin,defaults=[])=>fields(parent,e,{keys:eventParts,admin,defaults})
export const identifierFields=(parent,items,admin)=>fields(parent,items,{keys:identifiers,admin,evidence:false,label:"+ Add identifier"})

export function nameCard(parent,name,admin,remove) {
  const box=card(parent)
  const head=make("div","editor-grid")
  box.append(head)
  const type=name.parts?.find(f=>f.path==="TYPE")
  const kind=choice(head,"Type of name",nameTypes,type?.value)
  const text=input(head,"Full name",name.text)
  text.placeholder="Leave blank to build from the parts"
  const parts=fields(box,name.parts?.filter(f=>f!==type),{keys:nameParts.filter(key=>key!=="TYPE"),admin,defaults:["GIVN","SURN","NICK"],label:"+ Add name part"})
  action(box,"Remove name",()=>{box.remove();remove()},"quiet")
  return {focus:()=>text.focus(),read:()=>{
    const rest=parts.read()
    return {text:text.value,parts:kind.value ? [{...type,path:"TYPE",label:"Type",value:kind.value},...rest] : rest}
  }}
}

// Search and browse every supported event instead of one long menu.
export function eventPicker(parent,choose) {
  const box=make("div","event-picker")
  const search=input(box,"What would you like to add?")
  search.placeholder="Search: marriage, school, census…"
  search.type="search"
  const list=make("div","event-types")
  box.append(list)
  parent.append(box)
  function draw() {
    const query=search.value.trim().toLowerCase()
    list.replaceChildren()
    for(const [title,tags] of groups) {
      const found=tags.filter(tag=>(events[tag]+" "+title+" "+(aliases[tag]||"")).toLowerCase().includes(query))
      if(!found.length) continue
      const row=make("div","event-group")
      row.append(make("span","",title))
      for(const tag of found) action(row,typeNames[tag]||events[tag],()=>choose(tag))
      list.append(row)
    }
    if(!list.childElementCount) action(list,`Add “${search.value.trim()}” as a custom event`,()=>choose("EVEN",search.value.trim()))
  }
  search.oninput=draw
  search.onkeydown=e=>{
    if(e.key!=="Enter") return
    e.preventDefault()
    list.querySelector("button")?.click()
  }
  draw()
  return {box,open(){box.hidden=false;search.value="";draw();search.focus()}}
}
const typeNames={MARR:"Marriage",DIV:"Divorce",ENGA:"Engagement",ADOP:"Adoption",GRAD:"Graduation",IMMI:"Immigration",EMIG:"Emigration",NATU:"Naturalization",
  RETI:"Retirement",BURI:"Burial",CREM:"Cremation",BAPM:"Baptism",CHR:"Christening",ORDN:"Ordination",EVEN:"Custom event",FACT:"Custom fact"}
const aliases={MARR:"wedding married",EDUC:"school",GRAD:"school college degree",OCCU:"job work career",RESI:"lived home address moved",IMMI:"arrived ship",BURI:"funeral grave cemetery",EVEN:"military award story other",FACT:"other"}
