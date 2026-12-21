const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { loginUrl, openPrivate } = require('./app/private-login.cjs')

const url = 'https://auth.openai.com/oauth/authorize?state=fixture'

test('only official HTTPS login links are accepted', () => {
  assert.equal(loginUrl(url), url)
  for (const bad of ['https://auth.openai.com.example.org', 'http://auth.openai.com',
    'https://auth.openai.com:8888', 'https://user@chatgpt.com', 'file:///test'])
    assert.throws(() => loginUrl(bad))
})

test('private browser profiles are independent, with a single-use redirect and cancellation', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vesta-test-'))
  t.after(() => fs.rm(root, { force: true, recursive: true, maxRetries: 3 }))
  const dirs = new Set()
  for (const flag of ['-private-window', '--incognito', '--inprivate']) {
    const attempt = { url }
    const child = new EventEmitter()
    child.unref = () => {}
    let args
    const launched = await openPrivate(attempt, root, { exe: 'browser', flag }, (_, argv) => {
      args = argv
      queueMicrotask(() => child.emit('spawn'))
      return child
    })
    t.after(() => attempt.stopRedirect())
    assert.equal(launched, true)
    assert.ok(args.includes(flag))
    assert.ok(!args.join(' ').includes('fixture'))
    const dir = flag === '-private-window' ? args[args.indexOf('-profile') + 1] : args[0].split('=')[1]
    assert.deepEqual(await fs.readdir(dir), [])
    dirs.add(dir)
    const redirect = args.at(-1)
    if (flag === '--inprivate') attempt.stopRedirect()
    else {
      const options = { redirect: 'manual' }
      const other = await fetch(redirect + 'x', options)
      assert.equal(other.status, 404)
      const result = await fetch(redirect, options)
      assert.equal(result.status, 302)
      assert.equal(result.headers.get('location'), url)
      assert.equal(result.headers.get('cache-control'), 'no-store')
    }
    await assert.rejects(fetch(redirect, { redirect: 'manual' }))
    child.emit('close')
  }
  assert.equal(dirs.size, 3)
  assert.equal(await openPrivate({ url }, root, null), false)
  assert.equal(await openPrivate({ url }, root, { exe: 'test', flag: '--incognito' },
    () => { throw Error('Launch failure') }), false)
})
