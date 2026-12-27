const compactCode=text=>text.toLowerCase().replace(/[- ‑–—]/g,"")

export function codeHit(p,text) {
  const key=compactCode(text)
  if(!key) return
  let best
  for(const {recorded,calculated,name} of p.numbering||[]) {
    for(const code of [recorded,calculated]) {
      if(!code) continue
      const full=compactCode(code)
      if(!full.startsWith(key)) continue
      const rest=full.slice(key.length)
      const rank=!rest ? 0 : /^[sd]\d+$/.test(rest) ? 1 : /^\d/.test(rest) ? 3 : 2
      if(best && best.rank<=rank) continue
      const source=recorded && recorded!==calculated ? (code===recorded ? " · recorded" : " · calculated") : ""
      best={rank,label:`${code}${source} · ${name}`}
    }
  }
  for(const field of p.fields||[]) {
    if(field.path!=="REFN") continue
    const code=compactCode(field.value)
    if(!code.startsWith(key)) continue
    const rank=code===key?0:3
    if(!best || rank<best.rank) best={rank,label:field.value+" · Reference"}
  }
  return best
}

const fold=text=>text.normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().trim().replace(/\s+/g," ")

export function address(fields=[]) {
  return fields.filter(f=>f.path.startsWith("ADDR")).map(f=>f.value).join(", ")
}

function places(p) {
  const list=[p.birthplace,p.deathplace,address(p.fields),address(p.birth_fields),address(p.death_fields)]
  for(const e of p.events||[]) list.push(e.place,address(e.fields),e.tag==="RESI" && e.value)
  return list.filter(Boolean)
}

export function matchingPlace(p,text) {
  const query=fold(text)
  if(query) return places(p).find(place=>fold(place).includes(query))
}

function score(p, query) {
  if(!query) return 0
  const hit=codeHit(p,query)
  if(hit && /\d/.test(query)) return hit.rank-4
  let best=nameScore(fold(p.name),query)*2
  for(const name of [...p.aliases||[],...(p.names||[]).map(n=>n.text)]) {
    if(name) best=Math.min(best,nameScore(fold(name),query)*2+1)
  }
  if(best>=8 && (hit || matchingPlace(p,query))) return 8
  if(best>9 && [p.id,p.birth].some(v=>v && fold(v).includes(query))) return 9
  return best
}

function nameScore(name, query) {
  if (!query || name === query) return 0
  if (name.startsWith(query)) return 1
  if (name.includes(" " + query)) return 2
  if (name.includes(query)) return 3
  let offset = 0, cost = 5
  for (const ch of query) {
    const next = name.indexOf(ch,offset)
    if (next < 0) return Infinity
    if (next !== offset && name[next-1] !== " ") cost += 10 + next - offset
    offset = next + ch.length
  }
  return cost
}

export function findPeople(people, text) {
  const query = fold(text)
  return people.map((p,id) => ({id, cost:score(p,query)}))
    .filter(m => Number.isFinite(m.cost))
    .sort((a,b) => a.cost - b.cost)
    .map(m => m.id)
}
