const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { promisify } = require('node:util')
const execFile = promisify(require('node:child_process').execFile)

async function install(root, emit) {
  emit('install')
  const name = 'codex-' + { x64: 'x86_64', arm64: 'aarch64' }[process.arch] + '-pc-windows-msvc.exe'
  const get = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(180000) })
    if (!r.ok) throw Error('GitHub HTTP ' + r.status)
    return r
  }
  const release = await (await get('https://api.github.com/repos/openai/codex/releases/latest')).json()
  const asset = release.assets.find((a) => a.name === name)
  if (!asset?.digest || !asset.browser_download_url.startsWith('https://github.com/openai/codex/releases/'))
    throw Error('Не найден проверяемый выпуск Codex CLI')
  emit('log', 'Загрузка ' + release.tag_name + ' · ' + Math.ceil(asset.size / 1048576) + ' МБ')
  const bytes = Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer())
  if ('sha256:' + crypto.createHash('sha256').update(bytes).digest('hex') !== asset.digest)
    throw Error('Ошибка проверки SHA-256')
  const dest = path.join(root, 'bin', 'codex.exe')
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest + '.tmp', bytes)
  fs.renameSync(dest + '.tmp', dest)
  return dest
}
async function findCli(root, exe, emit) {
  const opts = { windowsHide: true, timeout: 9000 }
  const cache = path.join(root, 'cli-path.txt')
  const local = path.join(root, 'bin', 'codex.exe')
  const candidates = new Set([exe, local])
  try {
    const cached = fs.readFileSync(cache, 'utf8').trim()
    if (path.isAbsolute(cached) && path.basename(cached).toLowerCase() === 'codex.exe') candidates.add(cached)
  } catch {}
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    const folder = dir.replace(/^"|"$/g, '')
    if (path.isAbsolute(folder)) candidates.add(path.join(folder, 'codex.exe'))
  }
  async function probe(bin) {
    if (!bin || !fs.existsSync(bin)) return
    try {
      const { stdout } = await execFile(bin, ['--version'], opts)
      if (stdout.startsWith('codex-cli')) return { bin, version: stdout.trim() }
    } catch {}
  }
  for (const bin of candidates) {
    const found = await probe(bin)
    if (found) return found
  }
  try {
    const r = await execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', '(Get-AppxPackage OpenAI.Codex).InstallLocation'],
      opts,
    )
    if (r.stdout.trim()) {
      const found = await probe(path.join(r.stdout.trim(), 'app', 'resources', 'codex.exe'))
      if (found) {
        try {
          fs.writeFileSync(cache, found.bin)
        } catch {}
        return found
      }
    }
  } catch {}
  emit('log', 'Codex CLI не найден')
  const installed = await probe(await install(root, emit))
  if (!installed) throw Error('Не удалось запустить установленный Codex CLI')
  return installed
}

module.exports = { findCli }
