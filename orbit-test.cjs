const test = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Orbit } = require('./app/orbit.cjs')
const { endpoints } = require('./app/orbit-api.cjs')
const transfer = require('./app/session-transfer.cjs')
const { chatTitle } = require('./app/chat-title.cjs')

test('Chat titles prefer the task over greetings, attachment wrappers and link destinations', () => {
  assert.equal(chatTitle('Привет!\nДавай добавим **импорт сессий**, чтобы продолжить диалог'), 'Добавить импорт сессий')
  assert.equal(chatTitle('# Files mentioned by the user:\n## задача.docx:\nC:/Документы/задача.docx\n## My request:\nПроверь отчёт.'), 'Проверить отчёт')
  assert.equal(chatTitle('Можешь проверить [проект](https://example.org)?'), 'Проверить проект')
  assert.equal(chatTitle('https://github.com/example/Project'), 'Project')
  assert.equal(chatTitle('привет.ку Здарова'), 'Приветствие')
  assert.equal(chatTitle('Ку! Привет! Проверь макет'), 'Проверить макет')
  assert.equal(chatTitle('Что за стиль?', 'Это **Pixel Art**.'), 'Стиль · Pixel Art')
  assert.equal(chatTitle('Несколько строк\nна другом языке\nПереведи текст, важно сохранить смысл', 'Куплет 1'), 'Перевод песни')
  assert.ok(chatTitle('Очень длинный запрос '.repeat(20)).length <= 48)
})

test('Orbit upgrades only legacy prompt titles and preserves explicit titles across restart', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-titles-'))
  let orbit = new Orbit(root, {})
  t.after(() => {
    orbit.db.close()
    fs.rmSync(root, {recursive:true, force:true})
  })
  const prompt = 'Слушай, можешь проверить отчёт?'
  for (const [id, title, imported] of [['old', prompt, null], ['named', 'Мой отчёт', null], ['copy', prompt, '{}']]) {
    orbit.run('INSERT INTO chats VALUES (?,?,?,?)', id, 'orbit', title, 123)
    orbit.run('INSERT INTO turns (chat,prompt,reply,imported) VALUES (?,?,?,?)', id, prompt, 'Да', imported)
  }
  orbit.db.exec('PRAGMA user_version=0')
  orbit.db.close()
  orbit = new Orbit(root, {})
  const title = id => orbit.get('SELECT title FROM chats WHERE id=?', id).title
  assert.equal(title('old'), 'Проверить отчёт')
  assert.equal(title('named'), 'Мой отчёт')
  assert.equal(title('copy'), prompt)
  await assert.rejects(orbit.action({op:'rename', id:'old', title:'  '}), /название/)
  await orbit.action({op:'rename', id:'old', title:prompt})
  orbit.db.close()
  orbit = new Orbit(root, {})
  assert.equal(title('old'), prompt)
  assert.equal(orbit.get("SELECT updated FROM chats WHERE id='old'").updated, 123)
})

test('Orbit keeps key caps and account credits separate and invalidates usage on key changes', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-credit-'))
  const original = endpoints.get('OpenRouter')
  let requests = 0
  const server = http.createServer((req, res) => {
    requests++
    const limited = req.headers.authorization === 'Bearer limited'
    if (req.url === '/credits') {
      if (limited) { res.writeHead(403); return res.end() }
      return res.end(JSON.stringify({data: {total_credits: 10, total_usage: 10}}))
    }
    if (req.url !== '/key') { res.writeHead(404); return res.end() }
    res.end(JSON.stringify({data: limited ? {
      label: 'private', limit: 10, limit_remaining: 0, limit_reset: 'monthly', usage: 27, usage_daily: 0,
      effective_budget: { remaining_usd: -0.5, limit_usd: 10, resets_at: '2027-01-01T00:00:00Z' },
      free_model_daily_requests: { limit: 50, remaining: 0 },
    } : {limit: null, limit_remaining: null, usage: 0}}))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  endpoints.set('OpenRouter', 'http://127.0.0.1:' + server.address().port)
  const orbit = new Orbit(root, {
    isAsyncEncryptionAvailable: () => true,
    encryptStringAsync: key => Buffer.from(key),
    decryptStringAsync: secret => ({result: secret.toString()}),
  })
  t.after(() => {
    server.closeAllConnections()
    server.close()
    endpoints.set('OpenRouter', original)
    orbit.db.close()
    fs.rmSync(root, {recursive:true, force:true})
  })
  const key = { op: 'key', provider: 'OpenRouter' }
  const read = () => orbit.action({ op: 'credit' })
  await orbit.action({ ...key, key: 'limited' })
  const [a, b] = await Promise.all([read(), read()])
  assert.deepEqual(a, b)
  assert.deepEqual(a, await read())
  assert.equal(requests, 3)
  assert.equal(a.balance, null)
  assert.equal(a.remaining, 0)
  assert.equal(a.reset, 'monthly')
  assert.equal(a.used, 27)
  assert.equal(a.today, 0)
  assert.equal(a.free.remaining, 0)
  assert.equal(a.budget.remaining, -0.5)
  assert.equal(a.budget.reset, Date.UTC(2027, 0, 1))
  assert.equal(a.label, undefined)
  await orbit.action({ ...key, key: 'personal' })
  const c = await read()
  assert.equal(c.balance, 0)
  assert.equal(c.remaining, null)
  assert.equal(c.used, 0)
  assert.equal(c.budget, null)
  await orbit.action({ ...key, remove: true })
  await assert.rejects(read(), /ключ/)
})

test('Orbit isolates providers, agents, tools, pending turns and saved history', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-'))
  const seen = []
  const server = http.createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = JSON.parse(Buffer.concat(chunks).toString())
    seen.push({ ...body, auth: req.headers.authorization })
    const last = body.messages.at(-1)
    res.writeHead(200, { 'Content-Type': 'text/event-stream' })
    const data = frame => res.write('data: ' + JSON.stringify(frame) + '\n\n')
    if (last.content === 'wait') return res.write(': keep-alive\n\n')
    if (last.content === 'lookup' || last.content === 'denied') {
      const first = { index: 0, id: 'tool', function: { name: 'search_memory', arguments: '{"qu' } }
      const second = { index: 0, function: { arguments: 'ery":"token"}' } }
      data({choices:[{delta:{ tool_calls: [first] }}]})
      data({choices:[{delta:{ tool_calls: [second] }, finish_reason:'tool_calls'}]})
    } else {
      const text = Buffer.from('data: {"choices":[{"delta":{"content":"Привет"}}]}\r\n\r\n')
      const offset = text.indexOf('Привет') + 1
      res.write(text.subarray(0,offset))
      res.write(text.subarray(offset))
      if (last.content === 'truncated') return res.end()
      data({choices:[{delta:{},finish_reason:'stop'}]})
    }
    data({choices:[], usage:{total_tokens:12, cost:0.02}})
    res.end('data: [DONE]\n\n')
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const original = endpoints.get('Ollama')
  endpoints.set('Ollama', 'http://127.0.0.1:' + server.address().port)
  const pending = new Map()
  const orbit = new Orbit(root, {}, (_, event) => {
    if (event.done) pending.get(event.chat)?.resolve(event.result)
  })
  t.after(() => {
    orbit.stopAll()
    server.closeAllConnections()
    server.close()
    endpoints.set('Ollama', original)
    orbit.db.close()
    fs.rmSync(root, {recursive:true, force:true})
  })
  const agent = { op:'agent', provider:'Ollama', model:'test', instructions:'Test', search:true }
  const a = (await orbit.action({...agent, name:'A', memory:'Запись A'})).selected
  const b = (await orbit.action({...agent, name:'B', memory:'Запись B', search:false})).selected
  async function send(agent, prompt, id) {
    const { chat } = await orbit.action({ op:'send', agent, prompt, id })
    const task = Promise.withResolvers()
    pending.set(chat, task)
    return { chat, done: task.promise }
  }
  const managed = path.join(root, 'orbit', 'agents', 'B', 'Memory')
  fs.mkdirSync(path.join(managed, 'nested'))
  fs.writeFileSync(path.join(managed, 'nested', 'context.txt'), 'Текст из вложенной папки')
  const secret = await send(b, 'token-private')
  assert.equal((await secret.done).reply, 'Привет')
  assert.equal(seen[0].auth, undefined)
  assert.equal(seen[0].tools, undefined)
  assert.match(seen[0].messages[0].content, /Запись B/)
  assert.match(seen[0].messages[0].content, /Текст из вложенной папки/)
  await assert.rejects(send(a, 'other', secret.chat), /другого агента/)
  const slow = await send(b,'wait',secret.chat)
  await assert.rejects(send(b,'second',secret.chat), /уже идёт/)
  const visible = await send(a, 'token-visible')
  await visible.done
  const tool = await send(a, 'lookup')
  const result = await tool.done
  assert.equal(result.tokens, 24)
  assert.equal(result.context_tokens, 12)
  assert.equal(result.cost, 0.04)
  assert.equal(seen.at(-1).messages.at(-1).role,'tool')
  assert.match(seen.at(-1).messages.at(-1).content,/token-visible/)
  assert.doesNotMatch(JSON.stringify(seen.at(-1)),/token-private|Запись B/)
  await orbit.action({ op:'stop', id:slow.chat })
  assert.equal((await slow.done).issue, 'Остановлено')
  assert.match((await (await send(b, 'denied')).done).issue, /недоступен/)
  assert.match((await (await send(a, 'truncated')).done).issue, /прервался/)
  await (await send(b,'resume',secret.chat)).done
  assert.deepEqual(seen.at(-1).messages.slice(1).map(m => m.content), ['token-private','Привет','resume'])
  const saved = transfer.fromOrbit(orbit, visible.chat)
  assert.doesNotMatch(JSON.stringify(saved), /Запись A|token-private/)
  const spent = () => orbit.get('SELECT spent FROM agents WHERE id=?', b).spent
  const before = spent()
  const copy = transfer.toOrbit(orbit, b, saved)
  assert.notEqual(copy, visible.chat)
  assert.equal(spent(), before)
  assert.deepEqual(transfer.fromOrbit(orbit, copy), saved)
  await (await send(b, 'continue', copy)).done
  assert.match(seen.at(-1).messages[0].content, /Запись B/)
  assert.doesNotMatch(JSON.stringify(seen.at(-1)), /Запись A|token-private/)
  assert.deepEqual(seen.at(-1).messages.slice(1).map(m => m.content), ['token-visible','Привет','continue'])
  assert.deepEqual(transfer.fromOrbit(orbit, visible.chat), saved)
  const intro = await send(b, 'Привет!')
  await intro.done
  assert.equal(transfer.fromOrbit(orbit, intro.chat).title, 'Приветствие')
  await (await send(b, 'Проверь макет', intro.chat)).done
  assert.equal(transfer.fromOrbit(orbit, intro.chat).title, 'Проверить макет')
  const custom = await send(b, 'Ку')
  await custom.done
  await orbit.action({ op:'rename', id:custom.chat, title:'Моя тема' })
  await (await send(b, 'Проверь макет', custom.chat)).done
  assert.equal(transfer.fromOrbit(orbit, custom.chat).title, 'Моя тема')
  await orbit.action({ op:'removeAgent', id:b })
  const reopened = new Orbit(root, {}, () => {})
  assert.equal(reopened.state().chats.some(c => c.agent === b), false)
  assert.equal((await reopened.action({op:'history',id:secret.chat})).length, 0)
  assert.equal((await reopened.action({op:'history',id:tool.chat}))[0].reply, 'Привет')
  assert.equal((await reopened.action({op:'history',id:tool.chat}))[0].context_tokens, 12)
  reopened.db.close()
})

test('Orbit profiles validate names and persist avatar and recursive memory through rename', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'orbit-profile-'))
  const orbit = new Orbit(root, {}, () => {})
  t.after(() => {
    orbit.db.close()
    fs.rmSync(root, { recursive: true, force: true })
  })
  const base = { op: 'agent', name: 'Vaeli', provider: 'Ollama', model: 'test', instructions: '', memory: 'Заметка' }
  const owner = {}
  const source = path.join(root, 'source')
  fs.mkdirSync(path.join(source, 'nested'), { recursive: true })
  fs.writeFileSync(path.join(source, 'README.md'), 'первая запись')
  fs.writeFileSync(path.join(source, 'nested', '.note'), 'вложенная запись')
  fs.writeFileSync(path.join(source, 'nested', 'state.json'), '{"ready":true}')
  const avatar = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=='
  const { token } = orbit.selectMemory(owner, 'folder', source)
  await assert.rejects(orbit.action({ ...base, memoryToken: token }, {}), /заново/)
  const { selected: id } = await orbit.action({ ...base, memoryToken: token, avatarChange: avatar }, owner)
  const current = () => orbit.state().agents.find(agent => agent.id === id)
  const saved = path.join(root, 'orbit', 'agents', 'Vaeli')
  assert.equal(current().avatar, avatar)
  assert.match(orbit.profiles.read(current()), /вложенная запись/)
  assert.match(orbit.profiles.read(current()), /"ready":true/)
  fs.writeFileSync(path.join(saved, 'Memory', 'README.md'), 'изменённая запись')
  assert.match(orbit.profiles.read(current()), /изменённая запись/)
  await assert.rejects(orbit.action({ ...base, name: 'vaeli' }), /таким именем/)
  await assert.rejects(orbit.action({ ...base, name: '..' }), /папки Windows/)

  const imported = orbit.selectMemory(owner, 'file', path.join(source, 'README.md'))
  await orbit.action({ ...base, id, name: 'Vaeli Renamed', memoryToken: imported.token }, owner)
  assert.equal(fs.existsSync(saved), false)
  const renamed = path.join(root, 'orbit', 'agents', 'Vaeli Renamed')
  assert.equal(fs.readFileSync(path.join(renamed, 'Memory.md'), 'utf8'), 'первая запись')
  assert.equal(orbit.profiles.read(current()), 'первая запись')
  assert.equal(current().avatar, avatar)
  assert.equal(current().memory, 'Заметка')

  fs.writeFileSync(path.join(source, 'binary'), Buffer.from([255, 0, 3]))
  const invalid = orbit.selectMemory(owner, 'folder', source)
  await assert.rejects(orbit.action({ ...base, id, name: 'Vaeli Renamed', memoryToken: invalid.token }, owner), /UTF-8/)
  assert.equal(orbit.profiles.read(current()), 'первая запись')
  await orbit.action({ ...base, id, name: 'Vaeli Renamed', memoryMode: '', avatarChange: '' })
  assert.equal(orbit.profiles.read(current()), '')
  assert.equal(current().avatar, '')
})
