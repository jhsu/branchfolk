import {test, expect} from "bun:test"
import {timelineFiles, portraits, source, setMedia, linkFolder} from "./media.js"

test("folder resolution keeps duplicate filenames distinct and clears on import", async () => {
  setMedia({objects:[], bundled:false},false)
  const file = {path:"a/clip.wav",mime:"audio/wav"}
  const selected = (folder, data) => Object.assign(new Blob([data]), {webkitRelativePath:folder+"/clip.wav"})
  linkFolder([selected("root/a","one"),selected("root/b","two")])
  const url = source(file)
  expect(await (await fetch(url)).text()).toBe("one")
  expect(source(file)).toBe(url)
  expect(source({path:"clip.wav",mime:"audio/wav"})).toBeNull()
  setMedia({objects:[],bundled:false},false)
  expect(source(file)).toBeNull()
})

test("archive sources require a supported local path and never use selected files", async () => {
  setMedia({objects:[],bundled:true},false)
  const file = {path:"a.png",mime:"image/png",content:"dGVzdA=="}
  expect(await (await fetch(source(file))).text()).toBe("test")
  expect(source({...file,path:""})).toBeNull()
  expect(source({...file,mime:""})).toBeNull()
  expect(source({...file,content:""})).toBeNull()
  setMedia({objects:[],bundled:false},false)
})

test("portrait candidates exclude event, family and non-image attachments", () => {
  const photo = {mime:"image/jpeg",path:"face.jpg"}
  const other = {mime:"image/png",path:"group.png"}
  setMedia({objects:[{files:[other]}, {files:[{mime:"audio/wav"},photo]}]},false)
  expect(portraits({media:[{object:0,context:"Family"},{object:0,context:"BIRT"},{object:1,context:""}]})).toEqual([photo])
  setMedia({objects:[]},false)
})

test("timeline prioritizes event years, groups direct portraits by birth and leaves unknown dates last", () => {
  const files = ["undated.txt","clip-1982.wav","portrait.jpg","event-1999.pdf"].map(path=>({path}))
  setMedia({objects:files.map(file=>({files:[file]}))}, false)
  const people = [
    {name:"A",birth:"ABT 1935",events:[{tag:"MARR",date:"JUN 1962"}],media:[
      {object:0,context:"Family"},{object:1},{object:2},{object:3,context:"MARR"}]},
    {name:"B",media:[{object:3,context:"MARR"}]}
  ]
  const items = timelineFiles(people)
  expect(items.map(i=>i.year)).toEqual([1935,1962,1982,Infinity])
  expect(items[0].basis).toContain("birth")
  expect([...items[1].names.values()]).toEqual(["A","B"])
  const limited = timelineFiles(people,new Set([1]))
  expect(limited.map(i=>i.year)).toEqual([1999])
  expect([...limited[0].names.values()]).toEqual(["B"])
  expect(timelineFiles(people,new Set())).toEqual([])
})

test("multi-file objects retain each file and repeated events cannot supply an ambiguous year", () => {
  setMedia({objects:[{files:[{title:"Trip 2003"},{title:"Letter"}]}]},false)
  const person = {name:"A",birth:"1970",media:[{object:0,context:"RESI"}],
    events:[{tag:"RESI",date:"1990"},{tag:"RESI",date:"2001"}]}
  expect(timelineFiles([person]).map(i=>i.year)).toEqual([2003,Infinity])
})
