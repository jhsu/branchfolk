// Match ordered characters. Reward exact names, prefixes and word boundaries;
// break ties by import order so duplicate names keep stable positions.
function score(p, query) {
  let best = nameScore(p.name.toLowerCase(), query)
  for (const alias of p.aliases || []) best = Math.min(best, nameScore(alias.toLowerCase(),query))
  if (best > 4 && (p.id.toLowerCase().includes(query) || p.birth.toLowerCase().includes(query))) return 4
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
  const query = text.trim().toLowerCase()
  return people.map((p,id) => ({id, cost:score(p,query)}))
    .filter(m => Number.isFinite(m.cost))
    .sort((a,b) => a.cost - b.cost)
    .map(m => m.id)
}
