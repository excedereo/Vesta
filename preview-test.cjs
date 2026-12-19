const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { metadata } = require('./app/preview.cjs')

test('Read messages and usage from the same session, including a partial final line', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'vesta-preview-'))
  t.after(() => fs.rm(root, { recursive: true, force: true }))
  const file = path.join(root, 'thread.jsonl')
  const append = (payload) => fs.appendFile(file, JSON.stringify({ type: 'event_msg', payload }) + '\n')
  await append({ type: 'user_message', message: 'legacy' })
  assert.deepEqual((await metadata(file, root, true)).items, [{ user: true, text: 'legacy' }])
  await append({ type: 'task_started', turn_id: 'a' })
  await append({ type: 'item_completed', item: { type: 'UserMessage', content: [{ text: 'current' }] } })
  for (const count of [20, 20, 45])
    await append({
      type: 'token_count',
      info: {
        last_token_usage: { total_tokens: 25 },
        total_token_usage: { total_tokens: count },
        model_context_window: 1000,
      },
    })
  await fs.appendFile(file, '{"type":')
  const data = await metadata(file, root, true)
  assert.deepEqual(data.items, [{ user: true, text: 'current' }])
  assert.deepEqual(data.tokens, { a: 45 })
  assert.deepEqual(data.usage, { used: 25, window: 1000 })
  assert.deepEqual((await metadata(file, root)).items, [])
  const nested = path.join(root, 'nested')
  await fs.mkdir(nested)
  assert.deepEqual(await metadata(file, nested, true), { items: [], tokens: {}, usage: null })
})
