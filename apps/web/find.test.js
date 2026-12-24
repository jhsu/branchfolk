import {test, expect} from "bun:test"
import {findPeople} from "./find.js"

const people = ["Benny Jones", "Ben", "Jo Ben", "Ben", "Zoë Martin", "James Bennett"]
  .map((name,i) => ({name,id:"@I"+i+"@",birth:""}))

test("ranking, initials, partial Unicode and duplicate names", () => {
  expect(findPeople(people," BEN ")).toEqual([1,3,0,2,5])
  expect(findPeople(people,"ZËm")).toEqual([4])
  expect(findPeople(people,"jb")[0]).toBe(2)
  expect(findPeople(people,"bnnt")).toEqual([5])
  expect(findPeople(people,"@i4")).toEqual([4])
  expect(findPeople(people,"xyz")).toEqual([])
})

test("multiple names return one person, including Chinese and romanized forms", () => {
  const family = [
    {name:"林志遠",aliases:["Zhiyuan Lin","Daniel Lin"],id:"@I16@",birth:"1986"},
    {name:"Zoë Mei Bennett-Lin",aliases:["林美欣"],id:"@I19@",birth:"2015"}
  ]
  for (const query of ["林志遠","zhiyuan lin","Daniel","zl"]) {
    expect(findPeople(family,query)[0]).toBe(0)
  }
  expect(findPeople(family,"林美欣")).toEqual([1])
  expect(findPeople(family,"Lin")).toEqual([0,1])
})
