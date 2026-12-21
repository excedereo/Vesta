const { BrowserWindow, nativeImage, screen } = require('electron')
const path = require('node:path')
const { restoreWindow, rememberWindow } = require('./window-state.cjs')
const { SessionCache } = require('./session-cache.cjs')

const views = new Map()
const modes = {
  vesta: { sprite: 'icons.png', appId: 'excedereo.Vesta' },
  orbit: { sprite: 'orbit-icons.png', appId: 'excedereo.Vesta.Orbit' },
}
function windowIcon(mode, count) {
  const entry = modes[mode]
  entry.icons ??= nativeImage.createFromPath(path.join(__dirname, entry.sprite))
  const size = entry.icons.getSize().height
  const tile = entry.icons.crop({ x: Math.min(count, 10) * size, y: 0, width: size, height: size })
  // A crop retains the sprite sheet stride. Windows needs tightly packed rows.
  return nativeImage.createFromBuffer(tile.toPNG())
}
function setMode(view, mode) {
  if (!Object.hasOwn(modes, mode)) throw Error('Неизвестный режим')
  if (view.mode === mode) return
  view.mode = mode
  if (process.platform === 'win32') view.win.setAppDetails({ appId: modes[mode].appId })
  view.win.setIcon(windowIcon(mode, view.unread))
}
function senderView(event) {
  const view = views.get(event.sender)
  if (!view || event.senderFrame !== event.sender.mainFrame) throw Error('Доступ запрещён')
  return view
}
function emit(type, data) {
  for (const view of views.values()) view.emit(type, data)
}
function createWindow(root, { countTasks, release }, mode, source) {
  if (mode !== undefined && !Object.hasOwn(modes, mode)) throw Error('Неизвестный режим')
  const file = path.join(root, 'window-state.json')
  const { bounds, maximized } = restoreWindow(file, screen)
  if (source) {
    const rect = source.getNormalBounds()
    const area = screen.getDisplayMatching(rect).workArea
    bounds.width = Math.min(rect.width, area.width)
    bounds.height = Math.min(rect.height, area.height)
    for (const [axis, size] of [['x', 'width'], ['y', 'height']]) {
      const limit = area[axis] + area[size] - bounds[size]
      bounds[axis] = Math.max(area[axis], Math.min(limit, rect[axis] + (rect[axis] + 30 <= limit ? 30 : -30)))
    }
  }
  const win = new BrowserWindow({
    icon: windowIcon(mode || 'vesta', 0),
    show: false,
    titleBarStyle: 'hidden',
    titleBarOverlay: { height: 36, color: '#181818', symbolColor: '#e7e7e7' },
    ...bounds,
    backgroundColor: '#181818',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: mode ? ['--vesta-mode=' + mode] : [],
    },
  })
  const contents = win.webContents
  const view = {
    win, unread: 0, sessions: new SessionCache(),
    notifyReply() {
      if (!win.isDestroyed() && !win.isFocused()) view.setUnread(view.unread + 1)
    },
    emit(type, data) {
      if (!contents.isDestroyed()) contents.send('event', type, data)
    },
    setUnread(count) {
      if (view.unread === count || win.isDestroyed()) return
      view.unread = count
      win.setIcon(windowIcon(view.mode, count))
    },
  }
  views.set(contents, view)
  setMode(view, mode || 'vesta')
  if (!source) rememberWindow(win, file)
  win.on('close', event => {
    const count = countTasks(view)
    if (view.closing || !count || contents.isCrashed()) return
    event.preventDefault()
    view.emit('confirmClose', count)
  })
  win.on('focus', () => view.setUnread(0))
  contents.on('did-start-loading', () => release(view))
  win.on('closed', () => {
    clearTimeout(deadline)
    view.closed = true
    views.delete(contents)
    release(view)
  })
  win.removeMenu()
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
  contents.on('will-navigate', e => e.preventDefault())
  let settled = false
  function failed() {
    if (settled || win.isDestroyed()) return
    settled = true
    clearTimeout(deadline)
    win.loadFile(path.join(__dirname, 'recovery.html')).then(
      () => win.show(),
      () => win.close(),
    )
  }
  const deadline = setTimeout(failed, 12000)
  win.once('ready-to-show', () => {
    if (settled) return
    settled = true
    clearTimeout(deadline)
    if (!source && maximized) win.maximize()
    win.show()
  })
  win.loadFile(path.join(__dirname, 'index.html')).catch(failed)
}
module.exports = { createWindow, views, senderView, setMode, emit }
