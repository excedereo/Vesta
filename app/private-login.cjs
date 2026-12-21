const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { createServer } = require('node:http')
const { randomUUID } = require('node:crypto')

function loginUrl(value) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.port || url.username || url.password ||
    !['auth.openai.com', 'chatgpt.com', 'auth0.openai.com'].includes(url.hostname))
    throw Error('Неизвестный адрес входа')
  return url.href
}

function browser() {
  const roots = [process.env.ProgramW6432, process.env.ProgramFiles, process.env['ProgramFiles(x86)']]
  for (const [file, flag] of [
    ['Microsoft/Edge/Application/msedge.exe', '--inprivate'],
    ['Google/Chrome/Application/chrome.exe', '--incognito'],
    ['Mozilla Firefox/firefox.exe', '-private-window'],
    ['BraveSoftware/Brave-Browser/Application/brave.exe', '--incognito'],
  ]) {
    for (const root of new Set(roots.filter(Boolean))) {
      const exe = path.join(root, file)
      if (fs.existsSync(exe)) return { exe, flag }
    }
  }
}

function argumentsFor(flag, dir, url) {
  if (flag === '-private-window')
    return ['-no-remote', '-wait-for-browser', '-profile', dir, flag, url]
  return ['--user-data-dir=' + dir, '--no-first-run', '--no-default-browser-check', flag, url]
}

// Keep the OAuth URL out of the browser command line. Only the new private
// profile receives the single-use redirect. Codex owns the OAuth callback.
async function openPrivate(attempt, temp, selected = browser(), launch = spawn) {
  if (!selected) return false
  const target = loginUrl(attempt.url)
  const route = '/' + randomUUID()
  let base, timer, consumed = false
  const redirect = createServer((req, res) => {
    if (consumed || req.method !== 'GET' || req.url !== route || req.headers.host !== base)
      return res.writeHead(404).end()
    consumed = true
    res.writeHead(302, { Location: target, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
      Connection: 'close' }).end()
    stop()
  })
  function stop() {
    consumed = true
    clearTimeout(timer)
    if (redirect.listening) redirect.close()
  }
  attempt.stopRedirect = stop
  try {
    await new Promise((resolve, reject) => {
      redirect.once('error', reject)
      redirect.listen(0, '127.0.0.1', resolve)
    })
    if (consumed) {
      stop()
      return false
    }
    timer = setTimeout(stop, 90000)
    base = '127.0.0.1:' + redirect.address().port
    const dir = fs.mkdtempSync(path.join(temp, 'vesta-login-'))
    const args = argumentsFor(selected.flag, dir, 'http://' + base + route)
    const clean = () => fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {})
    return await new Promise((resolve, reject) => {
      let child
      try {
        child = launch(selected.exe, args, { stdio: 'ignore', windowsHide: false })
      } catch (error) {
        clean()
        return reject(error)
      }
      child.once('close', clean)
      child.once('error', reject)
      child.once('spawn', () => resolve(true))
      child.unref()
    })
  } catch {
    stop()
    return false
  }
}

module.exports = { loginUrl, openPrivate }
