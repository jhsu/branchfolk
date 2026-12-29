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

function available(file) {
  return file.path && file.mime && (file.attachment || (example && demos.has(file.path)) ||
    (bundled ? file.content : local.has(file.path)))
}

export function source(file) {
  if (!available(file)) return null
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

function previewDialog(title) {
  const dialog = document.createElement("dialog")
  dialog.className = "photo-view"
  dialog.setAttribute("aria-label", title)
  const bar = append(dialog, "div")
  append(bar, "strong", title)
  const close = append(bar, "button", "×")
  close.setAttribute("aria-label", "Close preview")
  close.onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  dialog.onclick = e => { if (e.target === dialog) dialog.close() }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}

function viewPhoto(url,title) {
  const dialog = previewDialog(title)
  const img = append(dialog,"img")
  img.alt = title
  img.onerror = () => { img.replaceWith("Preview unavailable") }
  img.src = url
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
        append(group, "small", unavailable(file) + ": " + file.reference)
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

function mediaYear(text) {
  return Number(text?.match(/(?:^|\D)([1-9]\d{3})(?!\d)/)?.[1]) || Infinity
}

function eventDate(person, context) {
  if (!context || context === "Family") return
  if (context === "BIRT") return person.birth
  if (context === "DEAT") return person.death
  const matches = person.events?.filter(e => e.tag === context)
  // GEDCOM links carry the event tag, but no index for repeated events.
  if (matches?.length === 1) return matches[0].date
}

export function timelineFiles(people, visible) {
  const entries = new Map()
  people.forEach((person, id) => {
    if (visible && !visible.has(id)) return
    for (const ref of person.media) {
      const obj = objects[ref.object]
      for (const file of obj.files) {
        const title = ref.title || file.title || file.reference || obj.id
        if (!entries.has(file)) entries.set(file, {file, title, names:new Map(), year:Infinity, basis:""})
        const item = entries.get(file)
        item.names.set(id, person.name)
        const date = eventDate(person, ref.context)
        const year = mediaYear(date)
        if (year < item.year) {
          item.year = year
          item.basis = `${ref.context} · ${date}`
        }
        if (!ref.context) item.birth = mediaYear(person.birth)
      }
    }
  })
  for (const item of entries.values()) {
    if (isFinite(item.year)) continue
    const {file,title} = item
    const year = mediaYear([title,file.title,file.path?.split("/").at(-1)].join(" "))
    if (isFinite(year)) {
      item.year = year
      item.basis = "Year in title or filename"
    } else if (item.names.size === 1 && isFinite(item.birth)) {
      item.year = item.birth
      item.basis = "Grouped by birth year"
    }
  }
  return [...entries.values()].sort((a,b) => a.year-b.year)
}

function unavailable(file) {
  return !file.path ? "External or unsafe path" : !file.mime ? "Unsupported format"
    : bundled ? "Missing from GEDZIP" : local.size ? "File not found" : "Folder required"
}

async function previewFile(file, url, title) {
  if (file.mime.startsWith("image/")) return viewPhoto(url, title)
  const dialog = previewDialog(title)
  const status = append(dialog,"p","Loading preview…")
  const download = append(dialog,"a","Download file")
  download.href = url
  download.download = file.path.split("/").at(-1)
  const failed = () => { status.textContent = "Preview unavailable" }
  if (/^(audio|video)\//.test(file.mime)) {
    const player = document.createElement(file.mime.split("/")[0])
    status.before(player)
    player.controls = true
    player.onloadedmetadata = () => { status.textContent = "" }
    player.onerror = failed
    player.src = url
    dialog.addEventListener("close", () => player.pause())
    return
  }
  try {
    const response = await fetch(url)
    if (!response.ok) throw Error()
    if (file.mime === "text/plain") {
      status.textContent = await response.text()
    } else if (file.mime === "application/pdf") {
      const blob = new Blob([await response.arrayBuffer()], {type:"application/pdf"})
      if (!dialog.open) return
      const frame = document.createElement("iframe")
      frame.title = title
      frame.src = URL.createObjectURL(blob)
      dialog.addEventListener("close", () => URL.revokeObjectURL(frame.src))
      status.replaceWith(frame)
    } else failed()
  } catch { failed() }
}

export function openTimeline(dialog, people, visible, chooseFolder) {
  const items = timelineFiles(people, visible)
  dialog.onclose?.()
  const bar = append(dialog,"div")
  append(bar,"h2","Media timeline")
  const close = append(bar,"button","Close")
  close.onclick = () => dialog.close()
  const feed = append(dialog,"article")
  feed.tabIndex = 0
  if (!items.length) append(feed,"p","No media for the people in this view.")
  if (!example && !bundled && items.some(({file}) => !file.attachment)) {
    const link = append(feed,"button",local.size ? "Change media folder" : "Link media folder")
    link.onclick = chooseFolder
  }
  // Delay decoding archive photos until they approach the viewport.
  const photos = new Map()
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue
      const cover = entry.target
      observer.unobserve(cover)
      cover.firstChild.src = source(photos.get(cover))
      photos.delete(cover)
    }
  }, {root:feed, rootMargin:"400px"})
  let previous, grid
  for (const {file,title,names,year,basis} of items) {
    if (year !== previous) {
      append(feed,"h3",isFinite(year) ? String(year) : "Undated")
      grid = append(feed,"div")
      previous = year
    }
    const card = append(grid,"button")
    const kind = file.mime.split("/")[0]
    const cover = append(card,"span",file.mime === "application/pdf" ? "PDF" : kind || "File")
    if (available(file) && kind === "image") {
      const img = document.createElement("img")
      img.alt = ""
      img.loading = "lazy"
      img.onerror = () => { cover.textContent = "Preview unavailable" }
      cover.replaceChildren(img)
      photos.set(cover,file)
      observer.observe(cover)
    }
    append(card,"strong",title)
    append(card,"small",[...names.values()].join(", "))
    if (basis) append(card,"small",basis)
    if (available(file)) {
      card.setAttribute("aria-haspopup","dialog")
      card.onclick = () => previewFile(file,source(file),title)
    } else {
      card.disabled = true
      append(card,"small",unavailable(file))
    }
  }
  dialog.onclose = () => {
    observer.disconnect()
    dialog.replaceChildren()
    dialog.onclose = null
  }
  if (!dialog.open) dialog.showModal()
}
