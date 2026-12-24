import {test, expect} from "bun:test"
import {portraits, source, setMedia, linkFolder} from "./media.js"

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
