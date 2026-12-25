// People write dates in many ways; GEDCOM stores one. Convert what is
// unambiguous and leave everything else exactly as typed.
const months=["JAN","FEB","MAR","APR","MAY","JUN","JUL","AUG","SEP","OCT","NOV","DEC"]
const days=[31,29,31,30,31,30,31,31,30,31,30,31]
const month=word=>/^[a-z]{3,9}\.?$/i.test(word) ? months.findIndex((m,i)=>{
  const text=word.replace(".","").toUpperCase()
  const full=["JANUARY","FEBRUARY","MARCH","APRIL","MAY","JUNE","JULY","AUGUST","SEPTEMBER","OCTOBER","NOVEMBER","DECEMBER"][i]
  return text===m || text===full || (text==="SEPT" && m==="SEP")
}) : -1

function compose(year,m,day) {
  if(m===undefined) return year
  if(m<0 || m>11) return null
  if(day===undefined) return `${months[m]} ${year}`
  const n=Number(day)
  return n>=1 && n<=days[m] ? `${n} ${months[m]} ${year}` : null
}
function single(text) {
  let m
  if(/^\d{3,4}$/.test(text)) return text
  if(m=text.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/)) return compose(m[1],m[2]-1,m[3])
  if(m=text.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/)) {
    // 3/4/1950 means different days to different families.
    const [a,b]=[Number(m[1]),Number(m[2])]
    if(a>12) return compose(m[3],b-1,a)
    if(b>12 || a===b) return compose(m[3],a-1,b)
    return null
  }
  if(m=text.match(/^([a-z.]+),? (\d{3,4})$/i)) return month(m[1])<0 ? null : compose(m[2],month(m[1]))
  if(m=text.match(/^(\d{1,2})(?:st|nd|rd|th)?[ -]([a-z.]+),?[ -](\d{3,4})$/i)) return month(m[2])<0 ? null : compose(m[3],month(m[2]),m[1])
  if(m=text.match(/^([a-z.]+) (\d{1,2})(?:st|nd|rd|th)?,? (\d{3,4})$/i)) return month(m[1])<0 ? null : compose(m[3],month(m[1]),m[2])
  return null
}
const prefixes=[["ABT",/^(?:abt\.?|about|around|circa|ca\.?|c\.?|~) ?(?=[\da-z])/i],["BEF",/^(?:before|bef\.?|<) ?/i],
  ["AFT",/^(?:after|aft\.?|>) ?/i],["EST",/^(?:est\.?|estimated) /i],["CAL",/^(?:cal\.?|calculated) /i]]

// Only preselect exact dates. A year or an estimate has no single calendar day.
export function calendarDate(input) {
  const date=gedcomDate(input)
  const match=date.known && date.value.match(/^(\d{1,2}) ([A-Z]{3}) (\d{3,4})$/)
  if(!match) return ""
  const [,day,name,year]=match
  const number=months.indexOf(name)+1
  return `${year.padStart(4,"0")}-${String(number).padStart(2,"0")}-${day.padStart(2,"0")}`
}

export function gedcomDate(input) {
  const text=input.trim().replace(/\s+/g," ")
  if(!text) return {value:"",known:true}
  const plain=single(text)
  if(plain) return {value:plain,known:true}
  const pair=(a,b,build)=>{
    const x=single(a), y=single(b)
    return x && y ? {value:build(x,y),known:true} : null
  }
  let m, found
  if(m=text.match(/^(?:bet\.?|between) (.+) (?:and|&) (.+)$/i)) found=pair(m[1],m[2],(a,b)=>`BET ${a} AND ${b}`)
  else if(m=text.match(/^from (.+) to (.+)$/i)) found=pair(m[1],m[2],(a,b)=>`FROM ${a} TO ${b}`)
  else if(m=text.match(/^(\d{4}) ?[-–—] ?(\d{4})$/)) found=pair(m[1],m[2],(a,b)=>`BET ${a} AND ${b}`)
  else if(m=text.match(/^(from|to) (.+)$/i)) {
    const value=single(m[2])
    if(value) found={value:`${m[1].toUpperCase()} ${value}`,known:true}
  } else for(const [tag,pattern] of prefixes) {
    if(!pattern.test(text)) continue
    const value=single(text.replace(pattern,""))
    if(value) { found={value:`${tag} ${value}`,known:true}; break }
  }
  return found || {value:input.trim(),known:false}
}
