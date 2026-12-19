const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises'),
  os = require('node:os'),
  path = require('node:path')
const { catalog, effectiveWindow, prepareWindow } = require('./app/context.cjs')
test('Window from CLI metadata, no assumed percentage', () => {
  assert.equal(effectiveWindow({ context_window: 272000, effective_context_window_percent: 95 }), 258400)
  assert.equal(effectiveWindow({ context_window: 500000, effective_context_window_percent: 95 }), 475000)
  assert.equal(
    effectiveWindow({ context_window: 500000, effective_context_window_percent: 95 }, 400000),
    380000,
  )
  assert.equal(effectiveWindow({ context_window: 500000 }), null)
})
test('New model without a hardcoded name, missing and refreshed cache', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'vesta-catalog-'))
  const file = path.join(home, 'models_cache.json')
  const server = {
    home,
    call: async (op) =>
      op === 'model/list'
        ? { data: [{ model: 'future-test', supportedReasoningEfforts: [] }] }
        : { config: {} },
  }
  const read = async () => (await catalog(server))[0].window
  try {
    assert.equal(await read(), null)
    await fs.writeFile(
      file,
      JSON.stringify({
        models: [{ slug: 'future-test', context_window: 800000, effective_context_window_percent: 92 }],
      }),
    )
    assert.equal(await read(), 736000)
    assert.equal(server.contextModels.get('future-test').extended, null)
    await fs.writeFile(
      file,
      JSON.stringify({
        models: [
          {
            slug: 'future-test',
            context_window: 800000,
            max_context_window: 900000,
            effective_context_window_percent: 92,
          },
        ],
      }),
    )
    assert.equal((await catalog(server))[0].extended, 828000)
    assert.equal(await prepareWindow(server, null, 'future-test', true), 900000)
    await fs.writeFile(file, '{')
    assert.equal(await read(), null)
    await assert.rejects(prepareWindow(server, null, 'future-test', true), /Codex/)
  } finally {
    await fs.unlink(file).catch(() => {})
    await fs.rmdir(home)
  }
})
test('Only detach the thread whose window changes', async () => {
  const calls = []
  const server = {
    contextModels: new Map([['model', { maxTokens: 900000 }]]),
    threadWindows: new Map([
      ['a', null],
      ['b', 900000],
    ]),
    call: async (...args) => calls.push(args),
  }
  assert.equal(await prepareWindow(server, 'a', 'model', false), null)
  assert.equal(await prepareWindow(server, 'b', 'model', true), 900000)
  assert.deepEqual(calls, [])
  assert.equal(await prepareWindow(server, 'b', 'model', false), null)
  assert.deepEqual(calls, [['thread/unsubscribe', { threadId: 'b' }]])
  assert.deepEqual([...server.threadWindows], [['a', null]])
})
