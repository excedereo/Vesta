const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { refresh, normalize, validate } = require('./app/ratings.cjs')
const snapshot = require('./app/ratings.json')

test('Compare only current, repeated measurements with an explicit reasoning effort', () => {
  const base = {
    model_id: 'gpt-6.3-astra',
    harness: 'Codex CLI',
    effort_status: 'first_party',
    n_runs: 3,
    effort: 'medium',
    fixed: 52,
  }
  const claude = {
    ...base,
    model_id: 'claude-sonnet-5-5',
    harness: 'Claude Code',
    effort: 'max',
    fixed: 51.3,
  }
  const data = normalize({
    meta: { updated: '2026-12-18', planted_total: 105 },
    runs: [
      base,
      claude,
      { ...base, n_runs: 1 },
      { ...base, superseded: 'old' },
      { ...base, harness: 'other' },
      { ...base, effort: null },
    ],
  })
  assert.equal(data.rows.length, 2)
  assert.throws(() => validate({ ...data, total: 104 }))
  assert.throws(() => validate({ ...data, rows: [...data.rows, data.rows[0]] }))
  assert.throws(() =>
    validate({ ...data, rows: [...data.rows, { ...data.rows[0], effort: 'low', score: 106 }] }),
  )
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
  await refresh(root, emit, load)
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
