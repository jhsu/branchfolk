let treeId, objects = [], bundled = false, example = false
const local = new Map(), urls = new Map()
const demos = new Set(["media/clara.jpg", "media/james.jpg", "media/piano.wav", "media/reunion.txt"])

function clearURLs() {
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
}

export function setMedia(tree, sample, id, keepFolder=false) {
  treeId=id
  clearURLs()
  if(!keepFolder) local.clear()
  objects = tree.objects
  bundled = tree.bundled
  example = sample
}

// The browser only sees files explicitly selected by the user. Preserve
// subdirectories so duplicate basenames do not silently attach the wrong item.
export function linkFolder(files) {
  clearURLs()
  local.clear()
  for (const file of files) {
    const name = file.webkitRelativePath
    if (name) local.set(name.slice(name.indexOf("/") + 1), file)
  }
}

export function source(file) {
  if (!file.path || !file.mime) return null
  if (file.attachment) return `/api/trees/${treeId}/media/${file.attachment}`
  if (example && demos.has(file.path)) return "/" + file.path
  if (urls.has(file)) return urls.get(file)
  let blob
  if (bundled && file.content) {
    const raw = atob(file.content)
    const bytes = new Uint8Array(raw.length)
    for (let i=0; i<raw.length; i++) bytes[i] = raw.charCodeAt(i)
    blob = new Blob([bytes], {type:file.mime})
  } else if (!bundled && local.has(file.path)) {
    const selected = local.get(file.path)
    blob = selected.slice(0, selected.size, file.mime)
  }
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  urls.set(file, url)
  return url
}

// A photo directly linked to an individual can stand in for their initials.
// Photos inherited through families and events remain in the media gallery.
export function portraits(person) {
  const items = []
  for (const ref of person.media) {
    if (ref.context) continue
    for (const file of objects[ref.object].files) {
      if (file.mime.startsWith("image/")) items.push(file)
    }
  }
  return items
}

export function fillPortrait(el, person) {
  const files = portraits(person)
  if (!files.length) return
  const img = document.createElement("img")
  img.alt = ""
  img.decoding = "async"
  img.loading = "lazy"
  let i = 0
  function next() {
    while (i < files.length) {
      const url = source(files[i++])
      if (url) {
        img.src = url
        return
      }
    }
    img.remove()
  }
  img.onload = () => img.classList.add("loaded")
  img.onerror = next
  el.append(img)
  next()
}

function viewPhoto(url, title) {
  const dialog = document.createElement("dialog")
  dialog.className = "photo-view"
  dialog.setAttribute("aria-label", title)
  const bar = append(dialog, "div")
  append(bar, "strong", title)
  const close = append(bar, "button", "×")
  close.setAttribute("aria-label", "Close photo")
  close.onclick = () => dialog.close()
  const img = append(dialog, "img")
  img.alt = title
  img.src = url
  dialog.onclose = () => dialog.remove()
  dialog.onclick = e => { if (e.target === dialog) dialog.close() }
  document.body.append(dialog)
  dialog.showModal()
}

function append(parent, tag, text) {
  const child = document.createElement(tag)
  if (text) child.textContent = text
  parent.append(child)
  return child
}

export function mediaPanel(panel, person, chooseFolder, attach) {
  if (!person.media.length && !attach) return
  append(panel, "h3", "Multimedia")
  if (attach) {
    panel.append(attach)
    append(panel,"small","Photos, audio, video, PDF or text · up to 8 MiB")
  }
  if (!bundled && !example && person.media.some(ref=>objects[ref.object].files.some(file=>!file.attachment))) {
    const link = append(panel, "button", local.size ? "Change media folder" : "Link media folder")
    link.className = "folder"
    link.onclick = chooseFolder
    append(panel, "small", "Choose the folder containing the GEDCOM file. Media stays in this browser.")
  }
  for (const ref of person.media) {
    const obj = objects[ref.object]
    if (!obj.files.length) append(panel, "small", "No files in " + obj.id)
    for (const file of obj.files) {
      const group = append(panel, "section")
      group.className = "media"
      const title = ref.title || file.title || file.reference || obj.id
      append(group, "strong", title)
      append(group, "small", [file.format || file.mime, ref.context].filter(Boolean).join(" · "))
      const url = source(file)
      if (!url) {
        const reason = !file.path ? "External or unsafe path" : !file.mime ? "Unsupported format"
          : bundled ? "Missing from GEDZIP" : local.size ? "File not found" : "Folder required"
        append(group, "small", reason + ": " + file.reference)
        continue
      }
      if (/^(audio|video|image)\//.test(file.mime)) {
        const kind = file.mime.split("/")[0]
        const frame = kind === "image" ? append(group, "button") : group
        const player = append(frame, kind === "image" ? "img" : kind)
        if (kind === "image") {
          frame.className = "photo-preview"
          frame.setAttribute("aria-label", "Enlarge " + title)
          frame.onclick = () => viewPhoto(url, title)
          player.alt = title
          player.loading = "lazy"
        } else {
          player.controls = true
          player.preload = "metadata"
          player.setAttribute("aria-label", title)
        }
        player.onerror = () => {
          if (kind === "image") frame.remove()
          else player.remove()
          append(group, "small", "Preview unavailable")
        }
        player.src = url
      }
      const download = append(group, "a", "Download " + file.path.split("/").at(-1))
      download.href = url
      download.download = file.path.split("/").at(-1)
    }
  }
}
