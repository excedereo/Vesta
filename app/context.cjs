const fs = require('node:fs/promises')
const path = require('node:path')

const positive = (n) => Number.isSafeInteger(n) && n > 0
function effectiveWindow(entry, override) {
  const size = positive(override) ? override : entry?.context_window
  const percent = entry?.effective_context_window_percent
  if (!positive(size) || !positive(percent) || percent > 100) return null
  return Math.floor((size * percent) / 100)
}

// The CLI model list currently omits window sizes. Use its per-profile
// catalog only for estimates. The thread usage event is authoritative.
async function catalog(server) {
  const data = []
  let cursor = null
  do {
    const page = await server.call('model/list', { cursor, limit: 100 })
    data.push(...page.data.filter((m) => !m.hidden))
    cursor = page.nextCursor
  } while (cursor)
  let entries = new Map()
  try {
    const cache = JSON.parse(await fs.readFile(path.join(server.home, 'models_cache.json'), 'utf8'))
    entries = new Map(cache.models.map((m) => [m.slug, m]))
  } catch {
    /* Custom providers may not have a model cache. */
  }
  let override
  try {
    const { config } = await server.call('config/read', { includeLayers: false })
    override = config.model_context_window ?? config.modelContextWindow
  } catch {
    /* Older servers may not implement config/read. */
  }
  const models = data.map((m) => {
    const entry = entries.get(m.model) ?? entries.get(m.id)
    const standard = effectiveWindow(entry, override)
    const max = entry?.max_context_window
    const extended = positive(max) ? effectiveWindow(entry, max) : null
    const available = !!standard && extended > standard
    return {
      model: m.model,
      name: m.displayName,
      default: m.isDefault,
      fastTier:
        m.serviceTiers?.find((tier) => tier.id === 'priority' || tier.name === 'Fast')?.id ??
        (m.additionalSpeedTiers?.includes('fast') ? 'priority' : null),
      effort: m.defaultReasoningEffort,
      efforts: m.supportedReasoningEfforts.map((x) => x.reasoningEffort),
      window: standard,
      extended: available ? extended : null,
      maxTokens: available ? max : null,
    }
  })
  // Presentation only. Keep older IDs available to resume existing conversations.
  const families = new Map()
  for (const m of models) {
    const match = /^gpt-(\d+(?:\.\d+)*)-([a-z][a-z0-9-]*)$/i.exec(m.model)
    if (!match) continue
    const [, version, family] = match
    const key = family.toLowerCase()
    const group = families.get(key) ?? []
    group.push({ m, version })
    families.set(key, group)
  }
  for (const group of families.values()) {
    group.sort((a, b) => b.version.localeCompare(a.version, 'en', { numeric: true }))
    for (const { m } of group.slice(1)) m.older = true
  }
  server.contextModels = new Map(models.map((m) => [m.model, m]))
  return models
}

function compactLimit(server, model, extended, percent) {
  const entry = server.contextModels?.get(model)
  const size = extended ? entry?.extended : entry?.window
  return positive(size) && [80, 90].includes(percent) ? Math.floor((size * percent) / 100) : null
}

// A loaded thread ignores new config on resume. Detach this client's idle
// subscription before changing its window, retaining the original rollout.
async function prepareWindow(server, id, model, extended, limit = null) {
  const requested = extended ? server.contextModels?.get(model)?.maxTokens : null
  if (extended && !positive(requested)) throw Error('Codex не сообщил максимальный размер окна этой модели')
  server.threadWindows ??= new Map()
  server.compactLimits ??= new Map()
  if (
    id &&
    server.threadWindows.has(id) &&
    (server.threadWindows.get(id) !== requested || (server.compactLimits.get(id) ?? null) !== limit)
  ) {
    await server.call('thread/unsubscribe', { threadId: id })
    server.threadWindows.delete(id)
    server.compactLimits.delete(id)
  }
  return requested
}
module.exports = { catalog, effectiveWindow, prepareWindow, compactLimit }
