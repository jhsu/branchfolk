import {shared} from "./person-form.js"
const $ = id => document.getElementById(id)
const dialog = $("accountDialog")
let account, tree, people, families, ready
const tabs = new BroadcastChannel("family-account")
tabs.onmessage = () => location.reload()

function el(tag, text="", cls="") {
  const node = document.createElement(tag)
  node.className = cls
  node.textContent = text
  return node
}
function button(label, action, cls="") {
  const b = el("button", label, cls)
  b.type = "button"
  b.onclick = () => run(b,action)
  return b
}
function row(...items) {
  const group = el("div","","row")
  group.append(...items)
  return group
}
function field(form,label,type="text",value="") {
  const wrap = el("label",label)
  const input = el("input")
  input.type = type
  if (type === "checkbox") {
    wrap.className = "check"
    input.checked = Boolean(value)
    wrap.prepend(input)
  } else {
    input.value = value
    input.required = true
    wrap.append(input)
  }
  form.append(wrap)
  return input
}
function page(title,wide=false) {
  dialog.classList.toggle("sharing",wide)
  const content = el("section")
  const heading = el("h2",title)
  heading.id = "accountTitle"
  const bar = row(heading)
  if (account) bar.append(button("Close",()=>dialog.close()))
  const error = el("p","","issue")
  error.setAttribute("role","alert")
  content.append(el("div",account ? account.username : "BRANCHFOLK","identity"),bar)
  dialog.replaceChildren(content,error)
  if (!dialog.open) dialog.showModal()
  return content
}
async function run(control,action) {
  const error = dialog.querySelector(".issue")
  error.textContent = ""
  control.disabled = true
  try { await action() }
  catch (e) { error.textContent = e.message; error.scrollIntoView({block:"nearest"}) }
  finally { control.disabled = false }
}
function submit(form,label,action) {
  const b = el("button",label,"primary")
  form.append(b)
  form.onsubmit = e => { e.preventDefault(); run(b,action) }
}
export async function request(url,opts) {
  const res = await fetch(url,opts)
  if (res.status === 401 && account) location.reload()
  return res
}
async function api(path,data) {
  const res = await request("/api/"+path, data === undefined ? {} : {
    method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)
  })
  if (!res.ok) throw Error(await res.text() || "Request failed.")
  return res.status === 204 ? null : res.json()
}
function showLink(linked) {
  $("linked").toggleAttribute("hidden",!linked)
  $("account").title=linked ? "Account settings · Desktop linked" : "Account settings"
}
async function refreshLink(retries=0) {
  if (!account) return
  try {
    const res=await request("/api/me")
    if (!res.ok) return
    const user=await res.json()
    if (user.id!==account.id) return
    showLink(user.linked)
    if (retries && !user.linked) setTimeout(()=>refreshLink(retries-1),1000)
  } catch { /* Keep the last known status while the server is unreachable. */ }
}
window.addEventListener("focus",()=>refreshLink())

function enter(user,setup=false) {
  account = user
  document.body.classList.remove("signed-out")
  dialog.close()
  dialog.replaceChildren()
  $("accountName").textContent = user.display
  showLink(user.linked)
  $("account").onclick = settings
  $("admin").hidden=!user.admin
  $("admin").onclick=openAdmin
  if(user.admin && location.hash==="#admin-trees") openAdmin()
  const challenge = /^#link=([a-f0-9]{64})$/.exec(location.hash)?.[1]
  if (challenge) {
    history.replaceState(null,"","/")
    const content=page("Connect desktop?")
    content.append(el("p","Approve within three minutes, only if your desktop shows this same code. For 30 days, this device can download eligible trees, sync permitted profile edits and publish trees. Choose what to sync on desktop."),el("h3",challenge.slice(0,12)),button("Approve device",async()=>{
      await api("approve",{challenge,sync:true})
      refreshLink(10)
      page("Approved").append(el("p","Return to Branchfolk on your desktop. Choose trees to sync or skip for now. Local trees stay private until you choose to link or publish them."))
    },"primary"))
  }
  ready(setup).catch(e=>{ $("status").textContent=e.message; $("status").hidden=false })
}
let googleEnabled=false
async function googleStart(mode,fields={}) {
  const result=await api("google/start",{mode,...fields})
  if(mode==="unlink") {
    tabs.postMessage("changed")
    location.reload()
    return
  }
  sessionStorage.setItem("google-return",JSON.stringify({state:result.state,hash:location.hash,mode}))
  const url=new URL("https://accounts.google.com/o/oauth2/v2/auth")
  url.search=new URLSearchParams({
    client_id:result.client,redirect_uri:result.redirect,response_type:"code",
    scope:"openid email",prompt:"select_account",state:result.state,
    code_challenge:result.challenge,code_challenge_method:"S256"
  })
  location.assign(url)
}

async function googleFinish() {
  const params=new URLSearchParams(location.search)
  history.replaceState(null,"","/")
  const saved=JSON.parse(sessionStorage.getItem("google-return")||"null")
  if(!saved || saved.state!==params.get("state")) throw Error("Google sign-in expired. Try again.")
  sessionStorage.removeItem("google-return")
  if(saved.hash?.startsWith("#")) history.replaceState(null,"","/"+saved.hash)
  if(!params.get("code")) throw Error("Google sign-in was cancelled.")
  const user=await api("google/finish",{state:saved.state,code:params.get("code")})
  tabs.postMessage("changed")
  enter(user)
  if(saved.mode==="link") settings()
}

function googleSettings(content) {
  content.append(el("h3","Google sign-in"))
  if(!account.local) {
    content.append(el("p","You sign in with Google."))
    return
  }
  const action=account.google?"Disconnect Google":"Link Google account"
  const manage=el("form")
  const confirm=field(manage,"Confirm current password","password")
  confirm.autocomplete="current-password"
  if(account.google) manage.append(el("p","Disconnecting signs out other sessions, including desktop devices."))
  submit(manage,action,()=>googleStart(account.google?"unlink":"link",{password:confirm.value}))
  manage.hidden=true
  content.append(row(el("p",account.google?"Google account linked":"Use Google to sign in next time."),button(action,()=>{
    manage.hidden=!manage.hidden
    if(!manage.hidden) confirm.focus()
    else confirm.value=""
  })),manage)
}

function login(mode) {
  const setup = mode === "setup"
  const create = mode !== "login"
  const content = page(setup ? "Create your administrator" : create ? "Join a family tree" : "Sign in")
  if (setup) content.append(el("p","Enter the one-time code from setup-code in the server’s data folder, or the configured setup code."))
  if (mode === "join") content.append(el("p","Use the username and code from your invitation. Already have an account? Sign in and accept the code in Account settings."))
  const form = el("form")
  content.append(form)
  const user = field(form,"Username")
  user.autocomplete = "username"
  const password = field(form,create ? "Password · at least 12 characters" : "Password","password")
  password.autocomplete = create ? "new-password" : "current-password"
  const code = create ? field(form,setup ? "Setup code" : "Invitation code","password") : null
  if (code) code.autocomplete = "off"
  submit(form,create ? "Create account" : "Sign in",async()=>{
    const userInfo = await api(create?"register":"login",{username:user.value,password:password.value,code:code?.value || ""})
    tabs.postMessage("changed")
    enter(userInfo,setup)
  })
  if (googleEnabled && !setup) {
    const google=button(create?"Join with Google":"Sign in with Google",()=>{
      if(!create) return googleStart("login")
      if(!user.reportValidity() || !code.reportValidity()) return
      return googleStart("join",{username:user.value,code:code.value})
    },"google-login")
    const separator=el("div","or","login-separator")
    if(create) content.append(separator,google,el("p","Joining with Google only requires your invited username and invitation code."))
    else form.before(google,separator)
  }
  if (!setup) content.append(button(create?"Back to sign in":"Use invitation",()=>login(create?"login":"join")))
  user.focus()
}
export async function signIn(start) {
  ready = start
  dialog.oncancel = e => {if (!account) e.preventDefault()}
  try {
    googleEnabled=await api("google").catch(()=>false)
    let error=""
    if(location.pathname==="/oauth/google/callback") {
      try { await googleFinish(); return }
      catch(e) { error=e.message }
    }
    const res = await fetch("/api/me")
    if (res.ok) enter(await res.json())
    else if (res.status === 401) login(await res.text() === "setup" ? "setup" : "login")
    else throw Error("Server unavailable")
    if(error) {
      if(account) settings()
      dialog.querySelector(".issue").textContent=error
    }
  } catch (e) { page("Cannot connect").append(el("p",e.message),button("Retry",()=>location.reload())) }
}
// Fetch on open so a tree just created by another device is immediately visible.
export function chooseTree(current,load) {
  const pane=page("Switch trees",true)
  const search=el("input")
  search.type="search"
  search.placeholder="Search by tree name or ID"
  search.setAttribute("aria-label","Search saved trees")
  const list=el("div","","tree-picker")
  const label=el("div","Loading saved trees…","identity")
  label.setAttribute("role","status")
  pane.append(search,label,list)
  search.focus()
  function open(id) {
    if($("profile").querySelector("form") && !confirm("Discard unsaved profile changes and switch trees?")) return
    dialog.close()
    load(null,id)
  }
  run($("saved"),async()=>{
    const items=await api("trees")
    if(!pane.isConnected || !dialog.open) return
    items.sort((a,b)=>Number(b.id===current?.id)-Number(a.id===current?.id) ||
      a.title.localeCompare(b.title,undefined,{numeric:true}))
    const titles=new Set(), duplicates=new Set()
    for(const item of items) {
      if(titles.has(item.title)) duplicates.add(item.title)
      titles.add(item.title)
    }
    function render() {
      list.replaceChildren()
      const term=search.value.trim().toLowerCase()
      for(const item of items) {
        const example=item.bundled_example?"Bennett–Lin example":""
        if(![item.title,item.id,example].some(s=>s.toLowerCase().includes(term))) continue
        const active=item.id===current?.id
        const stale=active && (item.revision!==current.revision || item.title!==current.title)
        const entry=button("",()=>active && !stale ? dialog.close() : open(item.id))
        entry.title=item.id
        if(active) entry.setAttribute("aria-current","true")
        const info=el("span")
        const details=[item.role==="owner"?"Owner":`Shared · ${item.role}`]
        if(item.people!=null) details.push(`${item.people} ${item.people===1?"person":"people"}`)
        if(example) details.push(example)
        if(duplicates.has(item.title)) details.push(item.id.slice(-8))
        info.append(el("strong",item.title),el("small",details.join(" · ")))
        entry.append(info,el("span",stale?"Reload":active?"✓ Current":"Open →","switch-action"))
        list.append(entry)
      }
      const count=list.childElementCount
      label.textContent=term?`${count} matching ${count===1?"tree":"trees"}`:`Saved trees (${count})`
      if(!count) list.append(el("p",term?"No matching trees.":"No saved trees yet."))
    }
    render()
    search.oninput=render
    search.onkeydown=e=>{
      if(e.isComposing) return
      if(e.key==="ArrowDown") { e.preventDefault(); list.querySelector("button")?.focus() }
      if(e.key==="Enter" && list.childElementCount===1) list.querySelector("button")?.click()
    }
    list.onkeydown=e=>{
      if(!["ArrowDown","ArrowUp"].includes(e.key)) return
      e.preventDefault()
      if(e.key==="ArrowDown") e.target.nextElementSibling?.focus()
      else (e.target.previousElementSibling || search).focus()
    }
    const actions=el("div","","tree-picker-actions")
    actions.append(button("Import a file",()=>{ dialog.close(); $("open").click() }))
    if(!items.some(item=>item.bundled_example)) actions.append(button("Add Bennett–Lin example",()=>open(null)))
    pane.append(actions)
  })
}

function openAdmin() {
  page("Server trees",true)
  run($("admin"),()=>serverTrees())
}

async function serverTrees(query="",filter="all",message="") {
  const items=await api("admin/trees")
  if(!dialog.open) return
  const content=page("Server trees",true)
  const tools=row(el("p","Manage trees across all accounts. Opening a tree requires membership."),
    button("Manage accounts",accounts))
  const search=el("input")
  search.type="search"
  search.placeholder="Search by title, owner or tree ID"
  search.setAttribute("aria-label","Search server trees")
  search.value=query
  const status=el("select")
  status.setAttribute("aria-label","Tree status")
  const archived=items.filter(t=>t.archived).length
  status.add(new Option(`All trees (${items.length})`,"all"))
  status.add(new Option(`Active (${items.length-archived})`,"active"))
  status.add(new Option(`Archived (${archived})`,"archived"))
  status.value=filter
  const list=el("div","","tree-list")
  const feedback=el("p",message,"admin-feedback")
  feedback.setAttribute("role","status")
  content.append(tools,row(search,status),feedback,list)
  const refresh=msg=>serverTrees(search.value,status.value,msg)
  function confirmDelete(item) {
    const pane=page("Permanently delete this tree?",true)
    const cancel=button("Cancel",()=>refresh(""))
    const remove=button("Permanently delete",async()=>{
      cancel.disabled=true
      try {
        await api("admin/trees/"+item.id,{version:item.version,action:"delete",confirmed:true})
      } finally { cancel.disabled=false }
      if(tree?.id===item.id) {
        history.replaceState(null,"","/#admin-trees")
        location.reload()
        return
      }
      window.dispatchEvent(new Event("tree-catalog-changed"))
      await refresh(`Deleted “${item.title}” from the server.`)
    },"delete-confirm")
    const actions=el("div","","tree-actions")
    actions.append(cancel,remove)
    pane.append(el("h3",item.title),el("p",`Owner: ${item.owner} · ${item.id}`),
      el("p",`This permanently removes ${item.people} ${item.people===1?"person":"people"}, the original import, media, edit history, suggestions, invitations and memberships from the server. This cannot be undone.`,"delete-warning"),
      el("p","Offline copies and backups will remain. The server keeps an audit entry."),actions)
    dialog.scrollTop=0
    cancel.focus()
  }
  function edit(item,action) {
    const rename=action==="rename", archive=action==="archive"
    const pane=page(rename?"Rename tree":archive?"Archive tree?":"Restore tree?",true)
    pane.append(el("h3",item.title),el("p",`Owner: ${item.owner} · ${item.id}`))
    const form=el("form")
    const title=rename?field(form,"Tree title","text",item.title):null
    if(!rename) form.append(el("p",archive
      ?"Members will lose server access and sync until you restore this tree. Records and memberships are preserved. Existing offline copies remain on devices."
      :"Members will regain their previous access and eligible devices can sync again."))
    submit(form,rename?"Save title":archive?"Archive tree":"Restore tree",async()=>{
      await api("admin/trees/"+item.id,{version:item.version,action,title:title?.value.trim()})
      const active=tree?.id===item.id
      if(archive && active) {
        history.replaceState(null,"","/#admin-trees")
        location.reload()
        return
      }
      if(active && rename) tree.title=title.value.trim()
      window.dispatchEvent(new Event("tree-catalog-changed"))
      await refresh(rename?"Tree renamed.":archive?"Tree archived.":"Tree restored.")
    })
    form.append(button("Cancel",()=>refresh("")))
    pane.append(form)
    title?.select()
  }
  function render() {
    list.replaceChildren()
    const term=search.value.trim().toLowerCase()
    for(const item of items) {
      if(status.value!=="all" && Boolean(item.archived)!==(status.value==="archived")) continue
      if(![item.title,item.owner,item.id].some(v=>v.toLowerCase().includes(term))) continue
      const info=el("div")
      const state=el("span",item.archived?"Archived":"Active",item.archived?"archived":"active")
      const title=el("strong",item.title)
      title.title=item.id
      info.append(title,state,el("p",`${item.owner} · ${item.people} ${item.people===1?"person":"people"} · ${item.members} ${item.members===1?"member":"members"} · v${item.revision}`))
      const actions=el("div","","tree-actions")
      if(item.access && !item.archived) actions.append(button("Open",()=>{
        dialog.close()
        window.dispatchEvent(new CustomEvent("open-server-tree",{detail:item.id}))
      }))
      actions.append(button("Rename",()=>edit(item,"rename")),
        button(item.archived?"Restore":"Archive",()=>edit(item,item.archived?"restore":"archive")))
      if(item.archived) actions.append(button("Delete",()=>confirmDelete(item),"delete-tree"))
      list.append(row(info,actions))
    }
    if(!list.children.length) list.append(el("p",items.length?"No matching trees.":"No trees on this server."))
  }
  search.oninput=status.onchange=render
  render()
  dialog.scrollTop=0
}

async function accounts() {
  const list=await api("accounts")
  const content=page("Server accounts")
  content.append(el("p","Disabling an account revokes its sessions and pending invitations. Tree access stays separate."))
  for (const m of list) {
    const label=el("strong",m.username)
    const r=row(label)
    if (m.admin) r.append(el("span","Administrator"))
    else r.append(button(m.disabled?"Enable":"Disable",async()=>{
      await api("accounts",{username:m.username,disabled:!m.disabled})
      await accounts()
    }))
    content.append(r)
  }
  content.append(row(button("Manage trees",openAdmin),button("Account settings",settings)))
}
function mcpSettings() {
  const content=page("MCP access")
  content.append(el("p","Connect a trusted AI client to the trees and people you can see. Data returned to the client may be sent to its AI provider. Your sharing permissions still apply."),
    el("p","A token lasts 30 days. Creating a token replaces your previous MCP token. Edit access allows changes to display names, birth and death details, and deceased status. Contributor changes go to review."))
  const result=el("div")
  async function change(mode) {
    if(!confirm(mode==="revoke" ? "Disconnect all MCP clients?" : "Replace any existing MCP token and grant "+(mode==="edit"?"read and edit":"read-only")+" access?")) return
    const response=await api("mcp/access",{mode})
    result.replaceChildren()
    if(!response) {result.append(el("p","MCP access revoked."));return}
    const token=field(result,"Copy this token now. It will only be shown once.","text",response.token)
    token.readOnly=true
    token.autocomplete="off"
    token.select()
    dialog.addEventListener("close",()=>result.replaceChildren(),{once:true})
  }
  content.append(button("Create read-only token",()=>change("read")),button("Create edit token",()=>change("edit")),
    result,row(button("Revoke MCP access",()=>change("revoke")),button("Back",settings)))
}
function settings() {
  const content = page("Account settings")
  if (account.admin) content.append(el("h3","Server administration"),row(button("Manage trees",openAdmin),button("Manage accounts",accounts)))
  const form = el("form")
  content.append(form)
  const display = field(form,"Display name","text",account.display)
  const current = field(form,"Current password · for password changes","password")
  const password = field(form,"New password · optional","password")
  current.required = password.required = false
  if(!account.local) { current.parentElement.remove(); password.parentElement.remove() }
  password.autocomplete = "new-password"
  submit(form,"Save and sign out other sessions",async()=>{
    await api("settings",{display:display.value,current_password:current.value,new_password:password.value})
    tabs.postMessage("changed")
    location.reload()
  })
  if(googleEnabled) googleSettings(content)
  const join = el("form")
  const code = field(join,"Invitation code")
  submit(join,"Accept invitation",async()=>{
    await api("accept",{code:code.value.trim()})
    location.replace("/")
    location.reload()
  })
  content.append(join,button("MCP access",mcpSettings),button("Sign out",async()=>{await api("logout",{}); tabs.postMessage("changed"); location.replace("/"); location.reload()}))
}
export function configureAccount(snapshot,records,units) {
  families = units
  tree = snapshot
  people = records
  $("members").hidden = !["owner","admin"].includes(tree.role)
  $("members").onclick = () => { page("Sharing",true); run($("members"),members) }
}
function endpoint(path) { return "trees/"+tree.id+"/"+path }
async function members() {
  const list = await api(endpoint("members"))
  const content = page("Sharing · "+tree.title,true)
  content.append(el("p","Changes apply on the next server request. Invitations expire after seven days."))
  const pending=await api(endpoint("proposals"))
  if (pending.length) content.append(button("Review suggestions ("+pending.length+")",()=>reviews(pending)))
  const group = el("div")
  for (const m of list) {
    const title = el("strong",m.display)
    title.append(el("span",m.policy.role + (m.pending ? " · Invitation pending" : " · "+m.username)))
    const item = row(title)
    item.classList.add("member")
    if (m.username !== account.username && m.policy.role !== "owner" && (tree.role==="owner" || m.policy.role!=="admin")) {
      item.append(button(m.pending?"Reissue":"Edit",()=>editMember(m)),
        button(m.pending?"Cancel invite":"Remove",async()=>{
          if (!confirm("Remove access for "+m.username+"?")) return
          await api(endpoint("remove"),{username:m.username})
          await members()
        }))
    }
    group.append(item)
  }
  content.append(group,button("Invite someone",()=>editMember(),"primary"))
}
function reviews(pending) {
  const content=page("Suggestions",true)
  const fields={name:"Name",birth:"Birth date",birthplace:"Birthplace",death:"Death date",deathplace:"Place of death",deceased:"Deceased"}
  for (const change of pending) {
    const person=people.find(p=>p.uid===change.person)
    if (!person) continue
    const item=el("fieldset")
    item.append(el("legend",person.name+" · "+change.author))
    for (const key in fields) {
      if (person[key]!==change.details[key]) item.append(el("p",fields[key]+": "+(person[key]??"")+" → "+(change.details[key]??"")))
    }
    if(change.details.extended) {
      const describe=details=>{
        const list=[]
        const fields=items=>{ for(const field of items||[]) list.push(`${field.label}: ${field.value}`) }
        if(details.sex) list.push("Sex: "+details.sex)
        for(const name of details.names||[]) { list.push("Recorded name: "+name.text); fields(name.parts) }
        fields(details.fields)
        for(const key of ["birth","death"]) {
          if(details[key+"_fields"]?.length) { list.push(key==="birth"?"Birth":"Death"); fields(details[key+"_fields"]) }
        }
        for(const e of details.events||[]) {
          if(shared(e)) continue
          list.push([e.label,e.value,e.date,e.place].filter(Boolean).join(" · "))
          fields(e.fields)
        }
        return list.join("\n")
      }
      const before=describe(person), after=describe(change.details)
      if(before!==after) {
        for(const [label,text] of [["Current details",before],["Suggested details",after]]) {
          item.append(el("strong",label),el("p",text||"None","field-text"))
        }
      }
    }
    const decide=async approve=>{
      await api(endpoint("proposals"),{id:change.id,approve})
      location.reload()
    }
    item.append(row(button("Approve",()=>decide(true),"primary"),button("Decline",()=>decide(false))))
    content.append(item)
  }
  content.append(button("Back to sharing",members))
}
function scope(parent,title,initial={}) {
  const box=el("fieldset")
  box.append(el("legend",title))
  parent.append(box)
  const all=field(box,"Everyone","checkbox",initial.everyone)
  const selected=el("div","","chips")
  const kind=el("select")
  kind.setAttribute("aria-label",title+" scope")
  const labels={people:"Person only",descendants:"Person & descendants",ancestors:"Person & ancestors",families:"Family unit"}
  for (const [key,label] of Object.entries(labels)) kind.add(new Option(label,key))
  const picker=el("select")
  picker.setAttribute("aria-label",title+" person")
  picker.add(new Option("Choose a person…",""))
  const names=new Map()
  for (const p of people) {
    names.set(p.uid,p.name)
    picker.add(new Option(p.name+" · "+p.id,p.uid))
  }
  for (const f of families) names.set(f.uid,f.members.map(i=>people[i].name).join(", "))
  kind.onchange=()=>{
    picker.replaceChildren(new Option(kind.value==="families"?"Choose a family…":"Choose a person…",""))
    for (const p of kind.value==="families"?families:people) picker.add(new Option(names.get(p.uid)+" · "+p.id,p.uid))
  }
  const ids={families:new Set(initial.families),people:new Set(initial.people),descendants:new Set(initial.descendants),ancestors:new Set(initial.ancestors)}
  function refresh() {
    selected.replaceChildren()
    for (const key in ids) for (const id of ids[key]) {
      selected.append(button(names.get(id)+" · "+labels[key]+" ×",()=>{ids[key].delete(id);refresh()}))
    }
    kind.hidden=picker.hidden=selected.hidden=all.checked
  }
  all.onchange=refresh
  picker.onchange=()=>{if (picker.value) ids[kind.value].add(picker.value);picker.value="";refresh()}
  box.append(kind,picker,selected)
  refresh()
  return ()=>({everyone:all.checked,...Object.fromEntries(Object.entries(ids).map(([k,s])=>[k,[...s]]))})
}
function editMember(member) {
  const invite=!member || member.pending
  const content=page(invite?"Invite someone":"Edit access",true)
  const form=el("form")
  content.append(form)
  const username=field(form,"Username","text",member?.username)
  username.readOnly=!!member
  const policy=member?.policy || {role:"viewer"}
  const role=el("select")
  role.setAttribute("aria-label","Role")
  for (const r of ["viewer","contributor","editor",...(tree.role==="owner"?["admin"]:[])]) role.add(new Option(r,r))
  role.value=policy.role
  const label=el("label","Role")
  label.append(role)
  form.append(label,el("p","Editors can change people in both scopes. Contributors can suggest changes for review in those scopes. Admins can see and edit the whole tree and manage members."))
  const scopes=el("div","","scopes")
  const read=scope(scopes,"Can view",policy.read || {everyone:true})
  const edit=scope(scopes,"Can edit",policy.edit)
  form.append(scopes)
  const media=field(form,"Allow associated media","checkbox",policy.media)
  const sync=field(form,"Allow offline copies and sync","checkbox",policy.sync)
  role.onchange=()=>{
    scopes.hidden=media.parentElement.hidden=sync.parentElement.hidden=role.value==="admin"
    scopes.lastChild.hidden=!["editor","contributor"].includes(role.value)
    scopes.lastChild.querySelector("legend").textContent=role.value==="contributor"?"Can suggest":"Can edit"
  }
  role.onchange()
  submit(form,invite?"Create invitation":"Save access",async()=>{
    const result=await api(endpoint("members"),{username:username.value,invite_only:Boolean(invite),policy:{role:role.value,read:read(),edit:edit(),media:media.checked,sync:sync.checked}})
    if (!result) return members()
    const done=page("Invitation created")
    done.append(el("p","Send this code privately to "+username.value+". It can be used once and expires in seven days."))
    const code=field(done,"Invitation code","text",result.code)
    code.readOnly=true
    code.select()
    done.append(button("Copy code",async()=>{await navigator.clipboard.writeText(result.code);code.select()}),button("Back to sharing",members))
  })
  form.append(button("Back",members))
}
