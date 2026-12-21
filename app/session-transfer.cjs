const fs = require('node:fs/promises')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { finished } = require('node:stream/promises')

const limit = 128 * 1024 * 1024
const format = 'vesta.session'
function check(ok) {
  if (!ok) throw Error('Некорректный файл сессии Vesta')
}
function string(value, max = limit) {
  check(typeof value === 'string' && value.length <= max)
  return value
}
function number(value) {
  if (value == null) return null
  check(Number.isFinite(value) && value >= 0)
  return value
}
function image(value) {
  check(typeof value === 'string' && value.length <= 28 * 1024 * 1024 &&
    /^data:image\/(?:jpeg|png|gif|webp|avif);base64,[A-Za-z0-9+/]+={0,2}$/i.test(value))
  return value
}
function steps(list = []) {
  check(Array.isArray(list))
  return list.map(s => {
    check(s && typeof s === 'object')
    if (s.kind === 'commentary') return { kind: 'commentary', text: string(s.text) }
    const step = {
      kind: string(s.kind ?? 'tool', 80), label: string(s.label ?? 'Действие'),
      status: string(s.status ?? '', 80), durationMs: number(s.durationMs),
    }
    check(!Object.hasOwn(Object.prototype, step.kind))
    if (['read', 'search', 'listFiles'].includes(s.action?.type)) {
      step.action = { type: s.action.type }
      for (const field of ['name', 'path', 'query'])
        if (typeof s.action[field] === 'string') step.action[field] = s.action[field]
    }
    if (s.output) step.output = string(s.output)
    if (s.changes) {
      check(Array.isArray(s.changes))
      step.changes = s.changes.map(c => ({
        path: string(c?.path), diff: string(c.diff ?? ''), kind: { type: string(c.kind?.type ?? 'update', 32) },
      }))
    }
    return step
  })
}

// Build a fresh object. Never restore provider configuration, tool calls or permission settings.
function parse(data) {
  if (data?.format !== format || data.version !== 1) throw Error('Выбери JSON сессии Vesta или Orbit версии 1')
  check(['vesta', 'orbit'].includes(data.source))
  check(Array.isArray(data.turns) && data.turns.length > 0 && data.turns.length <= 50000)
  const turns = data.turns.map(t => {
    check(t && typeof t === 'object' && Array.isArray(t.images ?? []))
    const turn = {
      prompt: string(t.prompt), reply: string(t.reply), images: (t.images ?? []).map(image),
      issue: string(t.issue ?? ''), model: string(t.model ?? '', 256), provider: string(t.provider ?? '', 48),
      time: number(t.time), duration: number(t.duration), steps: steps(t.steps),
      tokens: number(t.tokens), cost: number(t.cost), context_tokens: number(t.context_tokens),
    }
    check(!!(turn.prompt.trim() || turn.reply.trim() || turn.images.length || turn.steps.length))
    check(turn.issue !== 'pending')
    check(turn.time == null || (Number.isSafeInteger(turn.time) && turn.time < 253402300800))
    for (const value of [turn.tokens, turn.duration, turn.context_tokens])
      check(value == null || Number.isSafeInteger(value))
    return turn
  })
  return {
    format, version: 1, source: data.source, title: string(data.title, 1024).trim() || 'Новый чат',
    model: string(data.model ?? '', 256), effort: string(data.effort ?? '', 48), turns,
  }
}

function fromVesta(entry, history) {
  const turns = []
  for (const item of history.items) {
    if (item.user) {
      const images = [], refs = []
      for (const source of item.images || []) {
        if (source.startsWith('data:image/')) images.push(source)
        else refs.push(source)
      }
      const prompt = [item.text, ...refs.map(file => '[Вложение] ' + file)].filter(Boolean).join('\n')
      turns.push({ prompt, reply: '', images, time: item.time })
    } else {
      let turn = turns.at(-1)
      if (!turn) turns.push(turn = { prompt: '', reply: '' })
      turn.reply = [turn.reply, item.text].filter(Boolean).join('\n\n')
      turn.steps = [...(turn.steps || []), ...(item.steps || [])]
      turn.duration = item.duration
      turn.tokens = history.tokens?.[item.turnId]
      if (item.portable) {
        const { cost, context_tokens, model, provider, issue } = item.portable
        Object.assign(turn, { cost, context_tokens, model, provider, issue })
      }
    }
  }
  if (!turns.length) throw Error('Нет сообщений для экспорта')
  if (history.usage?.used != null) turns.at(-1).context_tokens = history.usage.used
  return parse({ format, version: 1, source: 'vesta', title: entry.title, model: entry.model, effort: entry.effort, turns })
}
function fromOrbit(orbit, id) {
  const chat = orbit.get('SELECT * FROM chats WHERE id=?', id)
  if (!chat) throw Error('Чат не найден')
  if (orbit.jobs.has(id)) throw Error('Дождись завершения ответа')
  const turns = orbit.history(id)
  return parse({ format, version: 1, source: 'orbit', title: chat.title, model: turns.at(-1)?.model, turns })
}
function toOrbit(orbit, agentId, data) {
  const agent = orbit.get('SELECT id FROM agents WHERE id=?', agentId)
  if (!agent) throw Error('Агент не найден')
  const chat = randomUUID()
  orbit.db.exec('BEGIN IMMEDIATE')
  try {
    orbit.run('INSERT INTO chats VALUES (?,?,?,?)', chat, agent.id, data.title, Date.now())
    const insert = orbit.db.prepare('INSERT INTO turns (chat,prompt,reply,model,provider,tokens,context_tokens,cost,issue,imported) VALUES (?,?,?,?,?,?,?,?,?,?)')
    for (const t of data.turns) {
      const extra = JSON.stringify({ images: t.images, steps: t.steps, time: t.time, duration: t.duration })
      insert.run(chat, t.prompt, t.reply, t.model || data.model, t.provider || (data.source === 'vesta' ? 'Codex' : 'Orbit'),
        t.tokens, t.context_tokens, t.cost, t.issue, extra)
    }
    orbit.db.exec('COMMIT')
    return chat
  } catch (e) {
    orbit.db.exec('ROLLBACK')
    throw e
  }
}

async function readFile(file) {
  const stat = await fs.stat(file)
  if (!stat.isFile() || stat.size > limit) throw Error('Выбери файл сессии до 128 МБ')
  let data
  try { data = JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, '')) }
  catch { throw Error('Не удалось прочитать JSON сессии') }
  return parse(data)
}

async function writeFile(dir, session) {
  const title = session.title.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g,' ').slice(0, 80).trim()
  const file = path.join(dir, 'Vesta - ' + title + ' - ' + randomUUID().slice(0, 8) + '.json')
  const json = JSON.stringify(session, null, 2)
  if (Buffer.byteLength(json) > limit) throw Error('Размер сессии превышает 128 МБ')
  const handle = await fs.open(file, 'wx', 0o600)
  try {
    await handle.writeFile(json)
    await handle.close()
    return file
  } catch (error) {
    await handle.close().catch(() => {})
    await fs.unlink(file).catch(() => {})
    throw error
  }
}

// Rebuild a local rollout from visible messages. Use fresh IDs and the destination workspace.
async function toVesta(server, workspace, data, selection = {}, version = 'unknown') {
  const threadId = randomUUID()
  const now = new Date()
  const local = new Date(+now - now.getTimezoneOffset() * 60000).toISOString()
  const dir = path.join(server.home, 'sessions', ...local.slice(0, 10).split('-'))
  await fs.mkdir(dir, { recursive: true })
  await fs.mkdir(workspace, { recursive: true })
  const file = path.join(dir, 'rollout-' + local.slice(0, 19).replaceAll(':', '-') + '-' + threadId + '.jsonl')
  const temp = file + '.part'
  const out = require('node:fs').createWriteStream(temp, { flags: 'wx', mode: 0o600 })
  let ordinal = 0
  const write = async (type, payload, extra) => {
    const row = { timestamp: now.toISOString(), ordinal: ordinal++, type, payload, ...extra }
    if (!out.write(JSON.stringify(row) + '\n')) await once(out, 'drain')
  }
  const done = finished(out)
  done.catch(() => {})
  try {
    await once(out, 'open')
    await write('session_meta', {
      id: threadId, session_id: threadId, timestamp: now.toISOString(), cwd: workspace,
      originator: 'vesta', cli_version: version, source: 'vscode',
    })
    for (const t of data.turns) {
      const turn_id = 'vesta-' + randomUUID()
      const { steps, tokens, cost, context_tokens, model, provider, issue, duration } = t
      await write('event_msg', { type: 'task_started', turn_id, started_at: t.time ?? Math.floor(+now / 1000) },
        { vesta: { steps, tokens, cost, context_tokens, model, provider, issue, duration } })
      if (t.prompt || t.images.length) {
        const content = t.images.map(image_url => ({ type: 'input_image', image_url }))
        if (t.prompt) content.push({ type: 'input_text', text: t.prompt })
        await write('response_item', { type: 'message', role: 'user', content })
        await write('event_msg', { type: 'user_message', message: t.prompt, images: t.images, local_images: [], text_elements: [] })
      }
      if (t.reply) {
        await write('response_item', { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: t.reply }] })
        await write('event_msg', { type: 'agent_message', message: t.reply })
      }
      await write('event_msg', { type: 'task_complete', turn_id, last_agent_message: t.reply, duration_ms: t.duration })
    }
    out.end()
    await done
    await fs.rename(temp, file)
  } catch (error) {
    out.destroy()
    await done.catch(() => {})
    await fs.unlink(temp).catch(() => {})
    throw error
  }
  try {
    const { thread } = await server.call('thread/resume', {
      threadId, path: file, cwd: workspace, sandbox: 'read-only', excludeTurns: true,
      model: selection.model || undefined, config: selection.effort ? { model_reasoning_effort: selection.effort } : {},
    })
    check(thread.id === threadId)
    await server.call('thread/name/set', { threadId, name: data.title.replace(/\s+/g, ' ').slice(0, 180) })
    return threadId
  } catch (error) {
    await server.call('thread/delete', { threadId }).catch(() => fs.unlink(file).catch(() => {}))
    throw error
  } finally {
    await server.call('thread/unsubscribe', { threadId }).catch(() => {})
  }
}

module.exports = { parse, fromVesta, fromOrbit, toVesta, toOrbit, readFile, writeFile }
