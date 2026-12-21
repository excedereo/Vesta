const fs = require('node:fs')
const { userMessage } = require('./images.cjs')
const path = require('node:path')
const { createInterface } = require('node:readline')
const { createZstdDecompress } = require('node:zlib')

// Codex can compress idle sessions while an older index still points at the .jsonl.
async function transcriptPath(file) {
  if (!file?.endsWith('.jsonl') && !file?.endsWith('.jsonl.zst')) return null
  try {
    return await fs.promises.realpath(file)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
    return fs.promises.realpath(file.endsWith('.zst') ? file.slice(0, -4) : file + '.zst')
  }
}

function message(event) {
  const item = event.item
  if (event.type === 'item_completed' && ['UserMessage', 'AgentMessage'].includes(item?.type)) {
    if (!Array.isArray(item.content)) return
    if (item.type === 'UserMessage') return userMessage(item.content)
    return {
      user: false,
      text: item.content.map((part) => part?.text || '[Вложение]').join('\n'),
    }
  }
}

function appendMessage(items, item, phase) {
  const previous = items.at(-1)
  const pending = previous?.steps && !previous.text
  if (!item.user && phase === 'commentary') {
    if (!item.text?.trim()) return
    const note = { kind: 'commentary', text: item.text }
    if (pending) previous.steps.push(note)
    else items.push({ user: false, text: '', steps: [note] })
  } else if (!item.user && pending) previous.text = item.text
  else items.push(item)
}

async function metadata(file, root, withItems = false, stale = () => false) {
  const data = { items: [], tokens: {}, usage: null }
  if (!root) return data
  const legacy = []
  let input, stream
  let previous = 0
  let turn
  try {
    const source = await transcriptPath(file)
    if (!source) return data
    const relative = path.relative(await fs.promises.realpath(root), source)
    if (relative.startsWith('..') || path.isAbsolute(relative)) return data

    if (stale()) return data
    stream = fs.createReadStream(source)
    input = stream
    if (source.endsWith('.zst')) {
      input = stream.pipe(createZstdDecompress())
      stream.on('error', (error) => input.destroy(error))
    }
    const lines = createInterface({ input, crlfDelay: Infinity })
    for await (const line of lines) {
      if (stale()) return data
      if (!withItems && !line.includes('"token_count"') && !line.includes('"task_started"')) continue
      let record
      try {
        record = JSON.parse(line)
      } catch {
        // The CLI may still be writing the last line.
        continue
      }
      if (record?.type !== 'event_msg' || !record.payload) continue
      const event = record.payload
      if (event.type === 'task_started') {
        turn = event.turn_id
        if (record.vesta && typeof turn === 'string' && turn.startsWith('vesta-')) {
          data.imported ??= new Map()
          data.imported.set(turn, record.vesta)
          if (record.vesta.tokens != null) data.tokens[turn] = record.vesta.tokens
          if (record.vesta.context_tokens != null) data.usage = { used: record.vesta.context_tokens, imported: true }
        }
      } else if (event.type === 'token_count' && event.info) {
        const { total_token_usage, last_token_usage, model_context_window } = event.info
        const total = total_token_usage?.total_tokens
        const used = last_token_usage?.total_tokens
        if (Number.isFinite(used)) data.usage = { used, window: model_context_window }
        if (!Number.isFinite(total)) continue
        if (turn && total > previous) data.tokens[turn] = (data.tokens[turn] || 0) + total - previous
        previous = total
      } else if (withItems) {
        const item = message(event)
        if (item) appendMessage(data.items, item, event.item.phase ?? event.phase)
        else if (['user_message', 'agent_message'].includes(event.type))
          appendMessage(
            legacy,
            {
              user: event.type === 'user_message',
              text: event.message,
              ...(event.local_images?.length ? { images: event.local_images } : {}),
            },
            event.phase,
          )
      }
    }
  } catch (error) {
    if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) throw error
  } finally {
    input?.destroy()
    stream?.destroy()
  }
  if (!data.items.length) data.items = legacy
  return data
}

module.exports = { metadata, transcriptPath }
