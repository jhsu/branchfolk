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
  members(people) {
    const ids=new Set(this.active.ids), members=new Set()
    people.forEach((p,i)=>{ if(ids.has(p.uid || p.id)) members.add(i) })
    return members
  }
  setMember(person,checked) {
    const ids=new Set(this.active.ids), id=person.uid || person.id
    if(checked) ids.add(id)
    else ids.delete(id)
    this.active.ids=[...ids]
  }
  nameList(value,rename) {
    const name=value.trim()
    if(!name) return "Enter a list name."
    if([...name].length>40) return "Use 40 characters or fewer."
    if(this.items.some((item,i)=>(!rename || i!==this.selected) && item.name.toLowerCase()===name.toLowerCase()))
      return "That name is already in use."
    if(rename) this.active.name=name
    else this.selected=this.items.push({name,ids:[]})-1
    return ""
  }
}
