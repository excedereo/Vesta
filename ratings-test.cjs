const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { refresh, validate } = require('./app/ratings.cjs')
const snapshot = require('./app/ratings.json')

test('Intelligence Index rejects legacy data, duplicates and invalid scores', () => {
  assert.deepEqual(validate(snapshot), snapshot)
  assert.throws(() => validate({ ...snapshot, schema: 1, total: 105 }))
  assert.throws(() => validate({ ...snapshot, metric: 'other' }))
  assert.throws(() => validate({ ...snapshot, rows: [...snapshot.rows, snapshot.rows[0]] }))
  for (const score of [null, -1, 101]) {
    const rows = snapshot.rows.map((r, i) => (i ? r : { ...r, score }))
    assert.throws(() => validate({ ...snapshot, rows }))
  }
})
test('Cache works offline, skips redundant downloads and refuses invalid or older data', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vesta-ratings-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const file = path.join(root, 'model-ratings.json')
  const events = []
  const emit = (key, data) => {
    if (key === 'ratings') events.push(data)
  }
  let calls = 0
  const load = async () => {
    calls++
    return snapshot
  }
  await fs.writeFile(
    file,
    JSON.stringify({ checked: Date.now(), data: { ...snapshot, schema: 1, total: 105 } }),
  )
  await refresh(root, emit, load)
  assert.deepEqual(events[0], snapshot)
  await refresh(root, emit, load)
  assert.equal(calls, 1)
  assert.deepEqual(events.at(-1), snapshot)
  const stale = JSON.stringify({ checked: 0, data: snapshot })
  await fs.writeFile(file, stale)
  for (const fetcher of [
    async () => {
      throw Error('offline')
    },
    async () => ({}),
    async () => ({ ...snapshot, updated: '2020-01-01' }),
  ]) {
    await refresh(root, emit, fetcher)
    assert.equal(await fs.readFile(file, 'utf8'), stale)
  }
  await fs.writeFile(file, '{')
  await refresh(root, emit, load)
  assert.equal(calls, 2)
  assert.deepEqual(events.at(-1), snapshot)
})
