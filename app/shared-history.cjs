const fs = require('node:fs/promises')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { transcriptPath } = require('./preview.cjs')
const { chatTitle, isGreeting } = require('./chat-title.cjs')

function latest(files, pattern) {
  return files.filter(name => pattern.test(name)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
}

// Each CODEX_HOME projects the shared rollout into its own SQLite database.
// Compare offsets only for the same on-disk transcript, never by profile login time.
async function projections(home, root, entries) {
  const rows = new Map()
  let state, history
  try {
    if (await fs.realpath(path.join(home, 'sessions')) !== root) return rows
    const files = await fs.readdir(home)
    const db = latest(files, /^state_\d+\.sqlite$/)
    const turns = latest(files, /^thread_history_\d+\.sqlite$/)
    if (!db || !turns) return rows
    const file = path.join(home, turns)
    state = new DatabaseSync(path.join(home, db), { readOnly: true })
    history = new DatabaseSync(file, { readOnly: true })
    const thread = state.prepare(
      'SELECT rollout_path, updated_at, recency_at, model, reasoning_effort FROM threads WHERE id=? AND archived=0',
    )
    const progress = history.prepare(
      'SELECT next_rollout_byte_offset AS offset FROM thread_history_projection_state WHERE thread_id=?',
    )
    for (const [id, entry] of entries) {
      if (!entry.path) continue
      const meta = thread.get(id)
      if (!meta?.rollout_path) continue
      const offset = progress.get(id)?.offset || 0
      rows.set(id, { file, home, offset, ...meta })
    }
  } catch {
    // Older CLI versions may not have a paginated history index.
  } finally {
    history?.close()
    state?.close()
  }
  return rows
}

async function sharedIndex(entries, active, homes, shared) {
  const selected = new Map()
  if (!shared || !entries.size) return selected
  const root = await fs.realpath(shared).catch(() => null)
  if (!root) return selected
  const sources = await Promise.all([...new Set([active, ...homes])].map(home => projections(home, root, entries)))
  for (const [id, entry] of entries) {
    const rows = sources.map(source => source.get(id)).filter(Boolean)
    if (!rows.length) continue
    const local = sources[0].get(id)
    if (local) selected.set(id, local)
    const others = rows.filter(row => row.offset > (local?.offset || 0)).sort((a, b) => b.offset - a.offset)
    if (!others.length) continue
    const actual = await transcriptPath(entry.path).catch(() => null)
    if (!actual) continue
    const relative = path.relative(root, actual)
    if (relative.startsWith('..') || path.isAbsolute(relative)) continue
    for (const row of others) {
      const candidate = await transcriptPath(row.rollout_path).catch(() => null)
      if (candidate !== actual) continue
      selected.set(id, row)
      break
    }
  }
  return selected
}

// Read the opening exchange from the most complete local projection. Skip tool
// output and image payloads, and keep the preview if the index isn't ready yet.
function refineTitles(entries, sources) {
  const groups = new Map()
  for (const [id, source] of sources) {
    const entry = entries.get(id)
    if (entry?.titleSeed == null || !source.offset) continue
    if (!groups.has(source.file)) groups.set(source.file, [])
    groups.get(source.file).push(entry)
  }
  for (const [file, group] of groups) {
    let db
    try {
      db = new DatabaseSync(file, { readOnly: true })
      const read = db.prepare(
        "SELECT item_type, CASE WHEN length(CAST(item_json AS BLOB)) <= 131072 THEN item_json END AS body " +
        "FROM thread_items WHERE thread_id=? AND item_type IN ('userMessage','agentMessage') ORDER BY rollout_ordinal LIMIT 16",
      )
      for (const entry of group) {
        let prompt = entry.titleSeed
        for (const row of read.iterate(entry.id)) {
          if (!row.body) continue
          const item = JSON.parse(row.body)
          if (row.item_type === 'userMessage') {
            if (!prompt || isGreeting(prompt)) {
              const text = item.content?.find(part => part.type === 'text')?.text
              if (text) prompt = text
            }
          } else if (item.phase !== 'commentary' && item.text && prompt && !isGreeting(prompt)) {
            entry.title = chatTitle(prompt, item.text)
            entry.titleSeed = undefined
            break
          }
        }
      }
    } catch {
      // Older versions may lack the item index.
    } finally { db?.close() }
  }
}

function sharedPage(source, id, cursor, limit) {
  const db = new DatabaseSync(source.file, { readOnly: true })
  try {
    db.exec('BEGIN')
    const turns = db.prepare(
      'SELECT turn_id, rollout_ordinal, started_at, duration_ms, error_json FROM thread_turns ' +
      'WHERE thread_id=? AND rollout_ordinal < ? ORDER BY rollout_ordinal DESC LIMIT ?',
    ).all(id, cursor ?? Number.MAX_SAFE_INTEGER, limit + 1)
    const more = turns.length > limit
    if (more) turns.pop()
    const items = db.prepare(
      'SELECT item_json FROM thread_items WHERE thread_id=? AND turn_id=? AND item_type != ? ORDER BY rollout_ordinal',
    )
    const data = turns.map(t => ({
      id: t.turn_id,
      startedAt: t.started_at,
      durationMs: t.duration_ms,
      error: t.error_json ? JSON.parse(t.error_json) : null,
      items: items.all(id, t.turn_id, 'reasoning').map(row => JSON.parse(row.item_json)),
    }))
    return { data, nextCursor: more ? turns.at(-1).rollout_ordinal : null }
  } finally {
    db.close()
  }
}

module.exports = { sharedIndex, sharedPage, refineTitles }
