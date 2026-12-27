import {test,expect} from "bun:test"
import {codeRows,indexCodes,reference} from "./numbering.js"

test("register manager distinguishes founders, calculated codes and unresolved discrepancies",()=>{
  const system={id:"r",name:"Register"}
  const people=["Ada","Ben","Cat","Drew","Eve","Fran"].map((name,i)=>({
    name,id:`@I${i}@`,fields:[],children:i<2?[2,3,4,5]:[],parents:i<2?[]:[0,1]
  }))
  people[3].fields=reference(system,[],"A4s1","")
  people[4].fields=reference(system,reference(system,[],"A5d1",""),"A5d1","A3d2")
  indexCodes(people,[{system,codes:["","","A1d1","A2s1","A3d2",""],issues:["","","","","","Check order"]}])
  const rows=(filter,query="")=>codeRows(people,"r",filter,query)
  expect(codeRows(people,null,"all","Ada").rows.map(r=>r.i)).toEqual([0])
  expect(rows("all").rows.map(r=>r.status)).toEqual(["Calculated","Mismatch","Kept","Check details"])
  expect(rows("all")).toMatchObject({review:2,pending:1})
  expect(rows("review","a4").rows.map(r=>r.i)).toEqual([3])
  expect(rows("review","A2 S1").rows.map(r=>r.i)).toEqual([3])
  expect(rows("pending").rows.map(r=>r.i)).toEqual([2])
})