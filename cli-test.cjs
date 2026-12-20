const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { install } = require('./app/cli.cjs')

const arch = { x64: 'x86_64', arm64: 'aarch64' }[process.arch]
const name = 'codex-package-' + arch + '-pc-windows-msvc.tar.gz'
const asset = {
  name,
  size: 5,
  digest: 'sha256:' + '0'.repeat(64),
  browser_download_url: 'https://github.com/openai/codex/releases/download/test/' + name,
}

async function fixture(t, changes) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vesta-cli-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const cache = path.join(root, 'cli-path.txt')
  await fs.writeFile(cache, 'previous')
  const events = []
  const downloads = []
  const request = async (url) => {
    if (url.endsWith('/releases/latest'))
      return { json: async () => ({ tag_name: 'test', assets: [{ ...asset, ...changes }] }) }
    downloads.push(url)
    return new Response('12345')
  }
  return {
    downloads,
    events,
    run: () => install(root, (key, value) => events.push([key, value]), request),
    async checkRollback() {
      assert.equal(await fs.readFile(cache, 'utf8'), 'previous')
      assert.deepEqual(await fs.readdir(path.join(root, 'bin')), [])
      assert.ok(!events.some(([, value]) => value === 'unpack'))
    },
  }
}

test('invalid Codex release metadata never starts a download', async (t) => {
  for (const changes of [{ digest: null }, { browser_download_url: 'https://example.org/codex.tar.gz' }]) {
    const f = await fixture(t, changes)
    await assert.rejects(f.run(), /выпуск/)
    assert.equal(f.downloads.length, 0)
    await f.checkRollback()
  }
})
test('invalid download size or digest keeps the cached CLI and discards the partial download', async (t) => {
  for (const size of [4, 5, 6]) {
    const f = await fixture(t, { size })
    await assert.rejects(f.run(), /размер|SHA-256/)
    assert.deepEqual(f.downloads, [asset.browser_download_url])
    await f.checkRollback()
  }
})
