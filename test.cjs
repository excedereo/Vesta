const assert = require('node:assert/strict')
const { test } = require('node:test')
const { sharedIndex, sharedPage, refineTitles } = require('./app/shared-history.cjs')
const { Server, history } = require('./app/server.cjs'),
  path = require('path'),
  fs = require('fs')
const requestStarted = Promise.withResolvers()
const allowReply = Promise.withResolvers()
const http = require('http').createServer(async (req, res) => {
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end()
  requestStarted.resolve()
  await allowReply.promise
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
    {
      type: 'response.completed',
      response: {
        id: 'r1',
        output: [item],
        usage: { input_tokens: 1000, output_tokens: 12, total_tokens: 1012 },
      },
    },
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
    let compactions = 0
    let finish
    const done = new Promise((r) => (finish = r))
    const [a, b] = ['a', 'b'].map(
      (k) =>
        new Server('codex', path.join(root, k), (m, p) => {
          if (m === 'item/completed' && p.item.type === 'contextCompaction') compactions++
          if (m === 'turn/completed') finish(p.turn.status)
          if (m === 'error') console.log(p.error.message)
        }),
    )
    try {
      await Promise.all([a.ready, b.ready])
      const { thread: t } = await a.call('thread/start', { sandbox: 'read-only', approvalPolicy: 'never' })
      const { turn } = await a.call('turn/start', {
        threadId: t.id,
        input: [{ type: 'text', text: 'HELLO_TEST' }],
      })
      await requestStarted.promise
      try {
        await a.call('turn/steer', {
          threadId: t.id,
          expectedTurnId: turn.id,
          input: [{ type: 'text', text: 'STEER_TEST' }],
        })
      } finally {
        allowReply.resolve()
      }
      assert.equal(await done, 'completed')
      const turns = await a.call('thread/turns/list', { threadId: t.id, itemsView: 'full' })
      assert.equal(turns.data.length, 1)
      assert.ok(turns.data[0].items.some((item) =>
        item.type === 'userMessage' && item.content.some((part) => part.text === 'STEER_TEST'),
      ))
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
        config: { model_auto_compact_token_limit: 1 },
        sandbox: 'read-only',
        approvalPolicy: 'never',
      })
      const doneB = new Promise((r) => (finish = r))
      await b.call('turn/start', { threadId: u.id, input: [{ type: 'text', text: 'CONTINUE_TEST' }] })
      assert.equal(await doneB, 'completed')
      assert.ok(compactions > 0, 'Expected CLI auto-compaction')
      const before = compactions
      const compacted = new Promise((r) => (finish = r))
      await b.call('thread/compact/start', { threadId: u.id })
      assert.equal(await compacted, 'completed')
      assert.equal(compactions, before + 1)
      const data = JSON.stringify(
        await b.call('thread/turns/list', { threadId: u.id, itemsView: 'full', sortDirection: 'asc' }),
      )
      assert.equal(u.id, t.id)
      for (const text of ['HELLO_TEST', 'CONTINUE_TEST', 'LOCAL_REPLY']) assert.ok(data.includes(text))
      const shared = path.join(root, 'shared')
      const source = (await sharedIndex(idx, a.home, [b.home], shared)).get(t.id)
      assert.equal(source.home, b.home)
      const ids = []
      let cursor
      do {
        const page = sharedPage(source, t.id, cursor, 1)
        ids.push(page.data[0].id)
        cursor = page.nextCursor
      } while (cursor)
      assert.deepEqual(ids.reverse(), JSON.parse(data).data.map(turn => turn.id))
      const unrelated = path.join(shared, 'different.jsonl')
      fs.writeFileSync(unrelated, '')
      const other = new Map([[t.id, { path: unrelated }]])
      assert.notEqual((await sharedIndex(other, a.home, [b.home], shared)).get(t.id)?.home, b.home)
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

test('Shared threads retain labels across accounts without importing missing threads', async () => {
  const prior = new Map([
    ['shared', { title: 'Known title', section: 'Project' }],
    ['other', { title: 'Other' }],
  ])
  const server = {
    call: async () => ({
      data: [
        { id: 'shared', preview: 'First message' },
        { id: 'new', preview: '# Files mentioned by the user:\nfile.png\n## My request:\nFix this' },
      ],
    }),
  }
  const { index } = await history([server], prior)
  assert.equal(index.get('shared').title, 'Known title')
  assert.equal(index.get('shared').section, 'Project')
  assert.equal(index.get('new').title, 'Fix this')
  assert.equal(index.has('other'), false)
})

test('Unnamed chats use the first task after a greeting and skip progress messages', async t => {
  const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'vesta-openings-'))
  t.after(() => fs.promises.rm(root, { recursive: true, force: true }))
  const file = path.join(root, 'history.sqlite')
  const db = new (require('node:sqlite').DatabaseSync)(file)
  db.exec('CREATE TABLE thread_items(thread_id TEXT, rollout_ordinal INTEGER, item_type TEXT, item_json TEXT)')
  const add = db.prepare('INSERT INTO thread_items VALUES (?,?,?,?)')
  const data = [{id:'a', preview:'Ку!'}, {id:'b', preview:'Ку!', name:'Авторское название'}]
  for (const { id } of data) {
    add.run(id, 1, 'userMessage', JSON.stringify({content:[{type:'text',text:'Ку!'}]}))
    add.run(id, 2, 'agentMessage', JSON.stringify({text:'Привет!'}))
    add.run(id, 3, 'userMessage', JSON.stringify({content:[{type:'text',text:'Что за стиль?'}]}))
    add.run(id, 4, 'agentMessage', JSON.stringify({text:'**Проверяю**',phase:'commentary'}))
    add.run(id, 5, 'agentMessage', JSON.stringify({text:'Это **Pixel Art**.'}))
  }
  db.close()
  const server = {call:async () => ({data})}
  const {index} = await history([server])
  refineTitles(index, new Map(data.map(({id}) => [id, { file, offset:1 }])))
  assert.equal(index.get('a').title, 'Стиль · Pixel Art')
  assert.equal(index.get('b').title, 'Авторское название')
  assert.equal((await history([server], index)).index.get('a').title, 'Стиль · Pixel Art')
})

test('Cold start restores only missing labels for visible shared conversations', async (t) => {
  const home = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'vesta-labels-'))
  t.after(() => fs.promises.rm(home, { recursive: true, force: true }))
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(path.join(home, 'state_5.sqlite'))
  db.exec(`
    CREATE TABLE threads(id TEXT, name TEXT, thread_section_id TEXT, archived INTEGER);
    CREATE TABLE thread_sections(id TEXT, name TEXT);
    INSERT INTO thread_sections VALUES ('1', 'Project');
    INSERT INTO threads VALUES ('a','Saved','1',0),('b','Older','1',0),('c','Private','1',0);
  `)
  db.close()
  const data = [
    { id: 'a', preview: 'First message', model: 'luna' },
    { id: 'b', name: 'Current', section: { name: 'Current section' } },
  ]
  const server = { call: async () => ({ data }) }
  const { index } = await history([server], null, home)
  assert.equal(index.get('a').title, 'Saved')
  assert.equal(index.get('a').section, 'Project')
  assert.equal(index.get('a').model, 'luna')
  assert.equal(index.get('b').title, 'Current')
  assert.equal(index.get('b').section, 'Current section')
  assert.equal(index.has('c'), false)
  fs.writeFileSync(path.join(home, 'state_10.sqlite'), 'invalid')
  const fallback = await history([server], null, home)
  assert.equal(fallback.index.get('a').title, 'First message')
})

test('Recent chats follow Codex recency even when another thread was updated later', async () => {
  const { index, errors } = await history([
    {
      call: async (method, params) => {
        assert.equal(params.sortKey, 'recency_at')
        return {
          data: [
            { id: 'older', updatedAt: 500, recencyAt: 10 },
            { id: 'recent', updatedAt: 100, recencyAt: 400 },
            { id: 'legacy', updatedAt: 200 },
          ],
        }
      },
    },
  ])
  assert.deepEqual(errors, [])
  assert.deepEqual([...index.keys()], ['recent', 'legacy', 'older'])
  assert.equal(index.get('recent').updatedAt, 100)
})
