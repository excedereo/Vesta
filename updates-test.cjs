const { EventEmitter } = require('node:events')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Updates } = require('./app/updates.cjs')

function fixture() {
  const events = []
  const updater = new EventEmitter()
  let busy = false
  const updates = new Updates(
    () => updater,
    (key, data) => events.push([key, data]),
    () => busy,
  )
  return { updater, updates, events, setBusy: (value) => (busy = value) }
}

test('source builds do not load an updater or attempt an install', async () => {
  const events = []
  const updates = new Updates(null, (type) => events.push(type))
  updates.schedule()
  await updates.check()
  assert.deepEqual(events, [])
  await updates.check(true)
  assert.deepEqual(events, ['updateNotice'])
  assert.throws(() => updates.install())
})

test('one stable download, no restart while another chat is active', async () => {
  const { updater, updates, events, setBusy } = fixture()
  const download = Promise.withResolvers()
  let checks = 0,
    installs = 0
  updater.checkForUpdates = async () => {
    checks++
    updater.emit('update-available', { version: '0.2.0' })
    return { isUpdateAvailable: true, downloadPromise: download.promise }
  }
  updater.quitAndInstall = (...args) => {
    assert.deepEqual(args, [true, true])
    installs++
  }
  const check = updates.check()
  await updates.check(true)
  assert.equal(updater.autoDownload, true)
  assert.equal(updater.allowPrerelease, false)
  assert.equal(updater.allowDowngrade, false)
  assert.equal(updater.autoInstallOnAppQuit, true)
  updater.emit('download-progress', { percent: 45.8 })
  assert.deepEqual(updates.state, { phase: 'downloading', version: '0.2.0', percent: 45 })
  assert.throws(() => updates.install())
  updater.emit('update-downloaded', { version: '0.2.0' })
  download.resolve([])
  await check
  await updates.check()
  await updates.check(true)
  assert.equal(checks, 1)
  assert.deepEqual(events.at(-1), ['installPrompt', '0.2.0'])
  assert.equal(updates.state.phase, 'ready')
  setBusy(true)
  assert.throws(() => updates.install(), /задач/)
  assert.equal(installs, 0)
  setBusy(false)
  updates.install()
  assert.equal(installs, 1)
  assert.throws(() => updates.install())
  updater.emit('error', Error('Installer missing'))
  assert.equal(updates.state.phase, 'idle')
  assert.equal(events.at(-1)[0], 'updateNotice')
})

test('network failures are quiet in the background and manual checks can retry', async (t) => {
  const { updater, updates, events } = fixture()
  t.mock.method(console, 'warn', () => {})
  updater.checkForUpdates = async () => {
    updater.emit('error', Error('offline'))
    throw Error('offline')
  }
  await updates.check()
  assert.equal(updates.state.phase, 'idle')
  assert.equal(
    events.some(([k]) => k === 'updateNotice'),
    false,
  )
  updater.checkForUpdates = async () => {
    updater.emit('update-available', { version: '0.2.0' })
    return { isUpdateAvailable: true, downloadPromise: Promise.reject(Error('incomplete')) }
  }
  await updates.check(true)
  assert.equal(updates.state.phase, 'idle')
  assert.match(events.find(([key]) => key === 'updateNotice')[1], /Не удалось/)
  updater.checkForUpdates = async () => ({ isUpdateAvailable: false })
  await updates.check(true)
  assert.ok(events.some(([key, data]) => key === 'updateNotice' && data.includes('последняя версия')))
  assert.equal(updater.listenerCount('download-progress'), 1)
})
