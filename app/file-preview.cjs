const fs = require('node:fs/promises')
const path = require('node:path')
const { fileURLToPath } = require('node:url')

const MB = 1024 * 1024
const maxEntries = 1500
const external = /^(png|jpg|jpeg|webp|gif|avif|bmp|pdf|txt|docx|xlsx|pptx|zip|mp4|mp3|wav)$/
const officeParts = {
  pptx: /^ppt\/slides\/slide([1-9]\d?)\.xml$/,
  docx: /^word\/document\.xml$/,
  xlsx: /^xl\/(sharedStrings|worksheets\/sheet1)\.xml$/,
}

function localPath(raw) {
  if (typeof raw !== 'string' || raw.length > 32768) throw Error('Некорректная ссылка')
  let file = raw
  if (/^file:/i.test(file)) file = fileURLToPath(file)
  else {
    try { file = decodeURIComponent(file) } catch {}
  }
  if (!/^[a-z]:[\\/]/i.test(file) || /[:\x00-\x1f]/.test(file.slice(2)))
    throw Error('Нужен локальный путь к файлу')
  file = path.normalize(file)
  if (file.split('\\').some(part => /[. ]$|^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(part)))
    throw Error('Недопустимый путь')
  return file
}

async function info(raw) {
  const file = localPath(raw)
  const stat = await fs.stat(file).catch(() => null)
  if (!stat || !(stat.isFile() || stat.isDirectory())) throw Error('Файл не найден или недоступен')
  const folder = stat.isDirectory()
  const ext = folder ? '' : path.extname(file).slice(1).toLowerCase()
  return { file, ext, folder, size: stat.size, canOpen: folder || external.test(ext) }
}

async function openFile(raw, shell) {
  const item = await info(raw)
  if (!item.canOpen) throw Error('Этот файл можно показать в Проводнике')
  const message = await shell.openPath(item.file)
  if (message) throw Error('Не удалось открыть файл в приложении')
}

// Read only the directory and selected Office XML parts. Never extract archive paths.
function archive(file, parts) {
  return new Promise((resolve, reject) => {
    require('yauzl').open(file, { lazyEntries: true }, (err, zip) => {
      if (err) return reject(err)
      const entries = []
      let count = 0, bytes = 0
      const finish = (truncated) => {
        zip.close()
        resolve({ kind: parts ? 'office' : 'list', entries, truncated })
      }
      const fail = (error) => {
        zip.close()
        reject(error)
      }
      zip.on('error', fail)
      zip.once('end', () => finish(false))
      zip.on('entry', (entry) => {
        if (++count > maxEntries) return finish(true)
        const name = entry.fileName
        if (!parts) {
          if ((bytes += name.length) > MB) return finish(true)
          entries.push({ name, folder: name.endsWith('/'), size: entry.uncompressedSize })
        } else if (parts.test(name)) {
          if ((bytes += entry.uncompressedSize) > 3 * MB || entry.compressedSize > 4 * MB)
            return finish(true)
          zip.openReadStream(entry, (error, stream) => {
            if (error) return fail(error)
            const chunks = []
            stream.on('error', fail)
            stream.on('data', chunk => chunks.push(chunk))
            stream.on('end', () => {
              entries.push({ name, xml: Buffer.concat(chunks).toString('utf8') })
              zip.readEntry()
            })
          })
          return
        }
        zip.readEntry()
      })
      zip.readEntry()
    })
  })
}

async function preview(raw) {
  let item
  try {
    item = await info(raw)
  } catch (e) {
    return { message: e.message }
  }
  const { file, ext, size } = item
  try {
    if (item.folder) {
      const entries = []
      for await (const entry of await fs.opendir(file)) {
        if (entries.length >= maxEntries) return { ...item, kind: 'list', entries, truncated: true }
        entries.push({ name: entry.name, folder: entry.isDirectory() })
      }
      return { ...item, kind: 'list', entries }
    }
    const parts = Object.hasOwn(officeParts, ext) && officeParts[ext]
    if (ext === 'zip' || parts) return { ...item, ...await archive(file, parts) }
    const image = /^(png|jpg|jpeg|webp|gif|avif|bmp)$/.test(ext)
    const pdf = ext === 'pdf'
    if (image || pdf) {
      if (size > 20 * MB) return { ...item, message: 'Файл больше 20 МБ' }
      return { ...item, kind: pdf ? 'pdf' : 'image', data: await fs.readFile(file) }
    }
    const handle = await fs.open(file, 'r')
    try {
      const bytes = Buffer.alloc(Math.min(size, 512 * 1024))
      const { bytesRead } = await handle.read(bytes)
      const sample = bytes.subarray(0, bytesRead)
      const utf16 = sample[0] === 255 && sample[1] === 254
      if (!utf16 && sample.includes(0)) return item
      const text = new TextDecoder(utf16 ? 'utf-16le' : 'utf-8', { fatal: true })
        .decode(sample, { stream: bytesRead < size })
      return { ...item, kind: 'text', text, truncated: size > bytesRead }
    } finally {
      await handle.close()
    }
  } catch {
    return { ...item, message: 'Не удалось прочитать содержимое' }
  }
}

module.exports = { info, preview, openFile }
