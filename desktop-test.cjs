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
const syncInputs = []
const desktopTools = []
let attachmentRequest
const provider = http.createServer(async (req, res) => {
  if (!req.url.endsWith('/responses')) return res.writeHead(404).end()
  const buffers = []
  for await (const chunk of req) buffers.push(chunk)
  const data = Buffer.concat(buffers).toString()
  if (process.env.VESTA_TEST_FILES || process.env.VESTA_TEST_MARKDOWN) attachmentRequest = data
  if (process.env.VESTA_TEST_COMPUTER)
    desktopTools.push(JSON.stringify(JSON.parse(data).tools).includes('mcp__vesta_windows'))
  if (data.includes('VERIFY_SELECTION')) resumedRequest = JSON.parse(data)
  const sync = process.env.VESTA_TEST_SYNC && [...data.matchAll(/TEST_(sync\d+)/g)].map(m => m[1])
  if (sync) syncInputs.push(sync)
  const name = sync ? sync.at(-1) : data.includes('VERIFY_SELECTION')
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
let loginServer
const privateAttempts = []
require('./app/private-login.cjs').openPrivate = async (attempt) => {
  privateAttempts.push(attempt)
  return false
}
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
    loginServer = this
    loginStart.resolve()
    return loginReady.promise
  }
  if (method === 'thread/list' && slowList) {
    const gate = slowList
    gate.requested.resolve()
    return gate.resume.promise.then(() => call.call(this, method, params))
  }
  if (method === 'account/read')
    return Promise.resolve({ account: { type: 'chatgpt', email: this.home === home ? 'test@example.com' : 'other@example.com' } })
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
  if (!w.getParentWindow()) win = w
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
async function renameChat(button, title) {
  await run("document.querySelector(" + JSON.stringify(button) + ").click()")
  await until("$('#rename-chat').open")
  await run("$('#rename-chat input').value='  '; $('#rename-chat input').oninput()")
  assert.ok(await run("$('#rename-chat .primary').disabled"))
  await run("$('#rename-chat input').value=" + JSON.stringify(title) +
    "; $('#rename-chat input').oninput(); $('#rename-chat .primary').click()")
  await until("!$('#rename-chat').open")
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
  const accounts = [{ id: 'system', email: 'test@example.com' }]
  if (process.env.VESTA_TEST_SYNC || process.env.VESTA_TEST_LOGIN) {
    const secondary = path.join(root, 'profiles', 'secondary')
    fs.mkdirSync(secondary, { recursive: true })
    fs.copyFileSync(path.join(home, 'config.toml'), path.join(secondary, 'config.toml'))
    if (process.env.VESTA_TEST_LOGIN) fs.writeFileSync(path.join(secondary, 'auth.json'), '{}')
    accounts.push({ id: 'secondary', email: 'other@example.com' })
  }
  fs.writeFileSync(
    path.join(root, 'profiles.json'),
    JSON.stringify({
      shared: path.join(home, 'sessions'),
      active: 'system',
      profiles: accounts,
    }),
  )
  const loaded = Promise.withResolvers()
  let exported
  if (process.env.VESTA_TEST_TRANSFER) {
    const picker = require.resolve('./app/picker.cjs')
    require(picker)
    require.cache[picker].exports = async (_, options) => ({
      filePaths: [options.properties.includes('openDirectory') ? root : exported],
    })
    shell.showItemInFolder = file => { exported = file }
  }
  app.once('browser-window-created', (_, w) => w.webContents.once('did-finish-load', loaded.resolve))
  require('./app/main.cjs')
  await loaded.promise
  await until(
    "typeof openChat==='function' && !document.querySelector('main').hidden && !loading && models.length>0",
  )
  if (process.env.VESTA_TEST_TRANSFER) {
    async function confirm(code, answer = 'accept') {
      const task = run(code)
      await until('notice.open')
      await run("notice.close('" + answer + "')")
      return task
    }
    await run("act('mode:read'); act('model:gpt-5.1'); changeEffort('high')")
    const png = fs.readFileSync(path.join(__dirname, 'app/build-resources/icon.png')).toString('base64')
    await run("addFiles([new File([Uint8Array.fromBase64('" + png + "')], 'preview.png', {type:'image/png'})])")
    const original = await send('bravo')
    gates.get('bravo').resolve()
    await until('!running && !loading')
    await contextMenu(original)
    assert.ok(await run("!!pop.querySelector('[data-action^=\"exportSession:\"]')"))
    await confirm("command('exportSession')")
    const data = JSON.parse(fs.readFileSync(exported))
    assert.equal(data.turns[0].reply, 'REPLY_bravo')
    assert.ok(data.turns[0].steps.some(s => s.output === 'fixture'))
    assert.equal(data.turns[0].images.length, 1)
    assert.equal(data.model, 'gpt-5.1')
    await confirm("command('importSession')", 'cancel')
    assert.equal(await run('id'), original)
    await confirm("command('importSession')")
    const copy = await run('id')
    assert.notEqual(copy, original)
    assert.ok(await run("items.some(x=>x.text==='REPLY_bravo') && items[0].images.length===1 && items.at(-1).steps.some(s=>s.output==='fixture')"))
    assert.equal(await run('effort'), 'high')
    assert.equal(requests.length, 1)
    await run("text.value='VERIFY_SELECTION'; text.oninput(); send()")
    await until("running?.live?.textContent.includes('REPLY_resume')")
    gates.get('resume').resolve()
    await until('!running && !loading')
    assert.ok(JSON.stringify(resumedRequest.input).includes('REPLY_bravo'))
    assert.ok(JSON.stringify(resumedRequest.input).includes('TEST_bravo'))
    await run("$('#brand [popovertarget]').click(); $('[data-mode=orbit] button').click()")
    await until("!$('#orbit').hidden && !$('#orbit-transition')")
    await confirm("orbitCommand('importSession')")
    await until("!!$('.o-answer') && $('.o-answer').innerText.includes('REPLY_bravo')")
    assert.ok(await run("!!$('.o-images img') && $('.o-archive').textContent.includes('fixture')"))
    const first = exported
    await confirm("orbitCommand('exportSession')")
    assert.notEqual(exported, first)
    const roundtrip = JSON.parse(fs.readFileSync(exported))
    assert.equal(roundtrip.turns[0].images.length, 1)
    assert.equal(roundtrip.turns[0].reply, 'REPLY_bravo')
    assert.equal(roundtrip.source, 'orbit')
    await run("$('.o-brand [popovertarget]').click(); $('[data-mode=vesta] button').click()")
    await until("$('#orbit').hidden && !$('#orbit-transition')")
    await confirm("command('importSession')")
    assert.ok(await run("items[0].images.length===1 && items.at(-1).steps.some(s=>s.output==='fixture')"))
    assert.equal(requests.length, 2)
    await run("openChat('" + copy + "')")
    await until("items.some(x=>x.text==='REPLY_resume')")
    const long = {
      ...data,
      turns: Array.from({length: 103}, (_, i) => ({
        prompt: 'Question ' + i,
        reply: 'Answer ' + i,
        tokens: i + 1,
        steps: [{kind:'commentary',text:'Note ' + i}],
      })),
    }
    fs.writeFileSync(exported, JSON.stringify(long))
    await confirm("command('importSession')")
    await until("!historyToken && items.length===206")
    assert.ok(await run("items[0].text==='Question 0' && items.at(-1).text==='Answer 102'"))
    await confirm("command('exportSession')")
    const restored = JSON.parse(fs.readFileSync(exported))
    assert.equal(restored.turns.length, 103)
    for (const [i,t] of restored.turns.entries()) {
      assert.equal(t.prompt, 'Question ' + i)
      assert.equal(t.reply, 'Answer ' + i)
      assert.equal(t.tokens, i+1)
      assert.equal(t.steps[0].text, 'Note ' + i)
    }
    const before = await run('id')
    fs.writeFileSync(exported, '{"turns":[')
    await assert.rejects(run("command('importSession')"), /JSON/)
    assert.equal(await run('id'), before)
    assert.equal(await run("$('#session-progress').open"), false)
    console.log('PASS session export, cancel, Codex restore, images, activity, continuation and Orbit round trip')
    return
  }
  if (process.env.VESTA_TEST_ORBIT) {
    const mock = http.createServer(async (req, res) => {
      if (req.url === '/models') return res.end(JSON.stringify({data: [{id: 'demo/Orbit Demo', context_length: 128000}]}))
      if (req.url === '/key') return res.end(JSON.stringify({data: {
        usage: 2, limit: 5, limit_remaining: 3, usage_daily: .12, usage_weekly: .85, usage_monthly: 1.75,
        free_model_daily_requests: { remaining: 45, limit: 50 },
      }}))
      if (req.url === '/credits') return res.end(JSON.stringify({data: {total_credits: 12.5, total_usage: 2.25}}))
      for await (const _ of req) {}
      res.writeHead(200, {'Content-Type':'text/event-stream'})
      res.write('data: {"choices":[{"delta":{"content":"**Ответ**"}}]}\n\n')
      await wait(100)
      const content = ' можно сделать короче. Вот как я бы оформила заметку для команды.\n\n' +
        '**Обновление Orbit**\n\nБаланс OpenRouter теперь виден в боковой панели. Нажми на кольцо рядом с ним, чтобы посмотреть расходы.\n\n' +
        '| Показатель | Что показывает |\n| --- | --- |\n| Баланс | Средства на аккаунте |\n| Кольцо | Остаток бюджета в процентах |\n\n' +
        'В конце я бы оставила одну подсказку про обновление данных.'
      res.end('data: ' + JSON.stringify({choices:[{delta:{content}}], usage:{total_tokens:49072,cost:0.001}}) + '\n\ndata: [DONE]\n\n')
    })
    await new Promise(resolve => mock.listen(0, '127.0.0.1', resolve))
    require('./app/orbit-api.cjs').endpoints.set('OpenRouter','http://127.0.0.1:' + mock.address().port)
    const shot = async name => {
      if (!process.env.VESTA_ORBIT_SHOTS) return
      win.setOpacity(0)
      win.showInactive()
      await wait(520)
      fs.writeFileSync(path.join(process.env.VESTA_ORBIT_SHOTS, name + '.png'), (await win.webContents.capturePage()).toPNG())
    }
    const primary = win
    const { views } = require('./app/app-windows.cjs')
    const view = views.get(primary.webContents)
    const sprite = require('electron').nativeImage.createFromPath(path.join(__dirname, 'app/orbit-icons.png'))
    const { width, height } = sprite.getSize()
    assert.equal(width, height * 11)
    const bitmap = sprite.toBitmap()
    // Sample the V, the transparent gaps and the ring along the centerline.
    const alpha = y => bitmap[4 * (width * y + height / 2) + 3]
    assert.deepEqual([164, 173, 185, 196, 209].map(alpha), [255, 0, 255, 0, 255])
    const pickMode = async mode => {
      const brand = mode === 'orbit' ? '#brand' : '.o-brand'
      await run(`$('${brand} [popovertarget]').click()`)
      assert.ok(await run(`$('#mode-picker').matches(':popover-open') && $('[data-mode=${mode}] button').getAttribute('aria-checked')==='false'`))
      await run(`$('[data-mode=${mode}] button').click()`)
    }
    await run("text.value='Vesta draft';text.oninput();$('#brand [popovertarget]').click()")
    await shot('Mode-picker')
    assert.ok(await run("$('#orbit').hidden && $('#mode-picker').matches(':popover-open')"))
    const sizes = await run("Array.from(document.querySelectorAll('#mode-picker [role=menuitemradio] svg:first-child path:first-child'), p=>p.getBoundingClientRect().width)")
    assert.ok(sizes[0] > 0 && Math.abs(sizes[0] - sizes[1]) < .01)
    const openWindow = async (target, mode) => {
      const created = Promise.withResolvers()
      app.once('browser-window-created', (_, child) => child.webContents.once('did-finish-load', created.resolve))
      await run(`$('${target}').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true,clientX:104,clientY:146}))`)
      assert.ok(await run("$('#window-menu').matches(':popover-open')"))
      await run("$('#window-menu button').click()")
      await created.promise
      await until("typeof openChat === 'function'")
      await until(mode === 'orbit' ? "!$('#orbit').hidden" : "!$('main').hidden && !loading")
      assert.equal(views.get(win.webContents).mode, mode)
      assert.equal(views.size, 2)
      const other = win
      if (mode === 'vesta') {
        await send('alpha')
        win = primary
        await send('bravo')
        gates.get('alpha').resolve()
        win = other
        await until('!running')
        assert.ok(await run("!$('#content').textContent.includes('REPLY_bravo')"))
      }
      win = primary
      if (mode === 'orbit') assert.equal(await run('text.value'), 'Vesta draft')
      assert.equal(view.mode, 'vesta')
      const closed = Promise.withResolvers()
      other.once('closed', closed.resolve)
      other.close()
      await closed.promise
      assert.equal(views.size, 1)
      if (mode === 'vesta') {
        assert.ok(await run("running.live.textContent.includes('REPLY_bravo')"))
        gates.get('bravo').resolve()
        await until('!running')
        assert.deepEqual(requests, ['alpha', 'bravo'])
        await run("text.value='Vesta draft';text.oninput()")
      }
    }
    await openWindow('[data-mode=orbit]', 'orbit')
    await openWindow('#brand [popovertarget]', 'vesta')
    await pickMode('orbit')
    await until("!$('#orbit-transition') && !$('#orbit').hidden && $('#o-current').textContent==='Orbit'")
    assert.ok(await run("$('.o-welcome .orbit-band').getTotalLength()>60 && getComputedStyle($('.o-welcome .orbit-mark')).visibility==='visible'"))
    assert.ok(await run("!$('#orbit-flight') && !$('#brand .logo').style.visibility"))
    await shot('Orbit')
    await run("$('#o-connection').click();$('#o-key input').value='dummy-token';$('#o-dialog form').requestSubmit()")
    await until("!$('#o-dialog').open && $('#o-connection').textContent.includes('$10.25')")
    assert.equal(await run("$('#o-quota').textContent"), '60%')
    await run("$('[data-orbit=add]').click()")
    await shot('Orbit-agent')
    await run("$('#o-dialog [name=name]').value='Редактор';$('#o-dialog form').requestSubmit()")
    await until("!$('#o-dialog').open && $('#o-current').textContent==='Редактор'")
    await run("$('[data-orbit=model]').click()")
    await until("!!$('.o-models [data-model]')")
    await run("$('.o-models [data-model] button:last-child').click()")
    await until("!$('#o-dialog').open && $('[data-orbit=model]').textContent==='Orbit Demo'")
    await run("$('[data-orbit=memory]').click();$('#o-dialog textarea').value='Пиши кратко';$('#o-dialog form').requestSubmit()")
    await until("!$('#o-dialog').open")
    await run("$('#o-prompt').value='Проверь текст для **Orbit** и сделай его покороче';$('#o-prompt').oninput();$('#o-preview').click()")
    assert.ok(await run("$('#o-highlight b').textContent==='Orbit' && $('#o-highlight').offsetHeight === $('#o-prompt').offsetHeight"))
    await run("$('[data-orbit=submit]').click()")
    await until("$('.o-meta')?.textContent.includes('0.001')")
    assert.ok(await run("$('#o-highlight').hidden && $('.o-turn .mine b').textContent==='Orbit' && getComputedStyle($('.o-answer th')).fontWeight==='600'"))
    assert.equal(await run("$('.o-answer b').textContent"),'Ответ')
    assert.equal(await run("$('#o-context').textContent"), '49k / 128k')
    await run("$('#o-context').click()")
    assert.equal(await run("$('#o-context').textContent.replaceAll('\\u00a0', ' ')"), '49 072 / 128 000 · 38.3%')
    assert.ok(await run("Math.abs(parseFloat($('#o-context i').style.width)-38.34)<0.01"))
    await shot('Orbit-chat')
    await run("$('#o-chats .o-row').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true}))")
    await renameChat('#o-session-menu [data-orbit=rename]', 'Заметка для команды')
    await until("$('#o-title').textContent === 'Заметка для команды'")
    assert.equal(await run("$('#o-chats .chosen button').title"), 'Заметка для команды')
    const exampleFile = path.join(root, 'Учебная практика.docx')
    fs.writeFileSync(exampleFile, 'fixture')
    const exampleLink = '[Отчёт](</' + exampleFile.replaceAll('\\', '/') + '>)'
    const reveal = shell.showItemInFolder
    let revealed
    try {
      shell.showItemInFolder = file => { revealed = file }
      await run("$('.o-answer').insertAdjacentHTML('beforeend', markdown(" + JSON.stringify(exampleLink) + "))")
      await run("$('.o-answer .file-card').click()")
      for (let i = 0; i < 50 && !revealed; i++) await wait(20)
      assert.equal(revealed, exampleFile)
    } finally {
      shell.showItemInFolder = reveal
      await run("$('.o-answer .file-card')?.remove()")
    }
    await run("$('#o-quota').click()")
    await until("$('#o-usage').matches(':popover-open') && $('#o-usage').textContent.includes('$3 / $5')")
    await shot('Orbit-usage')
    await run("$('#o-usage').hidePopover(); $('#panel').click()")
    assert.ok(await run("$('#orbit').classList.contains('o-folded') && $('#tools').offsetHeight > 0"))
    await run("command('search')")
    assert.ok(await run("document.activeElement === $('#o-find')"))
    await run("command('search'); $('#back').click()")
    await until("!$('.o-answer') && !$('#forward').disabled")
    await run("$('#forward').click()")
    await until("!!$('.o-answer b')")
    assert.equal(view.mode, 'orbit')
    await run("$('#o-prompt').value='Orbit draft';$('#o-prompt').oninput()")
    await pickMode('vesta')
    await until("!$('#orbit-transition') && $('#orbit').hidden")
    assert.ok(await run("!$('#orbit-flight') && getComputedStyle($('#brand .logo')).visibility==='visible'"))
    assert.equal(await run('text.value'), 'Vesta draft')
    assert.equal(view.mode, 'vesta')
    await pickMode('orbit')
    await until("!$('#orbit-transition') && !$('#orbit').hidden && $('#o-prompt').value==='Orbit draft'")
    await run("$('#o-agents button').click()")
    await until("!$('#o-prompt').value && !$('#o-chats button')")
    await run("$('#o-agents .o-row:last-child button').click()")
    await until("$('#o-prompt').value==='Orbit draft' && !!$('.o-answer b')")
    const restored = Promise.withResolvers()
    win.webContents.once('did-finish-load', restored.resolve)
    win.webContents.reload()
    await restored.promise
    await until("!document.querySelector('#orbit').hidden && !!document.querySelector('.o-answer b')")
    assert.ok(await run("$('main').hidden && $('#o-current').textContent==='Редактор'"))
    assert.ok(await run("$('#o-context').textContent.includes('38.3%')"))
    await run("$('[data-orbit=memory]').click()")
    assert.equal(await run("$('#o-dialog textarea').value"),'Пиши кратко')
    await run("$('#o-dialog').close()")
    await pickMode('vesta')
    await until("!$('#orbit-transition') && !$('main').hidden && !loading && $('#orbit').hidden")
    const bridge = await require('./app/orbit-desktop.cjs').desktop(new AbortController(), () => {})
    try {
      assert.equal(bridge.spec.name, 'desktop')
      assert.equal(JSON.parse((await bridge.execute({ action:'finish' }))[0].text).ok, true)
    } finally { bridge.close() }
    mock.close()
    console.log('PASS Orbit connection, agents, catalog, memory, streamed Markdown, costs and isolated drafts')
    return
  }
  const quotaStates = await run(`(() => {
    const row = document.createElement('div')
    row.className = 'account-row'
    row.innerHTML = '<span class="quota-status"></span><span class="quota">' + ringFace + '</span>'
    const badge = row.querySelector('.quota')
    const state = (primary, secondary, now = 0) => {
      paintRing(badge, windows(now, {primary, secondary}))
      return [row.querySelector('.quota-status').textContent, badge.querySelector('span').textContent,
        ...[...badge.querySelectorAll('.remaining')].map(arc => arc.classList.contains('exhausted'))]
    }
    const short = {usedPercent:100,windowDurationMins:300,resetsAt:7200}
    const week = {usedPercent:100,windowDurationMins:10080,resetsAt:172800}
    return [state(short, {...week,usedPercent:35}), state({...short,usedPercent:99},week),
      state(short,week), state({...short, resetsAt:1,usedPercent:99}), state(),
      state(short, undefined, 7200000)]
  })()`)
  assert.deepEqual(quotaStates, [
    ['5 ч · 0%', '2:00', true, false], ['7 д · 0%', '2д', false, true],
    ['5 ч / 7 д · 0%', '2:00', true, true], ['', '1м', false, false],
    ['', '—', false, false], ['', '…', false, false],
  ])
  if (process.env.VESTA_TEST_LOGIN) {
    assert.equal(systemServer.keyring, false)
    const old = path.join(root, 'profiles', 'secondary', 'auth.json')
    loginReady.resolve({ loginId: 'test', authUrl: 'https://auth.openai.com/' })
    await run("manageAccounts();document.querySelector('.protect-login').click()")
    await until("!copyLogin.disabled && loginHint.textContent.includes('Скопируй')")
    assert.ok(loginServer.keyring)
    assert.ok(loginServer.proc.spawnargs.includes('cli_auth_credentials_store="keyring"'))
    assert.equal(privateAttempts.length, 1)
    await run("document.querySelector('#cancel').onclick()")
    assert.equal(fs.readFileSync(old, 'utf8'), '{}')
    assert.equal(await run('active'), 'system')
    await run("login('secondary')")
    assert.equal(privateAttempts.length, 2)
    assert.equal(opened.length, 0)
    // Simulate the CLI completing a secure login and retiring its file.
    fs.unlinkSync(old)
    loginServer.proc.stdout.emit('data', JSON.stringify({
      method: 'account/login/completed', params: { loginId: 'test', success: true },
    }) + '\n')
    await until("active === 'secondary' && !loading && !document.querySelector('#auth').open")
    assert.equal(await run("profiles.find(x=>x.id==='secondary').needsProtection"), false)
    assert.equal(await run("call('copyLoginLink')"), false)
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'profiles.json'))).profiles[1].keyring, true)
    assert.equal(requests.length, 0)
    console.log('PASS legacy account protection, cancellation, fallback, keyring and system profile isolation')
    return
  }
  if (process.env.VESTA_TEST_SYNC) {
    const expected = []
    async function message() {
      const name = 'sync' + expected.length
      const key = await send(name)
      gates.get(name).resolve()
      await until('!running && !loading && !jobs.size')
      expected.push(name)
      return key
    }
    await renameChat('nav [data-action=createFolder]', 'Учёба')
    await until("!!$('nav .empty-folder')")
    await run("$('nav .empty-folder').click()")
    await until("$('#bar strong').textContent.includes('Учёба')")
    const key = await message()
    const folderOfChat = "document.querySelector('nav [data-action=\"go:" + key + "\"]').closest('.folder-block')?.querySelector('.folder .clip').textContent"
    assert.equal(await run(folderOfChat), 'Учёба')
    await run("$('nav .folder').dispatchEvent(new MouseEvent('contextmenu', {bubbles:true}))")
    await renameChat('[data-action^="renameFolder:"]', 'Курс: 2')
    await until(folderOfChat + " === 'Курс: 2'")
    await contextMenu(key)
    await renameChat('[data-action^="renameChat:"]', 'Общий чат')
    await until("$('#bar strong').textContent === 'Общий чат'")
    assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'profiles.json'))).chatTitles[key], 'Общий чат')
    async function switchProfile(target) {
      await run("localStorage.removeItem('vesta.selection.' + id)")
      await run("selectAccount(profiles.find(p=>p.id==='" + target + "'))")
      await until('!loading && !historyToken && !switchView.open')
      assert.deepEqual(await run('[active,id]'), [target, key])
      assert.equal(await run("$('#bar strong').textContent"), 'Общий чат')
      assert.equal(await run("currentChat().title"), 'Общий чат')
      assert.equal(await run(folderOfChat), 'Курс: 2')
      assert.deepEqual(await run('items.map(i=>i.text)'), expected.flatMap(n => ['TEST_' + n, 'REPLY_' + n]))
      assert.deepEqual(requests, expected)
    }
    await switchProfile('secondary')
    await run("act('model:gpt-5.1')")
    await run("changeEffort('high')")
    for (let n = 0; n < 6; n++) await message()
    await switchProfile('system')
    assert.deepEqual(await run('[model,effort]'), ['gpt-5.1', 'high'])
    await message()
    assert.deepEqual(syncInputs.at(-1), expected)
    await switchProfile('secondary')
    await contextMenu(key)
    await run("$('#pop [data-action^=\"moveChat:\"]').click(); $('#pop [data-action^=\"moveTo:\"]').click()")
    assert.equal(await run(folderOfChat), undefined)
    await run(`(() => {
      const source = $('nav .recent-chats [draggable]')
      const target = $('nav .folder')
      const dataTransfer = new DataTransfer()
      source.dispatchEvent(new DragEvent('dragstart', {bubbles:true, dataTransfer}))
      target.dispatchEvent(new DragEvent('drop', {bubbles:true, dataTransfer}))
    })()`)
    assert.equal(await run(folderOfChat), 'Курс: 2')
    await run("$('nav .folder-head .icon').click(); $('#pop .delete-chat').click(); $('#notice [value=accept]').click()")
    await until("!$('nav .folder')")
    assert.equal(await run("currentChat().title"), 'Общий чат')
    assert.equal(await run(folderOfChat), undefined)
    await run(`chats.push({ id: 'imported', title: 'Доклад', project: 'Курс: "А"', cwd: 'original' }); nav()`)
    await run("$('nav .folder-head .icon').click()")
    await renameChat('[data-action^="renameFolder:"]', 'Практика')
    await until("$('nav .folder .clip').textContent === 'Практика'")
    await contextMenu(key)
    await run("$('#pop [data-action^=\"moveChat:\"]').click(); $('#pop [data-action^=\"moveTo:\"]').click()")
    await run("chatFolders = new ChatFolders(getPref('chatFolders', {})); nav()")
    assert.equal(await run(folderOfChat), 'Практика')
    assert.equal(await run("document.querySelectorAll('nav .nested [draggable]').length"), 2)
    await run("$('nav .folder-head .icon').click(); $('#pop .delete-chat').click(); notice.close('accept')")
    await until("!$('nav .folder')")
    await run("chatFolders = new ChatFolders(getPref('chatFolders', {})); nav()")
    assert.equal(await run("document.querySelectorAll('nav .recent-chats [draggable]').length"), 2)
    assert.equal(await run("chats.find(c => c.id === 'imported').cwd"), 'original')
    assert.deepEqual(requests, expected)
    console.log('PASS shared chat and folders across profiles, pagination, model, effort and continuation without extra requests')
    return
  }
  if (process.env.VESTA_TEST_MARKDOWN) {
    const images = require('./app/images.cjs')
    const stream = { threadId: 'fixture' }
    const logo = path.join(__dirname, 'app/build-resources/icon.png')
    const file = path.join(root, 'Заметки (1).txt')
    fs.writeFileSync(file, 'Пример текста')
    const card = '[Заметки проекта](<' + file + '>)'
    const draft = '**Добавь** ещё одну таблицу\n\n' + card
    win.setContentSize(1190, 900)
    await run("$('#content').replaceChildren(); $('#content').append(startTimeline().live)")
    let response = ''
    const push = async text => {
      response += text
      const event = { id: 'm', text, pictures: images.streamPictures(stream, 'm', text) }
      await run("running.receive('delta'," + JSON.stringify(event) + ");running.flushText()")
    }
    await push('*')
    await push('*Прив')
    assert.equal(await run("$('.incoming b').textContent"), 'Прив')
    await push('ет*')
    await push('*! Вот **[пример](https://example.com)** и \x60код\x60.\n\n')
    assert.equal(await run("$('.incoming p').textContent"), 'Привет! Вот пример и код.')
    await run("window.firstBlock=$('.incoming p')")
    await push('| Задача | Статус |\n| --- | ---: |\n| Ссылки | **Готово** |')
    assert.equal(await run("$('.incoming td b').textContent"), 'Готово')
    await run("window.tableBlockNode=$('.incoming table')")
    await push('\n| Таблицы | Готово |\n\n' + card + '\n\n\x60\x60')
    await push('\x60js\nconst answer = 42\n\n// **без форматирования**\n\x60\x60\x60')
    assert.ok(await run("$('.incoming pre').textContent.includes('**без форматирования**')"))
    assert.ok(await run("!!$('.incoming .file-card') && $('.incoming table') === tableBlockNode"))
    await push('\n\n!')
    await push('[Иконка](</' + logo.replaceAll('\\', '/'))
    await push('>)\n\n')
    await until("$('.incoming img')?.naturalWidth > 0")
    assert.equal(await run("$('.incoming .answer-image').dataset.url"), logo.replaceAll('\\', '/'))
    await push('- [Этап.docx](</C:/Учебная ')
    await push('практика/Этап.docx>)\n\n[Папка](</C:/Учебная практика>) · [Архив](/C:/Отчёт.zip)')
    assert.ok(await run("!!$('.incoming .file-card[data-url=\"C:/Учебная практика/Этап.docx\"]')"))
    assert.deepEqual(await run("[...document.querySelectorAll('.incoming .chat-link')].slice(-2).map(a=>a.dataset.url)"),
      ['C:/Учебная практика', 'C:/Отчёт.zip'])
    await push('\n\n')
    await push('1. **Разметка**\n2. Ссылки\n\n> Готово')
    assert.ok(await run("$('.incoming p')===firstBlock && $('.incoming ol li b') && !!$('.incoming blockquote')"))
    await run("text.value=" + JSON.stringify(draft) + "; text.oninput();text.setSelectionRange(3,5);$('#preview-toggle').click()")
    assert.deepEqual(await run("[text.value,text.selectionStart,text.selectionEnd,highlight.textContent,$('#draft-highlight b').textContent]"),
      [draft,3,5,draft,'Добавь'])
    assert.ok(await run("getComputedStyle($('#preview-toggle rect')).fill === getComputedStyle($('#preview-toggle')).color"))
    assert.ok(await run("highlight.offsetHeight === text.offsetHeight && !!$('#draft-highlight .md-link')"))
    await run("text.value+='\\n\\n*Курсив* и ~~правки~~';text.oninput()")
    assert.ok(await run("!!$('#draft-highlight em') && !!$('#draft-highlight s')"))
    const mixed = '# Тест\n**Привет** *курсив* ~~строка~~ \x60код\x60\n\n> цитата\n' +
      ('**жирный** слово '.repeat(24) + '\n').repeat(6) +
      '\x60\x60\x60js\n**без разметки**\n\x60\x60\x60\n<img src=x onerror=alert(1)>\n'
    await run("text.value=" + JSON.stringify(mixed) + ";text.oninput();text.scrollTop=text.scrollHeight")
    await until("highlight.scrollTop===text.scrollTop && text.scrollTop>0")
    assert.ok(await run("!highlight.querySelector('img') && highlight.textContent===text.value"))
    assert.ok(await run("highlight.scrollHeight===text.scrollHeight && highlight.clientWidth===text.clientWidth"))
    await run("$('#preview-toggle').click()")
    assert.ok(await run("highlight.hidden && getComputedStyle($('#preview-toggle rect')).fill==='none'"))
    await run("text.onkeydown(new KeyboardEvent('keydown',{code:'KeyM',shiftKey:true,ctrlKey:true}))")
    assert.ok(await run("!highlight.hidden && text.value===highlight.textContent"))
    assert.ok(await run("!draftHTML('<img onerror=alert(1)> [x](javascript:alert(1))').includes('<img')"))
    assert.ok(await run("!draftHTML('[x](javascript:alert(1))').includes('data-url')"))
    await run("text.value=''; text.oninput()")
    assert.ok(await run('highlight.hidden && !highlight.childElementCount'))
    const result = { id: 'm', text: response, pictures: stream.imageLines.get('m').pictures }
    await run("running.receive('messageEnd'," + JSON.stringify(result) + ")")
    assert.ok(await run("$('.incoming p')===firstBlock && $('.incoming table')===tableBlockNode && !$('.incoming .md-flow')"))
    assert.equal(requests.length, 0)
    if (process.env.VESTA_MARKDOWN_SCREENSHOT) {
      win.setOpacity(0)
      win.showInactive()
      await run("running=null;tools()")
      const sample = '**Дарова** паца\\nСравни *две версии* и отметь изменения в \x600.3.0\x60.'
      await run("text.value='" + sample + "';text.oninput();text.blur()")
      await wait(450)
      const rect = await run("(() => {const r=$('#box').getBoundingClientRect();return {x:Math.floor(r.x)-12,y:Math.floor(r.y)-8,width:Math.ceil(r.width)+24,height:Math.ceil(r.height)+16}})()")
      fs.writeFileSync(process.env.VESTA_MARKDOWN_SCREENSHOT, (await win.webContents.capturePage(rect)).toPNG())
    }
    const raw = '**TEST_alpha**\n\n[Сайт](https://example.com)'
    await run("running=null;files=[];tools();text.value=" + JSON.stringify(raw) + ";text.oninput()")
    await until("!!$('#draft-highlight b')")
    await run('send()')
    await until("running?.turn && running.live.textContent.includes('REPLY_alpha')")
    assert.ok(attachmentRequest.includes(JSON.stringify(raw)))
    assert.ok(await run("highlight.hidden && $('.outgoing .mine b').textContent === 'TEST_alpha'"))
    gates.get('alpha').resolve()
    await until('!running && !loading')
    assert.equal(await run("items.find(i=>i.user).text"), raw)
    console.log('PASS streaming Markdown, inline draft highlighting, caret selection, scrolling, original text and file cards')
    return
  }
  if (process.env.VESTA_TEST_PREVIEW) {
    win.setContentSize(1450, 880)
    const folder = path.join(root, 'Учебная практика')
    fs.mkdirSync(folder)
    const pdf = path.join(folder, 'Пример (1).pdf')
    const slides = path.join(folder, 'Презентация.pptx')
    const zip = path.join(folder, 'Исходники.zip')
    const png = path.join(folder, 'Vesta.png')
    const txt = path.join(folder, 'Заметки.txt')
    const cmd = path.join(folder, 'Запуск.cmd')
    fs.copyFileSync(path.join(__dirname, 'app/build-resources/icon.png'), png)
    fs.writeFileSync(txt, '<b>Привет</b>')
    fs.writeFileSync(cmd, 'echo preview')
    fs.writeFileSync(pdf, await win.webContents.printToPDF({}))
    function xmlArchive(file, entry, xml) {
      const name = Buffer.from(entry)
      const content = Buffer.from(xml)
      const local = Buffer.alloc(30)
      local.writeUInt32LE(0x04034b50)
      local.writeUInt16LE(20, 4)
      local.writeUInt32LE(require('node:zlib').crc32(content), 14)
      local.writeUInt32LE(content.length, 18)
      local.writeUInt32LE(content.length, 22)
      local.writeUInt16LE(name.length, 26)
      const central = Buffer.alloc(46)
      central.writeUInt32LE(0x02014b50)
      local.copy(central, 6, 4)
      const end = Buffer.alloc(22)
      end.writeUInt32LE(0x06054b50)
      end.writeUInt16LE(1, 8)
      end.writeUInt16LE(1, 10)
      end.writeUInt32LE(central.length + name.length, 12)
      end.writeUInt32LE(local.length + name.length + content.length, 16)
      fs.writeFileSync(file, Buffer.concat([local, name, content, central, name, end]))
    }
    xmlArchive(slides, 'ppt/slides/slide1.xml', '<slide><p><t>Первый слайд</t></p></slide>')
    fs.copyFileSync(slides, zip)
    const reply = [
      'Готово. Логотип можно посмотреть [здесь](' + png + '), а все файлы лежат в [папке](' + folder + ').',
      '[Презентация проекта Vesta](' + slides + ')',
      '[Логотип Vesta](' + png + ')',
      '[Исходники](' + zip + ')',
      '[Пример документа](' + pdf + ')',
      '[Заметки](' + txt + ')',
    ].join('\n\n')
    await run("$('#content').innerHTML = userMessageHTML('Покажи материалы по проекту') + itemHTML({text:" + JSON.stringify(reply) + "}, 1)")
    assert.equal(await run("document.querySelectorAll('.file-card').length"), 5)
    const click = i => run("document.querySelectorAll('.file-card')[" + i + "].click()")
    const show = file => run('fileView.open(' + JSON.stringify(file) + ')')
    await click(0)
    await until("$('.file-body pre')?.textContent === 'Слайд 1\\nПервый слайд'")
    await click(2)
    await until("$('.file-entry')?.innerText.includes('slide1.xml')")
    await run("$('.chat-link').click()")
    await until("$('.file-image img')?.naturalWidth > 0")
    await click(1)
    await until("$('.file-image img')?.naturalWidth > 0")
    assert.equal(await run("document.querySelectorAll('.file-tab').length"), 3)
    if (process.env.VESTA_CAPTURE_FILES) {
      win.showInactive()
      await wait(600)
      fs.writeFileSync(path.join(__dirname, 'work/Vesta-file-view.png'), (await win.webContents.capturePage()).toPNG())
    }
    await click(3)
    await until("!!$('.file-body canvas') || !!$('.file-notice')")
    assert.ok(await run("!!$('.file-body canvas')"), await run("$('.file-body').innerText"))
    await click(4)
    await until("$('.file-body pre')?.textContent === '<b>Привет</b>'")
    await show(cmd)
    await until("$('.file-body pre')?.textContent === 'echo preview'")
    assert.equal(await run("!!$('.file-toolbar .external')"), false)
    await show(folder)
    await until("document.querySelectorAll('.file-entry').length === 6")
    await run("$('.file-body input').value = 'zip'; $('.file-body input').oninput()")
    assert.equal(await run("document.querySelectorAll('.file-entry').length"), 1)
    await show(path.join(folder, 'missing.png'))
    await until("$('.file-notice')?.innerText.includes('не найден')")
    await run("$('.file-tab.selected .close').parentElement.click()")
    await until("!!$('.file-entry')")
    const word = path.join(folder, 'Текст.docx')
    const sheet = path.join(folder, 'Расчёт.xlsx')
    xmlArchive(word, 'word/document.xml', '<w:document xmlns:w="urn:test"><w:p><w:t>Отчёт</w:t></w:p></w:document>')
    xmlArchive(sheet, 'xl/worksheets/sheet1.xml', '<worksheet><row r="3"><c r="A3"><v>42</v></c><c r="C3"><v>7</v></c></row></worksheet>')
    const target = file => '(</' + file.replaceAll('\\', '/') + '>)'
    const documents = [
      '- [Исследовательский этап.docx]' + target(word),
      '- [Аналитический этап.docx]' + target(word),
      '',
      '**[Открыть папку]' + target(folder) + '** · [Обновлённый архив]' + target(zip),
    ].join('\n')
    await run("$('#content').innerHTML = itemHTML({text:" + JSON.stringify(documents) + "}, 1)")
    assert.equal(await run("document.querySelectorAll('#content .file-card').length"), 2)
    assert.equal(await run("$('#content b .chat-link').textContent"), 'Открыть папку')
    assert.ok(await run("!$('#content').textContent.includes('](')"))
    await run("$('#content b .chat-link').click()")
    await until("document.querySelectorAll('.file-entry').length === 8")
    await run("document.querySelectorAll('#content .chat-link')[1].click()")
    await until("$('.file-entry')?.innerText.includes('slide1.xml')")
    await click(0)
    await until("$('.file-body pre')?.textContent === 'Отчёт'")
    await show(sheet)
    await until("!!$('.sheet-grid td')")
    assert.deepEqual(await run("[...document.querySelectorAll('.sheet-grid tr')].map(r=>[...r.cells].map(c=>c.textContent))"),
      [['', 'A', 'B', 'C'], ['3', '42', '', '7']])
    const example = [
      'Сравнение', '| Модель | Статус | Баллы |', '| :--- | :---: | ---: |',
      '| **Astra** | [Готово](https://example.com) | 52 |',
      '| Sol | A\\|B | \x60x|y\x60 |', 'Итог', '', '\x60\x60\x60\nA|B\n---|---\n\x60\x60\x60',
    ].join('\r\n')
    await run("$('#content').innerHTML = itemHTML({text:" + JSON.stringify(example) + "}, 1)")
    assert.equal(await run("document.querySelectorAll('#content table').length"), 1)
    assert.equal(await run("$('#content td b').textContent"), 'Astra')
    assert.equal(await run("getComputedStyle($('#content td:has(a)')).textAlign"), 'center')
    assert.equal(await run("getComputedStyle($('#content td:has(code)')).textAlign"), 'right')
    assert.equal(await run("$('#content tbody tr:last-child').textContent"), 'SolA|Bx|y')
    const wide = ['Название', '---', 'Пример'].map(s => Array(20).fill(s).join('|')).join('\n')
    await run("$('#content').innerHTML = itemHTML({text:" + JSON.stringify(wide) + "}, 1)")
    assert.ok(await run("$('#content .table-scroll').scrollWidth > $('#content .table-scroll').clientWidth"))
    assert.ok(await run("$('#feed').scrollWidth <= $('#feed').clientWidth"))
    console.log('PASS Markdown alignment, inline formatting, escaped pipes, wide tables and sparse Excel cells')
    await run("$('.file-panel .expand').parentElement.click()")
    assert.ok(await run("drawer.classList.contains('expanded')"))
    await run("document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}))")
    assert.ok(await run('drawer.hidden && !fileView.current()'))
    console.log('PASS file cards, tabs, image, PDF, Office, ZIP, text, directory, missing and executable files')
    return
  }
  if (process.env.VESTA_TEST_FILES) {
    const pdf = path.join(root, 'Мой отчёт (1).pdf')
    const archive = path.join(root, 'архив.zip')
    const png = path.join(__dirname, 'app/build-resources/icon.png')
    fs.writeFileSync(pdf, '%PDF-1.7\nTEST_BINARY_PAYLOAD\0')
    fs.writeFileSync(archive, Buffer.alloc(512 * 1024))
    await run("act('mode:read')")
    const sheet = path.join(root, 'Таблица.xlsx')
    fs.writeFileSync(sheet, 'PK\0')
    const pickerReady = Promise.withResolvers()
    app.once('browser-window-created', (_,child) => {
      child.webContents.once('did-finish-load', () => pickerReady.resolve(child))
    })
    const selecting = run("act('attach')")
    const picker = await pickerReady.promise
    await picker.webContents.executeJavaScript(`browse(${JSON.stringify(root)})`)
    await picker.webContents.executeJavaScript(`
      document.querySelectorAll('#list button').forEach(button => {
        if (['Таблица.xlsx','архив.zip'].includes(button.textContent)) button.click()
      })
      document.getElementById('accept').click()
    `)
    await selecting
    assert.deepEqual(await run('files.map(f=>f.path).sort()'), [archive, sheet].sort())
    assert.equal(await run("document.querySelectorAll('#attachments .draft-file .file-tile').length"), 2)
    await run("act('remove:1')")
    await run("act('remove:0')")
    assert(fs.existsSync(archive) && fs.existsSync(sheet))
    const debug = win.webContents.debugger
    debug.attach()
    try {
      await run(`document.body.insertAdjacentHTML('beforeend','<input id="fixture" type="file" multiple>')`)
      const { root: doc } = await debug.sendCommand('DOM.getDocument')
      const { nodeId } = await debug.sendCommand('DOM.querySelector', { nodeId: doc.nodeId, selector: '#fixture' })
      await debug.sendCommand('DOM.setFileInputFiles', { nodeId, files: [pdf, archive, png] })
      await run(`(() => {
        const dataTransfer = new DataTransfer()
        for (const f of document.getElementById('fixture').files) dataTransfer.items.add(f)
        text.dispatchEvent(new DragEvent('drop', { bubbles:true, dataTransfer }))
      })()`)
      await until('!attaching')
      assert.deepEqual(await run('files.map(f=>f.path)'),[pdf, archive, png])
    } finally { debug.detach() }
    await run(`(() => {
      const clipboardData = new DataTransfer()
      clipboardData.items.add(new File(['hello'], 'notes.txt'))
      text.dispatchEvent(new ClipboardEvent('paste',{bubbles:true,clipboardData}))
    })()`)
    await until('!attaching')
    const copy = await run('files[3]?.path')
    assert.equal(fs.readFileSync(copy,'utf8'),'hello')
    await run("document.querySelectorAll('#attachments .chat-link')[2].click()")
    await until("$('.file-body pre')?.textContent === 'hello'")
    await run("closeDrawer()")
    await run("act('remove:3')")
    assert.equal(fs.existsSync(copy),false)
    const key = await send('alpha')
    assert(attachmentRequest.includes(pdf.replaceAll('\\','/')))
    assert(attachmentRequest.includes(archive.replaceAll('\\','/')))
    assert(!attachmentRequest.includes('TEST_BINARY_PAYLOAD'))
    assert(attachmentRequest.includes('input_image'))
    gates.get('alpha').resolve()
    await until("!loading && !running && items.some(i=>i.user)")
    const sent = await run('items.find(i=>i.user)')
    assert.equal(sent.text, 'TEST_alpha')
    assert.equal(sent.images.length, 3)
    assert.equal(await run("document.querySelectorAll('.file-chip').length"),2)
    assert.equal(await run("document.querySelectorAll('.message-files img').length"),1)
    const revealed = Promise.withResolvers()
    shell.showItemInFolder = file => revealed.resolve(file)
    await run("document.querySelector('.file-chip').click()")
    await until("!!drawer.querySelector('.file-toolbar .folder')")
    await run("drawer.querySelector('.file-toolbar .folder').parentElement.click()")
    assert.equal(await revealed.promise,pdf)
    assert.equal(await run('id'),key)
    console.log('PASS picker, drop, clipboard, mixed attachments, request and history')
    return
  }
  if (process.env.VESTA_TEST_HISTORY) {
    win.showInactive()
    const stats = await run(`(async () => {
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve))
      items = Array.from({length: 800}, (_, i) => ({
        text: 'Сообщение ' + i + ' — ' + 'Длинная история чата. '.repeat(24),
        user: i % 2 === 0, time: 1700000000 + i,
        steps: i === 1 ? [{kind:'fileChange',changes:[{path:'app/test.js',diff:'+abc'}]}] : []
      }))
      const start = performance.now()
      display(false)
      const render = Math.round(performance.now()-start)
      await frame()
      await frame()
      const nodes = $('#content').querySelectorAll('*').length
      text.focus()
      const delays = []
      let prev = await frame()
      for (let i=0; i<90; i++) {
        document.execCommand('insertText',false,'а')
        const now = await frame()
        delays.push(now-prev)
        prev = now
      }
      delays.sort((a,b)=>a-b)
      return { render, nodes, chars:text.value.length, p95:delays[85], max:delays.at(-1) }
    })()`)
    console.log(stats)
    assert.equal(stats.chars,90)
    assert(stats.nodes < 400)
    assert.equal(await run('changes.length'),1)
    const oldY = await run(`chatFeed.scrollTop=0; window.anchorRow=document.querySelector('.history-page .mine');anchorRow.getBoundingClientRect().top`)
    await until('renderedCount > 12')
    const newY = await run('anchorRow.getBoundingClientRect().top')
    assert(Math.abs(oldY-newY)<2, 'Scroll anchor shifted: '+oldY+' to '+newY)
    await run(`(async () => {
      for (let i=0; i<100 && renderedCount<items.length; i++) {
        chatFeed.scrollTop=0
        await new Promise(resolve=>requestAnimationFrame(resolve))
      }
    })()`)
    assert.equal(await run('renderedCount'),800)
    assert.equal(await run("document.querySelector('.reply').textContent.startsWith('Сообщение 1 —')"),true)
    assert.equal(await run("document.querySelectorAll('.changes').length"),1)
    await run('bottom()')
    await until('renderedCount<=24')
    assert.equal(await run('chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight < 4'), true)
    assert.equal(await run('text.value.length'),90)
    console.log('PASS history paging, scroll anchor, changes and draft')
    return
  }
  if (process.env.VESTA_TEST_COMPUTER) {
    gates.set('alpha', Promise.withResolvers())
    for (const mode of ['full', 'full', 'read', 'full', 'off']) {
      if (mode === 'off') await run("document.querySelector('#computer').click()")
      else await run("act('mode:" + mode + "')")
      await run("text.value='TEST_alpha FOLLOW_UP';send()")
      await until('!loading && !running')
      assert.equal(await run('notice.open'), false)
    }
    assert.deepEqual(desktopTools, [true, true, false, true, false])
    console.log('PASS automatic Computer Use, mode isolation and opt-out')
    return
  }
  await run("act('mode:full')")
  const fill = "getComputedStyle(document.querySelector('#computer .monitor')).fill"
  await until(fill + " === getComputedStyle(document.querySelector('#computer')).color")
  await run("document.querySelector('#computer').click()")
  await until(fill + " === 'rgba(0, 0, 0, 0)'")
  await run("document.querySelector('#computer').click()")
  await run("act('mode:read')")
  const heights = await run(`['', 'a', 'a\\nb\\nc', 'a\\n'.repeat(30), '/', ''].map(value => {
    text.value = value
    text.dispatchEvent(new Event('input'))
    return [text.offsetHeight, commands.hidden]
  })`)
  assert.equal(heights[0][0], heights[1][0])
  assert(heights[2][0] > heights[1][0])
  assert.equal(heights[3][0], 160)
  assert.equal(heights[4][1], false)
  assert.deepEqual(heights[5], heights[0])
  await run("act('model:gpt-5.1')")
  await run("changeEffort('high')")
  const a = await send('alpha')
  const png = fs.readFileSync(path.join(__dirname, 'app/build-resources/icon.png')).toString('base64')
  await run(
    "addFiles([new File([Uint8Array.fromBase64('" + png + "')], 'preview.png', {type:'image/png'})])",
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
  assert.deepEqual(await run("Array.from(pop.querySelectorAll('button:disabled'), b=>b.dataset.action.split(':')[0])"),
    ['fork', 'exportSession', 'deleteChat'])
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
  await run(
    "running.receive('step',{id:'desktop',kind:'mcpToolCall',desktop:true,label:'Computer Use',done:false})",
  )
  assert.equal(await run("document.querySelector('#computer').classList.contains('controlling')"), true)
  await run("running.receive('step',{id:'desktop',kind:'mcpToolCall',desktop:true,label:'Paint',done:true})")
  assert.equal(await run("desktopTask() === running && !running.desktopTimer"), true)
  await run("running.receive('messageEnd',{id:'end',phase:'commentary',text:'::browser-complete{}'})")
  assert.equal(await run("!!desktopTask()"), false)
  await run(`(() => {
    const timer = window.setTimeout
    try {
      window.setTimeout = (fn, delay) => timer(fn, delay === 30000 ? 1 : delay)
      running.receive('step',{id:'next',kind:'mcpToolCall',desktop:true,label:'Paint',done:false})
    } finally { window.setTimeout = timer }
  })()`)
  await until("running.desktopSlow && running.live.querySelector('.liveTrace').textContent.includes('монитор')")
  await run("running.receive('step',{id:'next',kind:'mcpToolCall',desktop:true,label:'Paint',done:true,needsInput:true,status:'failed'})")
  assert.equal(await run("document.querySelector('#toast').textContent.includes('Проверь последнее действие')"), true)
  assert.equal(await run("!running.desktopTimer && !running.desktopSlow"), true)
  await run("document.querySelector('#computer').click()")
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
  assert.equal(privateAttempts.length, 0)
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
