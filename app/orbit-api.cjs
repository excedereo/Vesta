const endpoints = new Map([
  ['OpenRouter', 'https://openrouter.ai/api/v1'],
  ['OpenAI', 'https://api.openai.com/v1'],
  ['Ollama', 'http://127.0.0.1:11434/v1'],
])

async function request(provider, path, key, body, signal) {
  const base = endpoints.get(provider)
  if (!base) throw Error('Неизвестный провайдер')
  const headers = { 'Content-Type': 'application/json' }
  if (provider !== 'Ollama' && key) headers.Authorization = 'Bearer ' + key
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET', headers, redirect: 'error',
    body: body && JSON.stringify(body), signal,
  }).catch(() => {
    throw Error(provider === 'Ollama' ? 'Проверь, запущена ли Ollama' : 'Не удалось подключиться к ' + provider)
  })
  if (!response.ok) {
    await response.body?.cancel()
    const details = {
      400: 'Проверь модель, размер контекста и поддержку инструментов',
      401: 'Проверь API-ключ', 402: 'Недостаточно средств', 403: 'Доступ запрещён',
      404: 'Модель недоступна', 429: 'Достигнут лимит запросов',
    }
    throw Error(provider + ' · ' + response.status + ' · ' + (details[response.status] || 'Ошибка сервиса'))
  }
  return response
}

async function catalog(provider, key) {
  const response = await request(provider, '/models', key, null, AbortSignal.timeout(15000))
  const { data } = await response.json()
  return data.filter(m => typeof m.id === 'string' &&
    (!m.architecture?.output_modalities || m.architecture.output_modalities.includes('text')))
    .map(m => ({
      id: m.id, name: m.name || m.id, context: Number.isSafeInteger(m.context_length) && m.context_length > 0 ? m.context_length : null,
      input: m.pricing?.prompt, output: m.pricing?.completion,
      tools: m.supported_parameters?.includes('tools'),
    }))
}

const amount = value => Number.isFinite(value) ? value : null

async function credit(key) {
  const response = await request('OpenRouter', '/key', key, null, AbortSignal.timeout(12000))
  const { data } = await response.json()
  const budget = data.effective_budget
  const free = data.free_model_daily_requests
  return {
    remaining: amount(data.limit_remaining), limit: amount(data.limit),
    reset: ['daily', 'weekly', 'monthly'].includes(data.limit_reset) ? data.limit_reset : null,
    used: amount(data.usage), today: amount(data.usage_daily),
    week: amount(data.usage_weekly), month: amount(data.usage_monthly),
    budget: amount(budget?.remaining_usd) == null ? null : {
      remaining: budget.remaining_usd, limit: amount(budget.limit_usd),
      reset: amount(Date.parse(budget.resets_at)),
    },
    free: amount(free?.remaining) == null ? null : {
      remaining: free.remaining, limit: amount(free.limit),
    },
  }
}

async function balance(key) {
  const response = await request('OpenRouter', '/credits', key, null, AbortSignal.timeout(12000))
  const { data } = await response.json()
  if (!Number.isFinite(data.total_credits) || !Number.isFinite(data.total_usage)) return null
  return data.total_credits - data.total_usage
}

async function overview(key) {
  // Account credits may be private even when the key is valid.
  const [usage, funds] = await Promise.all([credit(key), balance(key).catch(() => null)])
  return { ...usage, balance: funds, updated: Date.now() }
}

// A frame can cross network chunks, including the middle of a UTF-8 character.
async function* frames(response) {
  let pending = ''
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    pending += chunk
    const lines = pending.split('\n')
    pending = lines.pop()
    for (const line of lines) {
      if (!line.startsWith('data:')) continue
      const value = line.slice(5).trim()
      if (value === '[DONE]') return
      if (value) yield JSON.parse(value)
    }
  }
  if (pending.trim() !== 'data: [DONE]') throw Error('Поток прервался до конца ответа')
}

async function complete({ provider, key, model, messages, tools, signal, delta, usage }) {
  const response = await request(provider, '/chat/completions', key, {
    model, messages, stream: true, stream_options: { include_usage: true },
    ...(tools.length && { tools }),
  }, signal)
  const calls = new Map()
  let content = '', finish, stats
  const reasoning = []
  try {
    for await (const frame of frames(response)) {
      const choice = frame.choices?.[0]
      if (frame.usage) stats = frame.usage
      if (frame.error || choice?.error || choice?.finish_reason === 'error')
        throw Error('Провайдер прервал генерацию')
      if (choice?.finish_reason) finish = choice.finish_reason
      const change = choice?.delta
      if (!change) continue
      if (typeof change.content === 'string') {
        content += change.content
        delta(change.content)
      }
      if (change.reasoning_details) reasoning.push(...change.reasoning_details)
      for (const part of change.tool_calls || []) {
        const call = calls.get(part.index) || { type: 'function', function: { arguments: '' } }
        if (part.id) call.id = part.id
        if (part.function?.name) call.function.name = part.function.name
        call.function.arguments += part.function?.arguments || ''
        calls.set(part.index, call)
      }
    }
  } finally { usage(stats) }
  if (finish === 'length') throw Error('Достигнут предел длины ответа')
  if (finish === 'content_filter') throw Error('Ответ остановлен фильтром провайдера')
  if (!content && !calls.size) throw Error('Модель вернула пустой ответ')
  if (!calls.size) return { role: 'assistant', content }
  if (finish !== 'tool_calls' || [...calls.values()].some(c => !c.id || !c.function.name))
    throw Error('Неполный вызов инструмента')
  return { role: 'assistant', content: content || null, tool_calls: [...calls.values()],
    ...(reasoning.length && { reasoning_details: reasoning }) }
}

module.exports = { endpoints, catalog, credit, overview, complete }
