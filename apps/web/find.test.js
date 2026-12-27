import {test, expect} from "bun:test"
import {codeHit,findPeople} from "./find.js"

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

test("compact family codes rank exact paths before descendants and longer siblings",()=>{
  const family=["A1-B3-C20s1","A1-B3-C2-D1d1","A1-B3-C2s1","A1-B3-C2s10"].map((calculated,i)=>({
    name:"Sam",id:`@I${i}@`,birth:"",numbering:[{name:"Family",recorded:"",calculated}]
  }))
  expect(findPeople(family," a1 b3–c2 ")).toEqual([2,3,1,0])
  expect(findPeople(family,"A1B3C2S1")).toEqual([2,3])
  family[2].numbering[0].recorded="A1-B3-C5s1"
  expect(findPeople(family,"a1b3c5")).toEqual([2])
  expect(codeHit(family[2],"a1b3c5").label).toBe("A1-B3-C5s1 · recorded · Family")
  expect(codeHit(family[2],"a1b3c2").label).toBe("A1-B3-C2s1 · calculated · Family")
})

test("display names break ties with alternate names, places precede incidental metadata",()=>{
  const records=[
    {name:"Eve",names:[{text:"María"}]},
    {name:"Maria"},
    {name:"Joe",id:"Maria"},
    {name:"Al",events:[{tag:"RESI",place:"Santa Maria",fields:[{path:"ADDR.CITY",value:"Seattle"}]}]},
    {name:"Nell",birthplace:"Québec",deathplace:"Portland"}
  ]
  expect(findPeople(records,"maria")).toEqual([1,0,3,2])
  expect(findPeople(records,"seattle")).toEqual([3])
  expect(findPeople(records,"quebec")).toEqual([4])
  expect(findPeople(records,"portland")).toEqual([4])
})

test("reference codes work without a numbering register",()=>{
  expect(findPeople([{name:"Jane",fields:[{path:"REFN",value:"AB-12"}]}],"ab 12")).toEqual([0])
})
