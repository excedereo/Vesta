const fs = require('node:fs/promises')
const path = require('node:path')
const source = 'https://raw.githubusercontent.com/excedereo/Vesta/main/app/ratings.json'
const metric = 'artificial-analysis-intelligence-index'
const ttl = 12 * 60 * 60 * 1000
const efforts = new Set(['none', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent'])
const isGPT = (id) => /^gpt-\d+(?:\.\d+)*-[a-z][a-z0-9-]*$/.test(id)
const isClaude = (id) => /^claude-[a-z]+-\d+(?:-\d+)?$/.test(id)

function validate(data) {
  if (
    data?.schema !== 2 ||
    data.metric !== metric ||
    !/^\d{4}-\d\d-\d\d$/.test(data.updated) ||
    !Number.isFinite(Date.parse(data.updated)) ||
    !Array.isArray(data.rows) ||
    data.rows.length > 2000
  )
    throw Error('Invalid benchmark schema')
  const seen = new Set()
  const rows = data.rows.map(({ id, effort, score }) => {
    const key = id + ':' + effort
    if (
      typeof id !== 'string' ||
      id.length > 80 ||
      (!isGPT(id) && !isClaude(id)) ||
      !efforts.has(effort) ||
      !Number.isFinite(score) ||
      score < 0 ||
      score > 100 ||
      seen.has(key)
    )
      throw Error('Invalid benchmark entry')
    seen.add(key)
    return { id, effort, score }
  })
  if (!rows.some((r) => isGPT(r.id)) || !rows.some((r) => isClaude(r.id))) throw Error('Missing model family')
  return { schema: 2, metric, updated: data.updated, rows }
}

async function download(url, limit) {
  const response = await fetch(url, { signal: AbortSignal.timeout(9000) })
  if (!response.ok) throw Error('HTTP ' + response.status)
  const chunks = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    if (size > limit) throw Error('Benchmark file too large')
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
async function latest() {
  return download(source, 256 * 1024)
}

async function refresh(root, emit, load = latest) {
  const file = path.join(root, 'model-ratings.json')
  let previous = validate(require('./ratings.json'))
  let checked = 0
  try {
    const cache = JSON.parse(await fs.readFile(file, 'utf8'))
    const saved = validate(cache.data)
    if (saved.updated >= previous.updated) {
      previous = saved
      checked = cache.checked
    }
  } catch {}
  emit('ratings', previous)
  const age = Date.now() - checked
  if (age >= 0 && age < ttl) {
    emit('log', 'Рейтинги моделей · кеш от ' + previous.updated)
    return
  }
  emit('log', 'Обновление данных о моделях…')
  try {
    const data = validate(await load())
    if (data.updated < previous.updated) throw Error('Outdated snapshot')
    await fs.writeFile(file + '.tmp', JSON.stringify({ checked: Date.now(), data }))
    await fs.rename(file + '.tmp', file)
    emit('ratings', data)
    emit('log', 'Artificial Analysis · ' + data.updated)
  } catch {
    emit('log', 'Рейтинги недоступны · локальные данные от ' + previous.updated)
  }
}
module.exports = { refresh, validate }
