const assert = require('node:assert/strict')
const { test } = require('node:test')
const { Server, history } = require('./app/server.cjs'),
  path = require('path'),
  fs = require('fs')
const http = require('http').createServer((req, res) => {
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const item = {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text: 'LOCAL_REPLY' }],
  }
  for (const m of [
    { type: 'response.created', response: { id: 'r1' } },
    { type: 'response.output_item.added', item: { ...item, content: [] } },
    { type: 'response.output_text.delta', delta: 'LOCAL_REPLY' },
    { type: 'response.output_item.done', item },
    { type: 'response.completed', response: { id: 'r1', output: [item] } },
  ])
    res.write('event: ' + m.type + '\ndata: ' + JSON.stringify(m) + '\n\n')
  res.end()
})
test(
  'Continue a shared session from a second profile using a local provider',
  { timeout: 45000 },
  async (t) => {
    const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'vesta-test-'))
    t.after(() => fs.promises.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }))
    await new Promise((resolve) => http.listen(0, '127.0.0.1', resolve))
    t.after(() => http.close())

    fs.mkdirSync(path.join(root, 'shared'))
    for (const key of ['a', 'b']) {
      const dir = path.join(root, key)
      fs.mkdirSync(dir)
      fs.symlinkSync(path.join(root, 'shared'), path.join(dir, 'sessions'), 'junction')
      fs.writeFileSync(
        path.join(dir, 'config.toml'),
        'model_provider="localtest"\nmodel="gpt-5.2"\n[model_providers.localtest]\nname="Test"\nbase_url="http://127.0.0.1:' +
          http.address().port +
          '/v1"\nwire_api="responses"\n',
      )
    }
    let finish
    const done = new Promise((r) => (finish = r))
    const [a, b] = ['a', 'b'].map(
      (k) =>
        new Server('codex', path.join(root, k), (m, p) => {
          if (m === 'turn/completed') finish(p.turn.status)
          if (m === 'error') console.log(p.error.message)
        }),
    )
    try {
      await Promise.all([a.ready, b.ready])
      const { thread: t } = await a.call('thread/start', { sandbox: 'read-only', approvalPolicy: 'never' })
      await a.call('turn/start', { threadId: t.id, input: [{ type: 'text', text: 'HELLO_TEST' }] })
      assert.equal(await done, 'completed')
      await new Promise((r) => {
        a.proc.once('close', r)
        a.close()
      })
      const idx = (await history([b])).index
      const roll = await require('./app/preview.cjs').metadata(
        idx.get(t.id).path,
        path.join(root, 'shared'),
        true,
      )
      assert.ok(roll.items.some((item) => item.text === 'HELLO_TEST'))
      const { thread: u } = await b.call('thread/resume', {
        threadId: t.id,
        sandbox: 'read-only',
        approvalPolicy: 'never',
      })
      const doneB = new Promise((r) => (finish = r))
      await b.call('turn/start', { threadId: u.id, input: [{ type: 'text', text: 'CONTINUE_TEST' }] })
      assert.equal(await doneB, 'completed')
      const data = JSON.stringify(
        await b.call('thread/turns/list', { threadId: u.id, itemsView: 'full', sortDirection: 'asc' }),
      )
      assert.equal(u.id, t.id)
      for (const text of ['HELLO_TEST', 'CONTINUE_TEST', 'LOCAL_REPLY']) assert.ok(data.includes(text))
    } finally {
      await Promise.all(
        [a, b].map((server) =>
          server.dead
            ? null
            : new Promise((resolve) => {
                server.proc.once('close', resolve)
                server.close()
              }),
        ),
      )
    }
  },
)
