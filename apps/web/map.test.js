import {test,expect} from "bun:test"
import {atlas,coordinates,residence} from "./map.js"

test("map selects the latest open residence and excludes deaths and historical locations",()=>{
  const p={birthplace:"Paris",events:[
    {tag:"RESI",place:"A",date:"FROM JUL 2020"},
    {tag:"RESI",place:"B",date:"MAY 2020"},
    {tag:"RESI",place:"C",date:"FROM 2021 TO 2023"},
    {tag:"RESI",place:"D"},
    {tag:"OCCU",place:"Office",date:"2025"}
  ]}
  expect(residence(p).place).toBe("A")
  expect(residence({...p,deceased:true})).toBeUndefined()
  expect(residence({...p,death:"2025"})).toBeUndefined()
  expect(residence({birthplace:"Berlin"})).toBeUndefined()
  const fields=[{path:"PLAC.MAP.LONG",value:"W 123.5"},{path:"PLAC.MAP.LATI",value:"S20"}]
  expect(coordinates({fields})).toEqual([-123.5,-20])
  fields[1].value="N91"
  expect(coordinates({fields})).toBeUndefined()
})

test("the offline atlas distinguishes cities with the same name",async()=>{
  const world=atlas(await Bun.file(import.meta.dir+"/world.tsv").text())
  expect(world.land.length).toBeGreaterThan(10)
  expect(world.lookup("Portland")).toBeUndefined()
  expect(world.lookup("Portland, Oregon, USA")).toEqual([-122.682,45.522])
  expect(world.lookup("London, UK")).toEqual([-0.119,51.502])
})
