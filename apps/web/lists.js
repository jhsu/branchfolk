// Store record IDs so reordering a tree doesn't change list membership.
export class PeopleLists {
  constructor(saved) {
    // Older trees stored a single array of IDs.
    this.items=Array.isArray(saved?.items) ? saved.items.filter(item=>
      typeof item?.name==="string" && item.name.trim() && Array.isArray(item.ids)) : []
    if(!this.items.length) this.items.push({name:"My list",ids:Array.isArray(saved)?saved:[]})
    this.selected=Number.isInteger(saved?.selected) && this.items[saved.selected] ? saved.selected : 0
  }
  get active() { return this.items[this.selected] }
  members(people,index=this.selected) {
    const ids=new Set(this.items[index].ids), members=new Set()
    people.forEach((p,i)=>{ if(ids.has(p.uid || p.id)) members.add(i) })
    return members
  }
  has(person,index) {
    return this.items[index].ids.includes(person.uid || person.id)
  }
  setMember(person,checked,index=this.selected) {
    const ids=new Set(this.items[index].ids), id=person.uid || person.id
    if(checked) ids.add(id)
    else ids.delete(id)
    this.items[index].ids=[...ids]
  }
  nameList(value,index=null) {
    const name=value.trim()
    if(!name) return "Enter a list name."
    if([...name].length>40) return "Use 40 characters or fewer."
    if(this.items.some((item,i)=>i!==index && item.name.toLowerCase()===name.toLowerCase()))
      return "That name is already in use."
    if(index===null) this.items.push({name,ids:[]})
    else this.items[index].name=name
    return ""
  }
}
