const fs = require('node:fs')

function restoreWindow(file, screen) {
  let saved
  try {
    saved = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch {}
  const valid =
    saved &&
    ['x', 'y', 'width', 'height'].every(
      (key) => Number.isInteger(saved[key]) && Math.abs(saved[key]) < 1000000,
    ) &&
    saved.width > 0 &&
    saved.height > 0
  const display = valid ? screen.getDisplayMatching(saved) : screen.getPrimaryDisplay()
  const area = display.workArea
  const minWidth = Math.min(770, area.width - 32)
  const minHeight = Math.min(540, area.height - 32)
  const clamp = (n, min, max) => Math.min(max, Math.max(min, n))
  const width = valid ? clamp(saved.width, minWidth, area.width) : Math.min(1430, area.width - 32)
  const height = valid ? clamp(saved.height, minHeight, area.height) : Math.min(925, area.height - 32)
  const visible =
    valid &&
    saved.x < area.x + area.width &&
    saved.x + saved.width > area.x &&
    saved.y < area.y + area.height &&
    saved.y + saved.height > area.y
  const x = visible
    ? clamp(saved.x, area.x, area.x + area.width - width)
    : area.x + Math.floor((area.width - width) / 2)
  const y = visible
    ? clamp(saved.y, area.y, area.y + area.height - height)
    : area.y + Math.floor((area.height - height) / 2)
  return {
    bounds: { x, y, width, height, minWidth, minHeight },
    maximized: !!valid && saved.maximized === true,
  }
}

function rememberWindow(win, file) {
  let maximized = win.isMaximized()
  win.on('maximize', () => {
    maximized = true
  })
  win.on('unmaximize', () => {
    maximized = false
  })
  win.on('close', () => {
    try {
      const state = { ...win.getNormalBounds(), maximized: win.isMinimized() ? maximized : win.isMaximized() }
      fs.writeFileSync(file + '.tmp', JSON.stringify(state))
      fs.renameSync(file + '.tmp', file)
    } catch (error) {
      console.warn('Could not save window state', error.message)
    }
  })
}

module.exports = { restoreWindow, rememberWindow }
