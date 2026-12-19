const fs = require('node:fs')
const path = require('node:path')
const { createInterface } = require('node:readline')

function message(event) {
  const item = event.item
  if (event.type === 'item_completed' && ['UserMessage', 'AgentMessage'].includes(item?.type)) {
    if (!Array.isArray(item.content)) return
    return {
      user: item.type === 'UserMessage',
      text: item.content.map((part) => part?.text || '[Вложение]').join('\n'),
    }
  }
}

async function metadata(file, root, withItems = false) {
  const data = { items: [], tokens: {}, usage: null }
  if (!file?.endsWith('.jsonl') || !root) return data
  const legacy = []
  let previous = 0
  let turn
  try {
    const source = await fs.promises.realpath(file)
    const relative = path.relative(await fs.promises.realpath(root), source)
    if (relative.startsWith('..') || path.isAbsolute(relative)) return data

    const lines = createInterface({ input: fs.createReadStream(source), crlfDelay: Infinity })
    for await (const line of lines) {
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
        if (item) data.items.push(item)
        else if (['user_message', 'agent_message'].includes(event.type))
          legacy.push({ user: event.type === 'user_message', text: event.message })
      }
    }
  } catch (error) {
    if (!['ENOENT', 'EACCES', 'EPERM'].includes(error.code)) throw error
  }
  if (!data.items.length) data.items = legacy
  return data
}

module.exports = { metadata }
