// Exercise the real NSIS downloader against this build without launching the installer.
const { app } = require('electron')
const assert = require('node:assert/strict')
const http = require('node:http')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createRequire } = require('node:module')
const { version } = require('./app/package.json')
const dist = path.join(__dirname, 'dist')
const fromApp = createRequire(path.join(dist, 'win-unpacked/resources/app.asar/package.json'))
const { Updates } = fromApp('./updates.cjs')
const { NsisUpdater } = fromApp('electron-updater')
const installer = 'Vesta-Setup-' + version + '.exe'
const config = path.join(dist, 'win-unpacked/resources/app-update.yml')
const cache = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'vesta-update-'))
let damaged = true
const server = http.createServer((req, res) => {
  const name = new URL(req.url, 'http://127.0.0.1').pathname.slice(1)
  if (name !== 'latest.yml' && name !== installer) return res.writeHead(404).end()
  if (name === installer && damaged) return res.end('incomplete')
  const file = path.join(dist, name)
  res.setHeader('Content-Length', fs.statSync(file).size)
  fs.createReadStream(file).pipe(res)
})
async function verify() {
  await app.whenReady()
  const feed = fs.readFileSync(config, 'utf8')
  assert.equal(fromApp('./package.json').version, version)
  for (const setting of ['owner: excedereo', 'repo: Vesta', 'provider: github'])
    assert.ok(feed.includes(setting))
  assert.ok(fs.statSync(path.join(dist, installer + '.blockmap')).size)
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  app.getVersion = () => '0.0.0'
  const updater = new NsisUpdater()
  updater.logger = null
  // Keep the staging ID and downloaded installer isolated from any existing installation.
  Object.defineProperties(updater.app, {
    baseCachePath: { value: cache.path },
    userDataPath: { value: cache.path },
  })
  updater.app.onQuit = () => {}
  updater.doInstall = () => {
    throw Error('Unexpected installation')
  }
  updater.forceDevUpdateConfig = true
  updater.disableDifferentialDownload = true
  updater.updateConfigPath = config
  updater.setFeedURL({ provider: 'generic', url: 'http://127.0.0.1:' + server.address().port })
  const states = new Set()
  const updates = new Updates(
    () => updater,
    (event, state) => {
      if (event === 'update') states.add(state.phase)
    },
    () => true,
  )
  let failure
  updater.once('error', (e) => {
    failure = e.code
  })
  await updates.check()
  assert.equal(failure, 'ERR_CHECKSUM_MISMATCH')
  assert.equal(updates.state.phase, 'idle')
  assert.throws(() => updates.install(), /не готово/)
  damaged = false
  states.clear()
  await updates.check(true)
  assert.equal(updates.state.version, version)
  assert.deepEqual([...states], ['checking', 'downloading', 'ready'])
  assert.throws(() => updates.install(), /задач/)
  const hash = crypto.createHash('sha512')
  for await (const chunk of fs.createReadStream(updater.installerPath)) hash.update(chunk)
  assert.ok(
    fs.readFileSync(path.join(dist, 'latest.yml'), 'utf8').includes('sha512: ' + hash.digest('base64')),
  )
  console.log(
    'PASS packaged updater, corrupt file rejection, retry, NSIS download, SHA-512 and restart guard for Vesta ' +
      version,
  )
}
verify()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => {
    server.close()
    cache.remove()
    app.exit(process.exitCode || 0)
  })
