const { BrowserWindow, globalShortcut, screen } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const net = require('node:net')
const readline = require('node:readline')
const { randomUUID } = require('node:crypto')
let owner

function computerConfig(enabled) {
  const config = { plugins: { 'unified-computer-use@openai-bundled': { enabled: false } } }
  if (enabled) config.mcp_servers = {
    vesta_windows: {
      command: process.execPath,
      args: [path.join(__dirname, 'windows-mcp.cjs')],
      env: { ELECTRON_RUN_AS_NODE: '1', VESTA_PIPE: '\\\\.\\pipe\\vesta-' + randomUUID() },
    },
  }
  return config
}

function screenGlow() {
  const windows = new Map()
  function sync() {
    const displays = screen.getAllDisplays()
    for (const [id, win] of windows) {
      if (displays.some(d => d.id === id)) continue
      windows.delete(id)
      if (!win.isDestroyed()) win.destroy()
    }
    for (const { id, bounds } of displays) {
      const current = windows.get(id)
      if (current && !current.isDestroyed()) {
        current.setBounds(bounds)
        continue
      }
      const glow = new BrowserWindow({
        ...bounds, show: false, frame: false, transparent: true, hasShadow: false,
        focusable: false, skipTaskbar: true, resizable: false, movable: false,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
      })
      windows.set(id, glow)
      glow.setIgnoreMouseEvents(true)
      glow.setAlwaysOnTop(true, 'screen-saver')
      glow.setBounds(bounds)
      glow.loadFile(path.join(__dirname, 'desktop-glow.html')).then(() => {
        if (!glow.isDestroyed()) glow.showInactive()
      }).catch(() => { if (!glow.isDestroyed()) glow.destroy() })
    }
  }
  const events = ['display-added', 'display-removed', 'display-metrics-changed']
  for (const event of events) screen.on(event, sync)
  sync()
  return () => {
    for (const event of events) screen.off(event, sync)
    for (const win of windows.values()) if (!win.isDestroyed()) win.destroy()
    windows.clear()
  }
}

async function showStop(stop) {
  const { x, y, width } = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
  const bar = new BrowserWindow({
    x: Math.round(x + width / 2 - 196), y: y + 4, width: 392, height: 62,
    frame: false, resizable: false, alwaysOnTop: true, skipTaskbar: true,
    show: false, focusable: false, transparent: true, hasShadow: false,
    webPreferences: {
      sandbox: true, nodeIntegration: false, contextIsolation: true,
      preload: path.join(__dirname, 'desktop.js'),
    },
  })
  let closed = false
  let removeGlow
  const cancel = () => { if (!closed) stop() }
  const hotkey = ['Escape', 'Ctrl+Alt+F12'].find(key => globalShortcut.register(key, cancel))
  bar.webContents.ipc.once('desktop-stop', cancel)
  bar.webContents.on('render-process-gone', cancel)
  bar.on('closed', cancel)
  const hide = () => {
    if (closed) return
    closed = true
    if (hotkey) globalShortcut.unregister(hotkey)
    removeGlow?.()
    if (!bar.isDestroyed()) bar.destroy()
  }
  try {
    await bar.loadFile(path.join(__dirname, 'desktop.html'), { query: { key: hotkey || '' } })
    const size = await bar.webContents.executeJavaScript('document.fonts.ready.then(() => document.querySelector("main").offsetWidth + 20)')
    bar.setBounds({ x: Math.round(x + (width - size) / 2), width: size })
    removeGlow = screenGlow()
    bar.setAlwaysOnTop(true, 'screen-saver', 1)
    bar.showInactive()
    return hide
  } catch (e) { hide(); throw e }
}

function listen(job, pipe, interrupt) {
  let worker, hide, pending, timer, inspected, stopped = false
  const sockets = new Set()
  function release() {
    clearTimeout(timer)
    inspected = null
    if (owner === job) owner = null
    hide?.()
    hide = null
    pending?.({error:'Desktop stopped'})
    const child = worker
    worker = null
    if (child) {
      child.stdin.end()
      setTimeout(() => { if (child.exitCode == null) child.kill() }, 350).unref()
    }
  }
  function stop() {
    if (stopped) return
    stopped = true
    server.close()
    release()
    for (const socket of sockets) socket.destroy()
  }
  async function launch() {
    owner = job
    hide = await showStop(() => {
      if (stopped) return
      stop()
      interrupt()
    })
    if (stopped) return release()
    const script = path.join(__dirname.replace(/app\.asar$/, 'app.asar.unpacked'),'windows.ps1')
    const child = worker = spawn(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),
      ['-NoProfile','-NonInteractive','-STA','-File',script], {windowsHide:true,stdio:['pipe','pipe','ignore']})
    const failed = () => { if (child === worker) release() }
    child.on('error',failed)
    child.on('exit',failed)
    child.stdin.on('error',failed)
    readline.createInterface({input:child.stdout}).on('line', line => {
      if (worker !== child || !pending) return
      try { pending(JSON.parse(line)) } catch { failed() }
    })
  }
  const server = net.createServer(socket => {
    sockets.add(socket)
    socket.on('close', () => sockets.delete(socket))
    socket.on('error', () => {})
    socket.setTimeout(18000, () => socket.destroy())
    const reply = result => socket.end(JSON.stringify(result))
    readline.createInterface({input:socket}).once('line', async line => {
      if (stopped || pending || (owner && owner !== job)) return reply({error:'Desktop busy'})
      try {
        const args = JSON.parse(line)
        if (args.action === 'key' && args.key === 'Escape')
          return reply({error:'Escape is reserved for user interruption. Click the close or cancel control instead.'})
        if (args.action === 'finish') {
          release()
          job.send('desktopEnd')
          return reply({ok:true})
        }
        const batch = args.action === 'clicks'
        const capture = args.snapshot === true && ['click','double','clicks'].includes(args.action)
        if (batch) {
          if (!inspected || inspected.window !== args.window) return reply({error:'Inspect this window first'})
          if (!Array.isArray(args.points) || args.points.length < 2 || args.points.length > 12 ||
              args.points.some(p => !Number.isInteger(p?.x) || !Number.isInteger(p?.y) ||
                p.x < 0 || p.y < 0 || p.x >= inspected.width || p.y >= inspected.height))
            return reply({error:'Expected 2-12 points inside the inspected window'})
        }
        if (args.action === 'inspect') inspected = null
        let completed = 0, capturing = false
        const send = () => {
          if (stopped || socket.destroyed || !worker) return release()
          const command = capturing ? {action:'snapshot', window:args.window}
            : batch ? {action:'click', window:args.window, requireFocus:true,
              x:args.points[completed].x, y:args.points[completed].y}
            : args
          worker.stdin.write(JSON.stringify(command) + '\n')
        }
        // Keep only one action in flight so Esc can discard the rest of the batch.
        pending = result => {
          if (!result.error && !capturing) {
            if (args.action === 'inspect')
              inspected = {window:args.window, width:result.width, height:result.height}
            if (batch || capture) completed++
            if (batch && completed < args.points.length) return send()
            if (capture) {
              capturing = true
              return send()
            }
          }
          pending = null
          clearTimeout(timer)
          if (batch || capture) result.completed = completed
          if (capturing && result.error) result.error = 'Clicks sent. Snapshot unavailable: ' + result.error
          reply(result)
        }
        if (!worker) await launch()
        if (stopped) return
        timer = setTimeout(release,15000)
        send()
      } catch {
        release()
        if (!socket.writableEnded) reply({error:'Cannot start desktop'})
      }
    })
  })
  server.on('error',stop)
  server.listen(pipe)
  return stop
}
module.exports = {computerConfig, listen}
