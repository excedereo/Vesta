const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

const nameKey = name => name.normalize('NFKC').toUpperCase()
function validName(name) {
  const key = nameKey(name)
  return name === name.trim() && !!name &&
    !/[<>:"/\\|?*\x00-\x1f]/.test(key) && !/[. ]$/.test(key) &&
    !/^(?:CON|PRN|AUX|NUL|COM[0-9]|LPT[0-9])(?:\.|$)/.test(key.split('.')[0].trim())
}

const memoryEntry = mode => mode === 'file' ? 'Memory.md' : 'Memory'
const maxMemory = 4 * 1024 * 1024
function memoryTree(source, mode) {
  const files = [], folders = []
  let bytes = 0, entries = 0
  function visit(full, relative, directory) {
    if (++entries > 10000) throw Error('В источнике памяти больше 10 000 файлов и папок')
    const info = fs.lstatSync(full)
    if (directory && info.isDirectory()) {
      if (relative) folders.push(relative)
      for (const entry of fs.readdirSync(full, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
        visit(path.join(full, entry.name), path.join(relative, entry.name), entry.isDirectory())
      }
    } else if (!directory && info.isFile()) {
      if (bytes + info.size > maxMemory) throw Error('Память превышает 4 МБ')
      const buffer = fs.readFileSync(full)
      bytes += buffer.length
      if (bytes > maxMemory) throw Error('Память превышает 4 МБ')
      const prefix = buffer.length >= 2 ? buffer.readUInt16BE(0) : 0
      const encoding = prefix === 0xfffe ? 'utf-16le' : prefix === 0xfeff ? 'utf-16be' : 'utf-8'
      let text
      try {
        text = new TextDecoder(encoding, { fatal: true }).decode(buffer)
        if (text.includes('\0')) throw Error()
      } catch {
        throw Error('Память должна быть текстом UTF-8 или UTF-16: ' + (relative || path.basename(full)))
      }
      files.push({ relative, text, buffer })
    } else throw Error('Источник памяти содержит ссылку или неподдерживаемый объект: ' + (relative || path.basename(full)))
  }
  visit(source, '', mode === 'folder')
  return { files, folders }
}

class Profiles {
  constructor(orbit) {
    this.orbit = orbit
    this.root = path.join(orbit, 'agents')
  }
  folder(name) { return path.join(this.root, name) }
  checkedFolder(name) {
    if (!validName(name)) throw Error('Имя должно подходить для папки Windows')
    const folder = this.folder(name)
    for (const dir of [this.root, folder]) {
      const info = fs.lstatSync(dir, { throwIfNoEntry: false })
      if (info && !info.isDirectory()) throw Error('Каталог агента недоступен')
    }
    return folder
  }
  avatar(name) {
    if (!validName(name)) return ''
    try {
      const file = path.join(this.checkedFolder(name), 'Avatar.png')
      const info = fs.lstatSync(file)
      if (!info.isFile() || info.size > 256000) return ''
      return 'data:image/png;base64,' + fs.readFileSync(file).toString('base64')
    } catch { return '' }
  }
  read(agent) {
    if (!agent.memory_mode) return ''
    const source = path.join(this.checkedFolder(agent.name), memoryEntry(agent.memory_mode))
    if (!fs.existsSync(source)) throw Error('Источник памяти перемещён или удалён: ' + source)
    const { files } = memoryTree(source, agent.memory_mode)
    return files.map(({ relative, text }) => relative ? '### ' + relative.split(path.sep).join('/') + '\n' + text : text)
      .join('\n\n')
  }
  save(previous, name, mode, selection, avatar, commit) {
    const target = this.checkedFolder(name)
    // An older invalid name was never used as a path by Orbit.
    const before = previous && validName(previous.name) && this.checkedFolder(previous.name)
    if (before === target && !selection && avatar === undefined &&
        fs.existsSync(mode === 'folder' ? path.join(target, 'Memory') : target)) return commit()
    const old = before && fs.existsSync(before)
     const rename = old && before !== target
    const sameDirectory = rename && fs.existsSync(target) &&
      fs.realpathSync.native(before) === fs.realpathSync.native(target)
    if (rename && fs.existsSync(target) && !sameDirectory) throw Error('Каталог с таким именем уже существует')

    let imported, picture
    if (selection) {
      const source = fs.realpathSync.native(selection.source)
      const relative = path.relative(source, this.root)
      if (mode === 'folder' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
        throw Error('Выбери папку, которая не содержит каталог профилей Orbit')
      imported = memoryTree(source, mode)
    }
    if (avatar) {
      if (typeof avatar !== 'string' || avatar.length > 342000 ||
          !/^data:image\/png;base64,[a-z0-9+/]+={0,2}$/i.test(avatar)) throw Error('Некорректная аватарка')
      picture = Buffer.from(avatar.slice(22), 'base64')
      if (picture.length < 24 || !picture.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
        throw Error('Некорректная аватарка')
    }

    fs.mkdirSync(this.root, { recursive: true })
    const staging = fs.mkdtempSync(path.join(this.root, '.profile-'))
    const undo = []
    function move(from, to) {
      fs.renameSync(from, to)
      undo.push(() => fs.renameSync(to, from))
    }
    function mkdir(folder) {
      fs.mkdirSync(folder)
      undo.push(() => fs.rmdirSync(folder))
    }
    function replace(entry, write) {
      const next = path.join(staging, 'next-' + entry)
      const live = path.join(target, entry)
      if (write) write(next)
      if (fs.existsSync(live)) move(live, path.join(staging, 'old-' + entry))
      if (write) move(next, live)
    }
    let cleanUp = true
    try {
      if (rename) {
        const original = path.join(staging, 'original')
        move(before, original)
        move(original, target)
      } else if (!fs.existsSync(target)) mkdir(target)

      if (imported) replace(memoryEntry(mode), next => {
        if (mode === 'file') fs.writeFileSync(next, imported.files[0].buffer)
        else {
          fs.mkdirSync(next)
          for (const folder of imported.folders) fs.mkdirSync(path.join(next, folder))
          for (const file of imported.files) fs.writeFileSync(path.join(next, file.relative), file.buffer)
        }
      })
      const folder = path.join(target, 'Memory')
      if (mode === 'folder' && !fs.existsSync(folder)) mkdir(folder)
      if (avatar !== undefined) replace('Avatar.png', picture && (next => fs.writeFileSync(next, picture)))
      commit()
    } catch (error) {
      cleanUp = false
      for (const revert of undo.reverse()) revert()
      cleanUp = true
      throw error
    } finally {
      if (cleanUp) fs.rmSync(staging, { recursive: true, force: true, maxRetries: 3 })
    }
  }
  archive(name) {
    if (!validName(name)) return () => {}
    const folder = this.checkedFolder(name)
    if (!fs.existsSync(folder)) return () => {}
    const archive = path.join(this.orbit, 'archived-agents')
    fs.mkdirSync(archive, { recursive: true })
    const saved = path.join(archive, name + '-' + randomUUID())
    fs.renameSync(folder, saved)
    return () => fs.renameSync(saved, folder)
  }
}

module.exports = { Profiles, validName, nameKey }
