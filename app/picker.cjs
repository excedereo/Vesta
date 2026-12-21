const { app, BrowserWindow } = require('electron')
const fs = require('node:fs/promises')
const path = require('node:path')
const recent = new Map()

module.exports = async function pick(parent, options) {
  const multiple = options.properties.includes('multiSelections')
  const folder = options.properties.includes('openDirectory')
  const allowed = options.filters?.[0].extensions || []
  const title = options.title || 'Прикрепить файлы'
  const shortcuts = {
    Домой: app.getPath('home'),
    'Рабочий стол': app.getPath('desktop'),
    Документы: app.getPath('documents'),
    Загрузки: app.getPath('downloads'),
    Изображения: app.getPath('pictures'),
  }
  let dir =
    recent.get(title) ||
    (folder || options.filters?.[0].extensions.includes('json') ? shortcuts.Документы : options.title ? shortcuts.Изображения : shortcuts.Загрузки)
  const w = new BrowserWindow({
    parent,
    modal: true,
    show: false,
    width: 690,
    height: 480,
    minWidth: 540,
    minHeight: 360,
    frame: false,
    backgroundColor: '#212121',
    webPreferences: {
      preload: path.join(__dirname, 'picker-preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  w.webContents.on('will-navigate', (e) => e.preventDefault())
  let selected = [],
    entries = [],
    revision = 0
  const result = new Promise((resolve) =>
    w.once('closed', () => resolve({ filePaths: selected, canceled: !selected.length })),
  )
  w.webContents.ipc.handle('browse', async (_, target) => {
    const seq = ++revision
    const next = path.resolve(dir, target || '.')
    if (process.platform === 'win32' && !/^[a-z]:/i.test(next)) throw Error('Выбери локальную папку')
    const list = await fs.readdir(next, { withFileTypes: true })
    if (seq !== revision) return
    entries = list
      .filter(
        (f) =>
          f.isDirectory() ||
          (!folder &&
            f.isFile() &&
            (!allowed.length || allowed.includes(path.extname(f.name).slice(1).toLowerCase()))),
      )
      .map((f) => ({ name: f.name, folder: f.isDirectory() }))
      .sort(
        (a, b) =>
          Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name, 'ru', { numeric: true }),
      )
    dir = next
    return { dir, entries, shortcuts, folder, multiple, title, seq }
  })
  w.webContents.ipc.on('choose', (_, seq, indices) => {
    if (seq !== revision || !Array.isArray(indices)) return
    const files = indices.map((i) => entries[i]).filter((f) => f && !f.folder)
    if (!folder && (!files.length || (!multiple && files.length !== 1))) return
    selected = folder ? [dir] : files.map((f) => path.join(dir, f.name))
    recent.set(title, dir)
    w.close()
  })
  parent.webContents.once('did-start-loading', close)
  function close() {
    if (!w.isDestroyed()) w.close()
  }
  try {
    await w.loadFile(path.join(__dirname, 'picker.html'))
    if (!w.isDestroyed()) w.show()
    return await result
  } finally {
    parent.webContents.off('did-start-loading', close)
    close()
  }
}
