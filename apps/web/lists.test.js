import {test,expect} from "bun:test"
import {PeopleLists} from "./lists.js"

test("legacy selections survive naming, switching, edits and reloads",()=>{
  const people=[{uid:"a"},{uid:"b"}]
  const lists=new PeopleLists(["a"])
  expect(lists.active.name).toBe("My list")
  expect(lists.nameList("  Cousins  ",true)).toBe("")
  expect(lists.nameList("Grandparents",false)).toBe("")
  expect(lists.members(people).size).toBe(0)
  lists.setMember(people[1],true)
  lists.setMember(people[0],true)
  lists.setMember(people[0],false)
  const saved=new PeopleLists(JSON.parse(JSON.stringify(lists)))
  expect(saved.active.name).toBe("Grandparents")
  expect([...saved.members(people)]).toEqual([1])
  saved.selected=0
  expect(saved.active.name).toBe("Cousins")
  expect([...saved.members([...people].reverse())]).toEqual([1])
  expect(saved.nameList(" grandparents ",true)).toBeTruthy()
  expect(saved.nameList(" ",false)).toBeTruthy()
  expect(saved.items).toHaveLength(2)
})
