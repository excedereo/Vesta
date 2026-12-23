const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { fileURLToPath } = require('node:url')

const types = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.avif', 'image/avif'],
])
const limit = 20 * 1024 * 1024
const previews = new Map()

function register(source, key = randomUUID(), owner) {
  if (typeof source !== 'string') return
  if (/^data:image\/(?:jpeg|png|gif|webp|avif);base64,/i.test(source)) {
    if (source.length > limit * 1.4) return
    previews.set(key, { data: source, owner })
  } else {
    try {
      if (/^file:/i.test(source)) source = fileURLToPath(source)
      if (!/^[a-z]:[\\/]/i.test(source) || source.slice(2).includes(':')) return
      const type = types.get(path.extname(source).toLowerCase())
      if (!type) return
      previews.set(key, { file: source, type, owner })
    } catch {
      return
    }
  }
  return 'vesta-image://local/' + key
}

async function serve({ url }) {
  const entry = previews.get(url.slice('vesta-image://local/'.length))
  try {
    if (entry?.data) {
      const comma = entry.data.indexOf(',')
      const bytes = Buffer.from(entry.data.slice(comma + 1), 'base64')
      if (bytes.length <= limit)
        return new Response(bytes, {
          headers: { 'Content-Type': entry.data.slice(5, entry.data.indexOf(';')) },
        })
    }
    if (entry?.file) {
      const stat = await fs.stat(entry.file)
      if (stat.isFile() && stat.size <= limit) {
        return new Response(await fs.readFile(entry.file), { headers: { 'Content-Type': entry.type } })
      }
    }
  } catch {}
  return new Response(null, { status: 404 })
}

function userMessage(content) {
  const images = []
  const parts = []
  for (const part of content) {
    if (part.type === 'localImage' || part.type === 'local_image' || part.type === 'image') {
      const source = part.path || part.url || part.image_url
      if (typeof source === 'string' && source) images.push(source)
      else parts.push('[Вложение]')
    } else parts.push(part.text ?? '[Вложение]')
  }
  return { user: true, text: parts.join('\n'), ...(images.length ? { images } : {}) }
}

function assign(key, owner) {
  const item = previews.get(key)
  if (item) item.owner = owner
}

function markdownPictures(text, owner, pictures = {}) {
  for (const [markup, , file] of (text || '').matchAll(/!\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))+)\)/g)) {
    if (Object.hasOwn(pictures, markup)) continue
    let target = file.trim().replace(/^<(.+)>$/, '$1')
    if (!/^file:/i.test(target)) {
      try {
        target = decodeURIComponent(target)
      } catch {}
    }
    const src = register(target.replace(/^\/(?=[a-z]:[\\/])/i, ''), undefined, owner)
    if (src) pictures[markup] = src
  }
  return pictures
}

function streamPictures(job, id, delta) {
  if (!job.imageLines?.has(id) && !delta.includes('!')) return
  job.imageLines ??= new Map()
  const state = job.imageLines.get(id) || { line: '', pictures: {} }
  const value = state.line + delta
  const last = value.slice(value.lastIndexOf('\n') + 1)
  const start = last.indexOf('!')
  state.line = start < 0 ? '' : last.slice(start)
  const previous = Object.keys(state.pictures).length
  if (delta.includes(')') && value.includes('![')) markdownPictures(value, job.threadId, state.pictures)
  const count = Object.keys(state.pictures).length
  if (state.line || count) job.imageLines.set(id, state)
  else job.imageLines.delete(id)
  if (count !== previous) return state.pictures
}

function prepareImages(items, attachments, append = false, owner, running) {
  if (!append)
    for (const [key, item] of previews)
      if (!attachments.has(key) && !running?.has(item.owner)) previews.delete(key)
  for (const item of items) {
    if (item.user) {
      const files = (item.images || []).filter((file) => typeof file === 'string')
      const header =
        /^\s*# Files mentioned by the user:\s*([\s\S]*?)^## My request(?: for Codex)?:[ \t]*(?:\r?\n|$)/m.exec(
          item.text,
        )
      if (header?.index === 0) {
        const names = [...header[1].matchAll(/^## (.+?):[ \t]*(?:\r?\n[ \t]*)?([^\r\n]+)/gm)]
        if (names.length) {
          item.text = item.text.slice(header[0].length).trim()
          for (const [, name, file] of names) {
            if (
              !files.some((f) => path.normalize(f) === path.normalize(file.trim()) ||
                (types.has(path.extname(name).toLowerCase()) && path.basename(f) === name)) &&
              !files.some((f) => f.startsWith('data:') && types.has(path.extname(name).toLowerCase()))
            )
              files.push(file.trim())
          }
        }
      }
      item.images = files.map((file) => {
        const src = register(file, undefined, owner)
        const name = file.startsWith('data:') ? 'Изображение' : path.basename(file)
        return /^[a-z]:[\\/]/i.test(file) ? { name, path: file, ...(src && { src }) } : { name, src }
      })
    } else {
      item.pictures = markdownPictures(item.text, owner)
      if (item.steps)
        item.steps = item.steps.map((step) =>
          step.kind === 'commentary' ? { ...step, pictures: markdownPictures(step.text, owner) } : step,
        )
    }
  }
  return items
}
module.exports = {
  assign,
  register,
  serve,
  userMessage,
  markdownPictures,
  streamPictures,
  prepareImages,
  forget: (key) => previews.delete(key),
}
