// Run in a separate Electron process with a disposable profile and a loopback provider.
const { app, shell } = require('electron')
const assert = require('node:assert/strict')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const { Server } = require('./app/server.cjs')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vesta-test-'))
const home = path.join(root, 'codex')
app.setPath('userData', root)
process.env.CODEX_HOME = home
app.disableHardwareAcceleration()
const gates = new Map()
let expectCompaction = false
let resumedRequest
const requests = []
const provider = http.createServer(async (req, res) => {
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end()
  const buffers = []
  for await (const chunk of req) buffers.push(chunk)
  const data = Buffer.concat(buffers).toString()
  if (data.includes('VERIFY_SELECTION')) resumedRequest = JSON.parse(data)
  const name = data.includes('VERIFY_SELECTION')
    ? 'resume'
    : expectCompaction
      ? 'compact'
      : ['alpha', 'bravo', 'charlie', 'delta', 'echo'].find((n) => data.includes('TEST_' + n)) ||
        (data.includes('FOLLOW_UP') && 'alpha')
  expectCompaction = false
  if (!name) return res.writeHead(400).end()
  requests.push(name)
  const gate = Promise.withResolvers()
  const repeat = gates.has(name)
  if (repeat) gate.resolve()
  else gates.set(name, gate)
  if (repeat) assert.ok(name === 'alpha' && data.includes('FOLLOW_UP'))
  const send = (m) => res.write('event: ' + m.type + '\ndata: ' + JSON.stringify(m) + '\n\n')
  res.writeHead(200, { 'Content-Type': 'text/event-stream' })
  const msg = { type: 'message', id: 'msg_' + requests.length, role: 'assistant', content: [] }
  const text = repeat ? 'FOLLOWUP_DONE' : 'REPLY_' + name
  send({ type: 'response.created', response: { id: 'r_' + name } })
  const output = []
  if (name === 'bravo') {
    const note = { ...msg, id: 'note_bravo', phase: 'commentary' }
    send({ type: 'response.output_item.added', item: note })
    send({ type: 'response.output_text.delta', delta: 'Проверяю файлы.' })
    note.content = [{ type: 'output_text', text: 'Проверяю файлы.' }]
    send({ type: 'response.output_item.done', item: note })
    output.push(note)
    msg.phase = 'final_answer'
  }
  send({ type: 'response.output_item.added', item: msg })
  send({ type: 'response.output_text.delta', delta: text })
  await gate.promise
  msg.content = [{ type: 'output_text', text }]
  send({ type: 'response.output_item.done', item: msg })
  send({
    type: 'response.completed',
    response: {
      id: 'r_' + name,
      output: [...output, msg],
      usage: { input_tokens: 100, output_tokens: 5, total_tokens: 105 },
    },
  })
  res.end()
})
const call = Server.prototype.call
let slowList
let systemServer
const loginStart = Promise.withResolvers()
const loginReady = Promise.withResolvers()
const opened = []
shell.openExternal = async (url) => {
  opened.push(url)
}
Server.prototype.call = function (method, params) {
  if (this.home === home) systemServer = this
  if (method === 'model/list')
    return Promise.resolve({
      data: ['gpt-5.2', 'gpt-5.1'].map((model, i) => ({
        model,
        displayName: model,
        isDefault: i === 0,
        defaultReasoningEffort: 'medium',
        supportedReasoningEfforts: ['low', 'medium', 'high'].map((reasoningEffort) => ({ reasoningEffort })),
      })),
    })
  if (method === 'account/login/start') {
    loginStart.resolve()
    return loginReady.promise
  }
  if (method === 'thread/list' && slowList) {
    const gate = slowList
    gate.requested.resolve()
    return gate.resume.promise.then(() => call.call(this, method, params))
  }
  if (method === 'account/read')
    return Promise.resolve({ account: { type: 'chatgpt', email: 'test@example.com' } })
  if (method === 'account/rateLimits/read') return Promise.resolve({ rateLimits: {} })
  if (method === 'thread/turns/list') {
    return call.call(this, method, params).then((page) => {
      for (const turn of page.data) {
        const index = turn.items.findIndex(
          (item) => item.type === 'agentMessage' && item.text === 'Проверяю файлы.',
        )
        if (index !== -1)
          turn.items.splice(
            index + 1,
            0,
            {
              type: 'commandExecution',
              command: 'Get-Content app/ui.js',
              aggregatedOutput: 'fixture',
              status: 'completed',
            },
            { type: 'agentMessage', phase: 'commentary', text: 'Проверяю `ui.js` после изменений.' },
          )
      }
      return page
    })
  }
  return call.call(this, method, params)
}
require('./app/ratings.cjs').refresh = async () => {}
require('./app/cli.cjs').findCli = async () => ({ bin: 'codex', version: 'test' })
let win
app.on('browser-window-created', (_, w) => {
  win = w
  w.show = () => {}
  w.webContents.setBackgroundThrottling(false)
  w.webContents.on('console-message', (e) => {
    if (e.level === 'error') console.error(e.message)
  })
})
const run = (code) => win.webContents.executeJavaScript(code)
async function until(code) {
  for (let n = 0; n < 150; n++) {
    if (await run(code)) return
    await wait(60)
  }
  throw Error(
    'Timed out: ' +
      code +
      ' ' +
      JSON.stringify(
        await run("[document.body.innerText.slice(-450),document.getElementById('error')?.innerText]"),
      ),
  )
}
async function send(name) {
  await run("text.value='TEST_" + name + "';text.oninput();send()")
  await until(
    "running?.turn && !running.starting && document.querySelector('#content').textContent.includes('REPLY_" +
      name +
      "')",
  )
  return run('id')
}
async function contextMenu(key) {
  await run(
    `document.querySelector('nav [data-action="go:${key}"]').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true, cancelable:true, clientX:120,clientY:240}))`,
  )
  assert.ok(await run("!pop.hidden && !!pop.querySelector('.chat-actions')"))
}
async function test() {
  await new Promise((resolve) => provider.listen(0, '127.0.0.1', resolve))
  fs.mkdirSync(path.join(home, 'sessions'), { recursive: true })
  fs.writeFileSync(
    path.join(home, 'config.toml'),
    `model_provider="localtest"
model="gpt-5.2"
[model_providers.localtest]
name="Test"
base_url="http://127.0.0.1:${provider.address().port}/v1"
wire_api="responses"
`,
  )
  fs.writeFileSync(
    path.join(root, 'profiles.json'),
    JSON.stringify({
      shared: path.join(home, 'sessions'),
      active: 'system',
      profiles: [{ id: 'system', email: 'test@example.com' }],
    }),
  )
  const loaded = Promise.withResolvers()
  app.once('browser-window-created', (_, w) => w.webContents.once('did-finish-load', loaded.resolve))
  require('./app/main.cjs')
  await loaded.promise
  await until(
    "typeof openChat==='function' && !document.querySelector('main').hidden && !loading && models.length>0",
  )
  await run("act('mode:read')")
  await run("act('model:gpt-5.1')")
  await run("changeEffort('high')")
  const a = await send('alpha')
  const png = fs.readFileSync(path.join(__dirname, 'app/build-resources/icon.png')).toString('base64')
  await run(
    "addPhotos([new File([Uint8Array.fromBase64('" + png + "')], 'preview.png', {type:'image/png'})])",
  )
  await run("text.value='draft A';act('new')")
  assert.equal(await run('files.length'), 0)
  await run("act('model:gpt-5.2')")
  await run("changeEffort('low')")
  const b = await send('bravo')
  assert.ok(await run("running.live.textContent.includes('Проверяю файлы.')"))
  assert.notEqual(a, b)
  assert.equal(await run("document.querySelectorAll('nav .working').length"), 2)
  await contextMenu(a)
  assert.equal(await run("pop.querySelectorAll('button:disabled').length"), 2)
  await run('hide()')
  assert.ok(await run("document.querySelector('#profile').disabled"))
  win.close()
  await until("notice.open && notice.innerText.includes('2')")
  await run("notice.close('cancel')")
  assert.equal(await run('jobs.size'), 2)
  await run("showUpdate({phase:'downloading',version:'0.2.0',percent:38})")
  assert.ok(await run("updateButton.disabled && updateButton.innerText.includes('38%')"))
  await run("showUpdate({phase:'ready',version:'0.2.0'});updateButton.click()")
  assert.ok(await run("!notice.open && document.querySelector('#toast').innerText.includes('задач')"))
  await run("text.value='draft B';act('go:" + a + "')")
  assert.equal(await run('text.value'), 'draft A')
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.1', 'high'])
  assert.equal(await run('files[0].name'), 'preview.png')
  await run("act('remove:0')")
  assert.equal(await run("running.live.textContent.includes('REPLY_bravo')"), false)
  await run("text.value='FOLLOW_UP';send()")
  assert.equal(await run("running.live.textContent.includes('FOLLOW_UP')"), true)
  await run("act('go:" + b + "')")
  assert.equal(await run('text.value'), 'draft B')
  gates.get('alpha').resolve()
  await until("jobs.size===1 && finished.has('" + a + "')")
  assert.equal(await run('running.key'), b)
  assert.equal(await run("document.querySelectorAll('nav .task-badge.ready').length"), 1)
  assert.equal(await run("running.live.textContent.includes('REPLY_alpha')"), false)
  assert.notEqual(await run('usageInfo?.used'), 105)
  await run("act('go:" + a + "')")
  await until("document.querySelector('#content').innerText.includes('FOLLOWUP_DONE')")
  assert.equal(await run('usageInfo?.used'), 105)
  assert.equal(await run('finished.size'), 0)
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.1', 'high'])
  expectCompaction = true
  await run('compactNow()')
  await until('running?.turn && running.compacting && jobs.size === 2')
  await run("act('go:" + b + "')")
  assert.equal(await run('running.compacting'), false)
  await until('jobs.size === 2')
  for (let n = 0; !gates.has('compact') && n < 100; n++) await wait(40)
  gates.get('compact').resolve()
  await until("jobs.size===1 && finished.has('" + a + "')")
  assert.equal(await run('running.key'), b)
  await run("act('new')")
  await send('charlie')
  slowList = { requested: Promise.withResolvers(), resume: Promise.withResolvers() }
  await run("act('stop')")
  await slowList.requested.promise
  assert.equal(await run("jobs.has('" + b + "')"), true)
  await run("act('go:" + b + "')")
  assert.equal(await run('running.key'), b)
  slowList.resume.resolve()
  slowList = null
  gates.get('bravo').resolve()
  await until('jobs.size===0 && !loading && !running')
  assert.equal(await run('text.value'), 'draft B')
  assert.equal(await run("document.querySelector('#content').innerText.includes('REPLY_bravo')"), true)
  assert.equal(await run('items.at(-1).text'), 'REPLY_bravo')
  assert.equal(await run("document.querySelector('#content').innerText.includes('Проверяю файлы.')"), false)
  await run("document.querySelector('.work summary').click()")
  await until("document.querySelector('.trace-note')?.innerText.includes('Проверяю файлы.')")
  assert.deepEqual(await run("Array.from(document.querySelector('.trace').children,el=>el.className)"), [
    'trace-note',
    'trace-row',
    'trace-note',
  ])
  assert.ok(await run("document.querySelector('.work summary').textContent.includes('Действия · 1')"))
  await run("document.querySelector('.trace-row summary').click()")
  await until("document.querySelector('.trace-row pre')?.textContent.includes('fixture')")
  await run("act('new')")
  await run("act('go:" + b + "')")
  assert.equal(await run("document.querySelector('.work').open"), false)
  assert.equal(await run("document.querySelector('.reply').textContent"), 'REPLY_bravo')
  assert.deepEqual(await run('[currentChat().model,currentChat().effort]'), ['gpt-5.2', 'low'])
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'low'])
  await run("localStorage.removeItem('vesta.selection.' + id);pref('effort.gpt-5.2','high')")
  await run("act('go:" + a + "')")
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.1', 'high'])
  await run("act('model:gpt-5.2')")
  await run("changeEffort('high')")
  await run("act('go:" + b + "')")
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'low'])
  await run("act('go:" + a + "')")
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'high'])
  await run("act('go:" + b + "')")
  await contextMenu(a)
  assert.equal(await run('id'), b)
  await run('pop.querySelector(\'[data-action^="fork:"]\').click()')
  await until("!loading && id && id !== '" + a + "' && id !== '" + b + "'")
  const fork = await run('id')
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'high'])
  await run("act('go:" + b + "')")
  await contextMenu(fork)
  await run("pop.querySelector('.delete-chat').click()")
  await until('notice.open')
  await run("notice.close('cancel')")
  assert.ok(await run("chats.some(c=>c.id==='" + fork + "')"))
  await contextMenu(fork)
  await run("pop.querySelector('.delete-chat').click()")
  await until('notice.open')
  await run("notice.close('accept')")
  await until("!loading && !chats.some(c=>c.id==='" + fork + "')")
  await run('refresh()')
  assert.ok(await run("!chats.some(c=>c.id==='" + fork + "') && !trail.includes('" + fork + "')"))
  assert.equal(await run('id'), b)
  assert.equal(await run('text.value'), 'draft B')
  await run("act('go:" + a + "')")
  await run("act('fork')")
  const secondFork = await run('id')
  assert.notEqual(secondFork, a)
  await contextMenu(secondFork)
  await run('pop.querySelector(\'[data-action^="pin:"]\').click()')
  assert.equal(await run('pinned.has(id)'), true)
  await contextMenu(secondFork)
  await run("pop.querySelector('.delete-chat').click()")
  await until('notice.open')
  await run("notice.close('accept')")
  await until('!loading && id===null')
  assert.equal(await run("pinned.has('" + secondFork + "') || trail.includes('" + secondFork + "')"), false)
  await run('refresh()')
  assert.equal(await run("chats.some(c=>c.id==='" + secondFork + "')"), false)
  await run("act('back')")
  assert.equal(await run('id'), a)
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'high'])
  await run("act('go:" + b + "')")
  assert.equal(await run('text.value'), 'draft B')
  await run('updateButton.click()')
  assert.ok(await run("notice.open && notice.innerText.includes('черновики')"))
  await run('notice.close()')
  const starting = run('login()')
  await loginStart.promise
  await run("document.querySelector('#cancel').onclick()")
  loginReady.resolve({ loginId: 'test', authUrl: 'https://auth.openai.com/' })
  await starting
  assert.equal(opened.length, 0, 'A cancelled sign-in opened a browser')
  assert.equal(await run("document.querySelector('#auth').open"), false)
  await run('refresh()')
  const before = systemServer
  const exited = new Promise((resolve) => before.proc.once('exit', resolve))
  before.proc.kill()
  await exited
  await run("Promise.all([call('list'),call('recent',id)])")
  assert.notEqual(before, systemServer)
  assert.equal(await run('text.value'), 'draft B')
  assert.deepEqual(requests, ['alpha', 'bravo', 'alpha', 'compact', 'charlie'])
  await run("act('new')")
  const d = await send('delta')
  await run("act('new')")
  await send('echo')
  await run("text.value='unsubmitted'")
  const stopped = systemServer
  stopped.proc.kill()
  await until("!loading && !running && jobs.size===0 && finished.has('" + d + "')")
  assert.notEqual(stopped, systemServer)
  assert.equal(await run('text.value'), 'unsubmitted')
  assert.equal(await run("document.querySelectorAll('nav .task-badge.failed').length"), 1)
  assert.match(await run("document.querySelector('#error').textContent"), /Связь/)
  assert.deepEqual(requests.slice(5), ['delta', 'echo'])
  await run('refresh()')
  await run("act('go:" + a + "')")
  await run("text.value='VERIFY_SELECTION';send()")
  await until("running?.live.textContent.includes('REPLY_resume')")
  gates.get('resume').resolve()
  await until('!running && !loading')
  assert.equal(resumedRequest.model, 'gpt-5.2')
  assert.equal(resumedRequest.reasoning.effort, 'high')
  await run(
    "window.availableModels=models; models=models.filter(m=>m.model!=='gpt-5.2');restoreSelection();text.value='Do not send';send()",
  )
  assert.deepEqual(await run('[model,text.value,!!running]'), ['gpt-5.2', 'Do not send', false])
  await run("models=window.availableModels;restoreSelection();text.value=''")
  await run("act('go:" + b + "')")
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'low'])
  await run("act('go:" + a + "')")
  assert.deepEqual(await run('[model,effort]'), ['gpt-5.2', 'high'])
  console.log(
    'PASS parallel chats, thread models and efforts, context menu, branches, deletion, drafts, attachments, steering, background completion, compaction, targeted stop, restart guards, login cancellation, disconnection and recovery without replay',
  )
}
const timeout = setTimeout(() => {
  console.error('timeout')
  app.exit(1)
}, 45000)
test().then(
  () => quit(0),
  (err) => {
    console.error(err)
    quit(1)
  },
)
function quit(status) {
  clearTimeout(timeout)
  for (const gate of gates.values()) gate.resolve()
  provider.close()
  win?.destroy()
  app.exit(status)
}
