// Run with Electron from the repository root to regenerate the Orbit taskbar sprite.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const { orbitMark } = require('./app/orbit-mark.js')

async function render(markUrl, badgesUrl) {
  const logo = new Image()
  const badges = new Image()
  logo.src = markUrl
  badges.src = badgesUrl
  await Promise.all([logo.decode(), badges.decode()])
  const canvas = document.createElement('canvas')
  canvas.width = badges.width
  canvas.height = badges.height
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const size = canvas.height
  for (let i = 0; i < canvas.width / size; i++) {
    const x = i * size
    ctx.drawImage(logo, x, 0, size, size)
    if (!i) continue

    // Only copy the counter from Vesta. The final 9+ badge is a capsule.
    const width = i === 10 ? 164 : 116
    const left = x + size - width
    // Hide the isolated tips that would peek over the badge.
    ctx.clearRect(x + 224, 0, 32, 46)
    if (i === 10) ctx.clearRect(x + 90, 0, 64, 68)
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(left, 2, width, 116, 58)
    ctx.fillStyle = '#24242c'
    ctx.fill()
    ctx.beginPath()
    ctx.roundRect(left + 1, 3, width - 2, 114, 57)
    ctx.clip()
    ctx.drawImage(badges, 0, 0)
    ctx.restore()
  }
  return canvas.toDataURL()
}

app.whenReady().then(async () => {
  const dir = path.join(__dirname, 'app')
  const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8')
  const [gradient] = page.match(/<linearGradient id="iris"[\s\S]+?<\/linearGradient>/)
  const mark = orbitMark('icon', true)
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" ')
    .replace('<defs>', '<defs>' + gradient)
  const logo = 'data:image/svg+xml;base64,' + Buffer.from(mark).toString('base64')
  const badges = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, 'icons.png')).toString('base64')
  const win = new BrowserWindow({ show: false })
  await win.loadURL('about:blank')
  const sprite = await win.webContents.executeJavaScript(`(${render})('${logo}', '${badges}')`)
  fs.writeFileSync(path.join(dir, 'orbit-icons.png'), Buffer.from(sprite.split(',')[1], 'base64'))
  app.quit()
}).catch(error => {
  console.error(error)
  app.exit(1)
})
