import {test,expect} from "bun:test"
import {PeopleLists} from "./lists.js"

test("legacy selections survive naming, switching, edits and reloads",()=>{
  const people=[{uid:"a"},{uid:"b"}]
  const lists=new PeopleLists(["a"])
  expect(lists.active.name).toBe("My list")
  expect(lists.nameList("  Cousins  ",0)).toBe("")
  expect(lists.nameList("Grandparents")).toBe("")
  lists.selected=1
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
  expect(saved.nameList(" grandparents ",0)).toBeTruthy()
  expect(saved.nameList(" ")).toBeTruthy()
  expect(saved.items).toHaveLength(2)
})

test("profile additions and editing a different list preserve the active filter",()=>{
  const people=[{uid:"a"},{uid:"b"}]
  const lists=new PeopleLists(["a"])
  expect(lists.nameList("Friends")).toBe("")
  lists.setMember(people[1],true,1)
  expect(lists.has(people[1],1)).toBe(true)
  expect(lists.has(people[1],0)).toBe(false)
  expect(lists.nameList("Neighbours",1)).toBe("")
  expect([...lists.members(people,1)]).toEqual([1])
  lists.setMember(people[1],false,1)
  expect(lists.members(people,1).size).toBe(0)
  expect([...lists.members(people)]).toEqual([0])
})
