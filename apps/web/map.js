import {address} from "./find.js"

export function coordinates(event) {
  function axis(key,positive,negative,max) {
    const raw=event.fields?.find(f=>f.path==="PLAC.MAP."+key)?.value.trim().toUpperCase()
    if(!raw || !/^[NSEW+-]?\s*\d+(?:\.\d+)?$/.test(raw)) return
    const n=Number(raw.replace(positive,"").replace(negative,"-").replace(/\s/g,""))
    if(Math.abs(n)<=max) return n
  }
  const x=axis("LONG","E","W",180), y=axis("LATI","N","S",90)
  if(x!==undefined && y!==undefined) return [x,y]
}

export function residence(p) {
  if(p.deceased || p.death || p.deathplace) return
  let latest, best=-1
  for(const e of p.events||[]) {
    if(e.tag!=="RESI" || /\b(TO|BEF|BET)\b/i.test(e.date)) continue
    const m=e.date?.match(/\b(?:(?:(\d{1,2}) )?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{4})\b/)
    const month=m?"JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ").indexOf(m[2])+1:0
    const key=m?Number(m[3])*10000+month*100+Number(m[1]||0):0
    if(key<best) continue
    const point=coordinates(e)
    const city=["CITY","STAE","CTRY"].map(key=>e.fields?.find(f=>f.path==="ADDR."+key)?.value).filter(Boolean).join(", ")
    const place=e.place?.trim() || city || address(e.fields) || (e.value!=="Y" && e.value) || point?.slice().reverse().join(", ")
    if(place) { latest={place,point}; best=key }
  }
  return latest
}

const normalize=s=>s.trim().toLowerCase().replace(/^(usa|united states( of america)?)$/,"us").replace(/^(uk|united kingdom)$/,"gb")
export function atlas(text) {
  const land=[], cities=new Map()
  for(const row of text.trim().split("\n")) {
    const [city,...fields]=row.split("\t")
    if(city==="land") {
      land.push(fields.map(pair=>pair.split(",").map(Number)))
    } else {
      const key=normalize(city)
      if(!cities.has(key)) cities.set(key,[])
      cities.get(key).push({parts:fields.slice(0,3).map(normalize),point:fields.slice(3).map(Number)})
    }
  }
  return {land,lookup(place) {
    const [city,...parts]=place.split(",").map(normalize)
    const matches=cities.get(city)?.filter(c=>parts.every(p=>c.parts.includes(p)))
    if(matches?.length===1) return matches[0].point
  }}
}

let world
export async function openMap(dialog,people,focus,visible) {
  const make=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text})
  const close=make("button","Close"), heading=make("h2","Current residences")
  close.onclick=()=>dialog.close()
  const note=make("p","Loading map…")
  dialog.replaceChildren(close,heading,note)
  dialog.showModal()
  try {
    if(!world) {
      const res=await fetch("/world.tsv")
      if(!res.ok) throw Error()
      world=atlas(await res.text())
    }
  } catch { note.textContent="Could not load the map. Close and reopen to retry."; return }
  if(!dialog.open || !dialog.contains(note)) return
  const chart=make("canvas"), list=make("div"), rows=[]
  chart.width=1440
  chart.height=720
  chart.setAttribute("aria-label","World map of residences. Select a person below to highlight their location.")
  dialog.append(chart,list)
  people.forEach((p,id)=>{
    if(!visible(id)) return
    const home=residence(p)
    if(!home) return
    const point=home.point||world.lookup(home.place)
    const row=make("button",`${p.name} · ${home.place}${!point?" · Unmapped":home.point?"":" · City center"}`)
    row.onclick=()=>{dialog.close();focus(id)}
    row.onfocus=row.onmouseenter=()=>paint(point)
    list.append(row)
    rows.push({point,row})
  })
  const pins=rows.filter(r=>r.point)
  note.textContent=rows.length?`${pins.length} of ${rows.length} mapped · Latest open-ended residence for people without a recorded death. Select a name to open their profile.`:
    "No current residences recorded. Add a Residence event with a city and region or latitude and longitude."
  const ctx=chart.getContext("2d")
  const x=lon=>720+lon*4,y=lat=>360-lat*4
  function paint(active) {
    ctx.fillStyle="#dceeea"
    ctx.fillRect(0,0,1440,720)
    ctx.fillStyle="#95bca9"
    for(const ring of world.land) {
      ctx.beginPath()
      for(const [lon,lat] of ring) ctx.lineTo(x(lon),y(lat))
      ctx.fill()
    }
    for(const point of [...pins.map(r=>r.point),active]) {
      if(!point) continue
      ctx.beginPath()
      ctx.arc(x(point[0]),y(point[1]),point===active?14:8,0,2*Math.PI)
      ctx.fillStyle=point===active?"#bd4d26":"#174e42"
      ctx.fill()
      ctx.strokeStyle="white"
      ctx.lineWidth=2
      ctx.stroke()
    }
  }
  paint()
  chart.onclick=e=>{
    const dx=e.offsetX*1440/chart.clientWidth,dy=e.offsetY*720/chart.clientHeight
    const distance=({point:[lon,lat]})=>Math.hypot(x(lon)-dx,y(lat)-dy)
    const nearest=pins.slice().sort((a,b)=>distance(a)-distance(b))[0]
    if(nearest && distance(nearest)<24) nearest.row.focus()
  }
}
