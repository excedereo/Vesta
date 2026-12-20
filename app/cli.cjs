const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { promisify } = require('node:util')
const execFile = promisify(require('node:child_process').execFile)

const { pipeline } = require('node:stream/promises')

const target = { x64: 'x86_64', arm64: 'aarch64' }[process.arch] + '-pc-windows-msvc'

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(600000) })
  if (!response.ok) throw Error('GitHub HTTP ' + response.status)
  return response
}

async function downloadPackage(asset, file, emit, request = get) {
  if (
    !/^sha256:[a-f0-9]{64}$/.test(asset?.digest) ||
    !asset.browser_download_url?.startsWith('https://github.com/openai/codex/releases/download/') ||
    !Number.isSafeInteger(asset.size) ||
    asset.size <= 0
  )
    throw Error('Не найден проверяемый выпуск Codex CLI')
  const response = await request(asset.browser_download_url)
  const hash = crypto.createHash('sha256')
  let size = 0,
    progress = 0
  await pipeline(
    response.body,
    async function* (chunks) {
      for await (const chunk of chunks) {
        size += chunk.length
        if (size > asset.size) throw Error('Неверный размер пакета Codex CLI')
        hash.update(chunk)
        const percent = Math.floor((size * 100) / asset.size)
        if (percent !== progress) {
          progress = percent
          emit('install', progress)
        }
        yield chunk
      }
    },
    fs.createWriteStream(file, { flags: 'wx' }),
  )
  if (size !== asset.size || 'sha256:' + hash.digest('hex') !== asset.digest)
    throw Error('Ошибка проверки SHA-256 пакета Codex CLI')
}

async function install(root, emit, request = get) {
  emit('install', 0)
  const release = await (await request('https://api.github.com/repos/openai/codex/releases/latest')).json()
  const asset = release.assets.find((a) => a.name === 'codex-package-' + target + '.tar.gz')
  if (!asset) throw Error('Не найден пакет Codex CLI для Windows ' + process.arch)
  emit('log', 'Загрузка ' + release.tag_name + ' · ' + Math.ceil(asset.size / 1048576) + ' МБ')
  const bin = path.resolve(root, 'bin')
  await fs.promises.mkdir(bin, { recursive: true })
  const dir = await fs.promises.mkdtemp(path.join(bin, 'codex-'))
  const archive = path.join(dir, 'package.tar.gz')
  try {
    await downloadPackage(asset, archive, emit, request)
    emit('log', 'Проверка SHA-256 пройдена')
    emit('install', 'unpack')
    const tar = path.join(process.env.SystemRoot, 'System32', 'tar.exe')
    if (!fs.existsSync(tar)) throw Error('Для распаковки Codex CLI требуется системный tar.exe')
    await execFile(tar, ['-xzf', archive, '-C', dir], { windowsHide: true, timeout: 180000 })
    await fs.promises.unlink(archive)
    const manifest = JSON.parse(await fs.promises.readFile(path.join(dir, 'codex-package.json'), 'utf8'))
    if (manifest.target !== target || manifest.entrypoint !== 'bin/codex.exe')
      throw Error('Неподдерживаемая версия пакета Codex CLI')
    const result = await probe(path.join(dir, 'bin', 'codex.exe'))
    if (!result) throw Error('Не удалось запустить установленный Codex CLI')
    await fs.promises.writeFile(path.join(root, 'cli-path.txt'), result.bin)
    return result
  } catch (e) {
    if (path.dirname(dir) === bin && path.basename(dir).startsWith('codex-'))
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {})
    throw e
  }
}

const opts = { windowsHide: true, timeout: 9000 }
async function probe(bin) {
  if (!bin || !fs.existsSync(bin)) return
  try {
    const { stdout } = await execFile(bin, ['--version'], opts)
    if (stdout.startsWith('codex-cli')) return { bin, version: stdout.trim() }
  } catch {}
}
async function findCli(root, exe, emit) {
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
  return install(root, emit)
}

module.exports = { findCli, install }
