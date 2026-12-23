function startOrbit() {
  const root = $('#orbit')
  const api = (op, args = {}) => call('orbit', { ...args, op })
  const button = (action, icon, label, title = label) =>
    `<button data-orbit="${action}" title="${title}" aria-label="${title}">${I(icon)}${label}</button>`
  let started = false, state, agent, chat, revision = 0, submitting = false
  let rows = [], frame, showScreen = false
  const jobs = new Map(), drafts = new Map(), catalogs = new Map()
  const catalogRequests = new Map()
  const early = []
  const visits = []
  let position = -1, spending, highlightInput
  function title(c) {
    return c?.title || 'Новый чат'
  }
  const favorites = new Set(getPref('orbit.favorites', []))
  const money = n => n == null ? '—' : '$' + Number(n.toFixed(5))
  const known = row => row.cost != null
  const sum = list => list.reduce((n, item) => n + (item.cost || 0), 0)
  const connected = () => agent.provider === 'Ollama' || state.keys.includes(agent.provider)
  const draftId = () => chat || agent.id
  const clip = s => `<span class="o-clip">${esc(s)}</span>`
  const avatar = a => '<span class="o-avatar">' + (a.avatar
    ? '<img alt="" src="' + esc(a.avatar) + '">'
    : esc(([...a.name][0] || '?').toUpperCase())) + '</span>'
  function mount() {
    root.innerHTML = `
      <div class="o-side">
        <div class="o-flex o-brand">
          <button popovertarget="mode-picker" title="Выбрать режим" aria-haspopup="menu">${orbitMark('brand-ring')}Orbit${I('down')}</button>
          ${button('provider','settings','','Настройки подключения')}
        </div>
        ${button('new','new','Новый чат<kbd>Ctrl N</kbd>','Новый чат')}
        ${button('find','search','Поиск<kbd>Ctrl K</kbd>','Поиск по чатам')}
        <input id="o-find" hidden placeholder="Поиск по чатам" aria-label="Поиск по чатам">
        <div class="o-flex o-heading">Агенты${button('add','plus','','Создать агента')}</div>
        <div id="o-agents"></div>
        <div class="o-flex o-heading">Недавние${button('importSession','import','','Импортировать сессию')}</div>
        <div id="o-chats"></div>
        <div id="o-session-menu" popover>
          ${button('rename','new','Переименовать')}
          ${button('exportSession','export','Экспортировать сессию…')}
          ${button('delete','trash','Удалить чат')}
        </div>
        <div class="o-flex o-account">
          <button data-orbit="provider" id="o-connection" title="Подключение и API-ключ"></button>
          <button id="o-quota" popovertarget="o-usage" aria-label="Баланс и лимиты OpenRouter" hidden></button>
          <div id="o-usage" popover aria-label="Расходы OpenRouter">
            <div class="o-flex"><b>OpenRouter</b><button title="Обновить" aria-label="Обновить баланс">${I('reset')}</button></div>
            <section></section><small role="status"></small>
          </div>
        </div>
      </div>
      <div class="o-main">
        <div class="o-flex o-top">
          <button data-orbit="edit" id="o-current" title="Настройки агента"></button>
          <span id="o-title" class="o-clip"></span>
          ${button('memory','layers','Память')}
        </div>
        <div class="o-welcome">${orbitMark('welcome-ring')}<h1>С чего начнём?</h1></div>
        <div id="o-feed"></div>
        <div class="o-compose">
          <div class="o-box">
            <div class="draft-editor">
              <div id="o-highlight" aria-hidden="true" hidden></div>
              <textarea id="o-prompt" rows="2" placeholder="Напиши сообщение…" aria-label="Сообщение для Orbit"></textarea>
            </div>
            <div class="o-flex o-controls">
              ${button('edit','settings','Агент','Настройки агента')}
              ${button('screen','monitor','','Управление компьютером')}
              <button id="o-preview" title="Подсветка Markdown (Ctrl+Shift+M)" aria-label="Подсветка Markdown" aria-controls="o-prompt">${markdownIcon}</button>
              <button data-orbit="model" title="Выбрать модель"></button>
              <button data-orbit="submit"></button>
            </div>
          </div>
          <div class="o-flex o-stats">
            <button id="o-context" class="ctx" data-orbit="context"></button>
            <span id="o-cost"></span><span id="o-status"></span>
          </div>
        </div>
      </div>
      <dialog id="o-dialog" closedby="any"></dialog>`
    spending = orbitUsage(api, money)
    const input = $('#o-prompt')
    highlightInput = bindMarkdown(input, $('#o-highlight'), () => previewEnabled)
    $('#o-preview').onclick = () => {
      togglePreview()
      $('#o-preview').setAttribute('aria-pressed', String(previewEnabled))
      highlightInput()
      input.focus()
    }
    input.oninput = () => { drafts.set(draftId(), input.value); highlightInput(); sendState() }
    input.onkeydown = e => {
      if (e.ctrlKey && e.shiftKey && e.code === 'KeyM') {
        e.preventDefault()
        if (!e.repeat) $('#o-preview').click()
        return
      }
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        if (!e.repeat && !jobs.has(chat)) submit().catch(error)
      }
    }
    $('#o-find').oninput = sidebar
    $('#o-chats').oncontextmenu = e => {
      const row = e.target.closest('.o-row')
      if (!row) return
      e.preventDefault()
      const menu = $('#o-session-menu')
      for (const b of menu.children) b.dataset.id = row.firstElementChild.dataset.id
      menu.showPopover()
      place(menu, e.clientX, e.clientY)
      menu.firstElementChild.focus()
    }
    $('#o-find').onkeydown = e => {
      if (e.key === 'Escape') { e.stopPropagation(); dispatch('find'); input.focus() }
      if (e.key === 'Enter') $('#o-chats button')?.click()
    }
    root.onclick = e => {
      if (e.target.closest('#o-session-menu')) $('#o-session-menu').hidePopover()
      if (e.target.matches('.o-images img')) return enlargeImage(e.target)
      const link = e.target.closest('.chat-link, .file-card')
      if (link) {
        e.preventDefault()
        call('link', link.dataset.url).catch(error)
        return
      }
      const target = e.target.closest('[data-orbit]')
      if (target) dispatch(target.dataset.orbit, target).catch(error)
    }
    $('#o-dialog').onclose = e => {
      if (!e.target.open) e.target.replaceChildren()
    }
  }

  function sidebar() {
    $('#o-agents').innerHTML = state.agents.map(a =>
      `<div class="o-row ${a.id === agent.id ? 'chosen' : ''}">
        <button data-orbit="agent" data-id="${a.id}">${avatar(a)}${clip(a.name)}</button>
        <button data-orbit="configure" data-id="${a.id}" aria-label="Настроить агента">${I('settings')}</button>
      </div>`).join('')
    const query = $('#o-find').value.trim().toLowerCase()
    const chats = state.chats.filter(c => c.agent === agent.id && c.title.toLowerCase().includes(query))
    $('#o-chats').innerHTML = chats.map(c =>
      `<div class="o-row ${c.id === chat ? 'chosen' : ''}">
        <button data-orbit="chat" data-id="${c.id}" title="${esc(title(c))}">${clip(title(c))}${jobs.has(c.id) ? '<i></i>' : ''}</button>
        <button data-orbit="delete" data-id="${c.id}" aria-label="Удалить чат">${I('trash')}</button>
      </div>`).join('') || '<small>' + (query ? 'Ничего не найдено' : 'Пока нет чатов') + '</small>'
    $('#o-current').innerHTML = (agent.avatar ? avatar(agent) : I('gear')) + clip(agent.name) + I('down')
    $('#o-title').textContent = title(state.chats.find(c => c.id === chat))
    $('#o-connection').innerHTML = '<span class="o-avatar">' + I('gear') + '</span><span>' + esc(agent.provider) + '<small>' +
      (agent.provider === 'Ollama' ? 'На этом компьютере' : connected() ? 'Ключ сохранён' : 'Подключить API') + '</small></span>'
    spending.show(agent.provider === 'OpenRouter' && connected() && !root.hidden)
    navigation()
  }
  function sendState() {
    const input = $('#o-prompt')
    const busy = jobs.has(chat)
    const send = $('#orbit [data-orbit=submit]')
    send.disabled = submitting || !busy && !input.value.trim() && connected() && !!agent.model
    const label = busy ? 'Остановить' : !connected() ? 'Подключить API' : !agent.model ? 'Выбрать модель' : 'Отправить'
    send.title = label
    send.setAttribute('aria-label', label)
    if (send.dataset.busy !== String(busy)) {
      send.dataset.busy = String(busy)
      send.innerHTML = busy ? '<span></span>' : I('send')
    }
  }
  function controls() {
    sendState()
    $('#o-preview').setAttribute('aria-pressed', String(previewEnabled))
    const desktop = $('#orbit [data-orbit=screen]')
    desktop.setAttribute('aria-pressed', String(showScreen))
    desktop.title = showScreen ? 'Отключить управление компьютером' : 'Разрешить управление компьютером'
    const picker = $('#orbit [data-orbit=model]')
    if (picker.dataset.model !== agent.model) {
      picker.dataset.model = agent.model
      picker.innerHTML = clip(agent.model.split('/').pop() || 'Выбрать модель') + I('down')
    }
    const cost = rows.filter(known)
    const partial = rows.some(r => !known(r) && r.issue !== 'pending')
    $('#o-cost').textContent = cost.length ? 'Чат ' + (partial ? 'от ' : '') + money(sum(cost)) : ''
    $('#o-status').textContent = !connected() ? 'Нужен API-ключ' :
      !agent.model ? 'Выбери модель' : showScreen ? 'Доступ к экрану включён' : ''
    renderContext()
    if (agent.model && agent.provider === 'OpenRouter' && !catalogs.has(agent.provider) && !catalogRequests.has(agent.provider))
      loadCatalog(agent.provider).catch(() => {})
  }
  function loadCatalog(provider) {
    if (catalogRequests.has(provider)) return catalogRequests.get(provider)
    const request = api('models', { provider }).then(models => {
      catalogs.set(provider, models)
      if (agent.provider === provider) renderContext()
      return models
    }).finally(() => catalogRequests.delete(provider))
    catalogRequests.set(provider, request)
    return request
  }
  function renderContext() {
    const button = $('#o-context')
    const last = rows.findLast(r => !r.issue || r.issue === 'pending' && r.context_tokens != null)
    const used = last ? last.context_tokens ?? last.tokens : 0
    const changed = last && (last.model !== agent.model || last.provider !== agent.provider)
    const approximate = last && (last.context_tokens == null || changed)
    const key = 'orbit.context.' + agent.provider + '.' + agent.model
    const cached = getPref(key, null)
    const reported = catalogs.get(agent.provider)?.find(m => m.id === agent.model)?.context
    if (reported && cached !== reported) pref(key, reported)
    const size = reported || (Number.isSafeInteger(cached) && cached > 0 ? cached : null)
    button.hidden = !agent.model && !last
    const { context: html, pct, exact } = contextMeter(used, size, false, approximate)
    button.innerHTML = html + (size ? '' : '<span> / ?</span>')
    if (pct != null) button.querySelector('i').style.width = Math.min(100, pct) + '%'
    button.title = [
      'Контекст · ' + (used == null ? '—' : fmt(used)) + ' / ' + (size ? fmt(size) : '?') + (exact ? ' · ' + exact : ''),
      !last ? 'Память и инструкции учтутся после первого запроса.'
        : last.context_tokens == null ? 'В истории сохранилась только сумма за ответ. Она может включать несколько шагов.'
        : 'Последний запрос и ответ, включая память и инструкции.',
      changed && 'Число токенов относится к предыдущей модели.',
      !size && 'Провайдер не указал размер окна для этой модели.',
      'Нажми, чтобы переключить формат',
    ].filter(Boolean).join('\n')
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(fullContext))
  }
  function turnHTML(row) {
    const pictures = row.images?.length ? '<div class="o-images">' + row.images.map(src =>
      '<button title="Открыть изображение"><img loading="lazy" alt="Вложение" src="' + esc(src) + '"></button>'
    ).join('') + '</div>' : ''
    const actions = row.steps?.length ? '<details class="o-archive"><summary>Действия · ' + row.steps.length +
      '</summary>' + row.steps.map(step => '<div>' + esc(step.text || step.label) +
        (step.output ? '<pre>' + esc(step.output) + '</pre>' : '') +
        (step.changes || []).map(c => '<pre>' + esc(c.path + '\n' + c.diff) + '</pre>').join('') + '</div>').join('') +
      '</details>' : ''
    return `<div class="o-turn">
      ${pictures}${row.prompt ? '<div class="mine">' + draftHTML(row.prompt) + '</div>' : ''}
      <div class="o-byline o-flex">${orbitMark('reply-' + row.id)}${clip(row.model.split('/').pop() || row.provider)}</div>
      ${actions}
      <div class="o-answer reply"></div>
      <div class="o-meta o-flex"></div>
    </div>`
  }
  function paint(node, row) {
    const busy = row.issue === 'pending'
    const answer = node.querySelector('.o-answer')
    if (busy) {
      answer.stream ??= markdownStream(answer)
      const delta = row.reply.slice(answer.rendered || 0)
      if (delta) answer.stream.append(delta, !reduceMotion.matches)
      answer.rendered = row.reply.length
    } else {
      if (answer.stream) answer.stream.finish(row.reply, {})
      else answer.innerHTML = markdown(row.reply)
      delete answer.stream
    }
    const meta = node.querySelector('.o-meta')
    if (busy) {
      meta.textContent = row.status || (row.reply ? '' : 'Думаю…')
      return
    }
    meta.innerHTML = (row.issue ? '<span class="o-warning">' + esc(row.issue) + '</span>' : '') +
      (row.reply ? button('copy','copy','','Скопировать ответ') + button('remember','pin','','Добавить в память') : '') +
      clip([row.tokens && 'Токены · ' + row.tokens.toLocaleString('ru'), known(row) && money(row.cost)].filter(Boolean).join(' · ')) +
      (row.issue ? button('restore','reset','','Вернуть запрос в поле ввода') : '')
    meta.dataset.turn = row.id
  }
  function showRows() {
    const feed = $('#o-feed')
    root.classList.toggle('o-empty', !rows.length)
    feed.innerHTML = rows.map(turnHTML).join('')
    rows.forEach((row, i) => paint(feed.children[i], row))
    feed.scrollTop = feed.scrollHeight
  }
  function navigation() {
    if (root.hidden) return
    $('#back').disabled = position <= 0
    $('#forward').disabled = position >= visits.length - 1
    $('#panel').setAttribute('aria-expanded', String(!root.classList.contains('o-folded')))
  }
  function pruneVisits() {
    const agents = new Set(state.agents.map(a => a.id))
    const chats = new Set(state.chats.map(c => c.id))
    for (let i = visits.length - 1; i >= 0; i--) {
      const step = visits[i]
      if (agents.has(step.agent) && (!step.chat || chats.has(step.chat))) continue
      visits.splice(i, 1)
      if (i <= position) position--
    }
  }
  function visit() {
    const here = visits[position]
    if (here?.agent === agent.id && here.chat === chat) return
    visits.splice(++position, Infinity, { agent: agent.id, chat })
  }
  async function select(agentId, chatId = null, index) {
    const ticket = ++revision
    const next = state.agents.find(a => a.id === agentId) || state.agents[0]
    const history = chatId ? await api('history', { id: chatId }) : []
    if (ticket !== revision) return
    if (agent?.id !== next.id || chat !== chatId) disableDesktop()
    agent = next
    chat = chatId
    if (index == null) visit()
    else position = index
    rows = history.map(r => jobs.get(chat)?.id === r.id ? jobs.get(chat) : r)
    pref('orbit.agent', agent.id)
    pref('orbit.chat.' + agent.id, chat)
    $('#o-prompt').value = drafts.get(draftId()) || ''
    highlightInput()
    sidebar()
    showRows()
    controls()
    $('#o-prompt').focus()
  }
  function disableDesktop() {
    showScreen = false
    if (jobs.get(chat)?.desktop) api('stop', { id: chat }).catch(error)
  }
  function resume(agentId) {
    const saved = getPref('orbit.chat.' + agentId, null)
    return select(agentId, state.chats.find(c => c.agent === agentId && c.id === saved)?.id)
  }
  async function submit() {
    if (submitting) return
    if (jobs.has(chat)) return api('stop', { id: chat })
    if (!connected()) return providerDialog()
    if (!agent.model) return modelsDialog()
    const input = $('#o-prompt')
    const prompt = input.value
    if (!prompt.trim()) return
    const prev = rows.findLast(row => !row.issue)
    if (prev && prev.provider !== agent.provider &&
        !(await ask('Сменить провайдера?', 'История этого чата и память агента будут отправлены в ' + agent.provider + '.', 'Продолжить'))) return
    submitting = true
    controls()
    const key = draftId(), origin = agent, token = revision, desktop = showScreen
    try {
      const { chat: id, turn } = await api('send', { id: chat, agent: agent.id, prompt, desktop })
      const live = { id: turn, prompt, reply: '', model: origin.model, provider: origin.provider, issue: 'pending', desktop }
      jobs.set(id, live)
      if (desktop && (!showScreen || token !== revision)) api('stop', { id }).catch(error)
      if (drafts.get(key) === prompt) drafts.delete(key)
      if (revision === token) {
        if (input.value === prompt) { input.value = ''; highlightInput() }
        chat = id
        visit()
        pref('orbit.chat.' + agent.id, chat)
        if (input.value) drafts.set(chat, input.value)
        rows.push(live)
        root.classList.remove('o-empty')
        const feed = $('#o-feed')
        feed.insertAdjacentHTML('beforeend', turnHTML(live))
        paint(feed.lastChild, live)
        feed.scrollTop = feed.scrollHeight
        input.focus()
      }
      for (const event of early.splice(0)) receive(event)
      state = await api('state')
      sidebar()
    } finally { early.length = 0; submitting = false; controls() }
  }
  client.on((type, data) => {
    if (type === 'orbitTitle' && state && agent) {
      const row = state.chats.find(c => c.id === data.id)
      if (row) { row.title = data.title; sidebar() }
      return
    }
    if (type === 'orbitKey' && state && agent) {
      state.keys = state.keys.filter(k => k !== data.provider)
      if (data.saved) state.keys.push(data.provider)
      catalogs.delete(data.provider)
      if (data.provider === 'OpenRouter') spending.show(false)
      sidebar()
      controls()
      return
    }
    if (type === 'orbitSpend') return spending?.load()
    if (type !== 'orbit') return
    if (submitting && jobs.get(data.chat)?.id !== data.turn) early.push(data)
    else receive(data)
  })
  function receive(data) {
    const live = jobs.get(data.chat)
    if (!live || live.id !== data.turn) return
    if (data.delta) { live.reply += data.delta; live.status = '' }
    if (data.status !== undefined) live.status = data.status
    if (data.context != null) {
      live.context_tokens = data.context
      if (data.chat === chat) renderContext()
    }
    if (data.done) {
      Object.assign(live, data.result)
      jobs.delete(data.chat)
      if (live.cost && chat === data.chat) agent.spent += live.cost
      sidebar()
      controls()
    }
    if (chat !== data.chat || frame) return
    frame = requestAnimationFrame(() => {
      frame = null
      const feed = $('#o-feed')
      const row = rows.at(-1)
      if (!row || !feed.lastChild) return
      const follow = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 85
      paint(feed.lastChild, row)
      if (follow) feed.scrollTop = feed.scrollHeight
    })
  }

  function dialog(title, body, save, accept = 'Сохранить', profile = false) {
    const modal = $('#o-dialog')
    modal.classList.toggle('o-profile', profile)
    modal.innerHTML = `<form>
      <div class="o-flex o-dialog-title"><strong id="o-dialog-label">${title}</strong><button type="button" aria-label="Закрыть">${I('x')}</button></div>
      ${body}
      <div class="o-dialog-actions">
        <small role="alert"></small>
        ${save ? '<button class="o-primary" type="submit">' + accept + '</button>' : ''}
      </div>
    </form>`
    const form = modal.querySelector('form')
    form.querySelector('button').onclick = () => modal.close()
    form.onsubmit = async e => {
      e.preventDefault()
      if (!save) return
      const submit = form.querySelector('[type=submit]')
      if (submit.disabled) return
      submit.disabled = true
      try {
        await save(new FormData(form))
        if (form.isConnected) modal.close()
      } catch (e) { form.querySelector('[role=alert]').textContent = e.message.replace(/^.*?Error: /,'') }
      finally { submit.disabled = false }
    }
    modal.setAttribute('aria-labelledby', 'o-dialog-label')
    modal.showModal()
    return form
  }
  async function saveAgent(value) {
    state = await api('agent', value)
    const same = agent.id === state.selected
    if (same) {
      if (agent.provider !== value.provider || agent.model !== value.model) disableDesktop()
      agent = state.agents.find(a => a.id === state.selected)
      sidebar()
      controls()
    } else await resume(state.selected)
  }
  const options = p => state.providers.map(x => '<option' + (p === x ? ' selected' : '') + '>' + x + '</option>').join('')
  function edit(a, focusMemory = false) {
    let avatarChange, selectedMemory, memoryMode = a?.memory_mode
    const form = dialog(a ? 'Настройки агента' : 'Новый агент', `
      <div class="o-profile-body">
        <section class="o-profile-identity" aria-label="Профиль">
          <div class="o-profile-avatar"></div>
          <div class="o-profile-name">
            <label>Имя<input name="name" maxlength="52" required autofocus value="${esc(a?.name || '')}" placeholder="Например, Vaeli"></label>
            <div class="o-flex o-photo-actions">
              <button type="button" class="o-secondary" data-photo="choose">Выбрать аватарку</button>
              <button type="button" data-photo="clear">Убрать</button>
              <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" hidden aria-label="Файл аватарки">
            </div>
          </div>
        </section>

        <section class="o-profile-section o-profile-memory" aria-labelledby="o-memory-label">
          <div class="o-flex o-section-heading">
            <strong id="o-memory-label">${I('layers')}Память</strong>
            ${a ? '<button type="button" data-memory="open">Открыть в Проводнике</button>' : ''}
          </div>
          <div class="o-memory-source" aria-live="polite">
            <strong></strong><code></code>
          </div>
          <div class="o-flex o-memory-actions">
            <button type="button" class="o-secondary" data-memory="folder">${I('folder')}Выбрать папку</button>
            <button type="button" class="o-secondary" data-memory="file">Выбрать файл</button>
          </div>
          <div class="o-flex o-memory-actions o-memory-options">
            <button type="button" data-memory="orbit">Использовать папку Orbit</button>
            <button type="button" data-memory="off">Отключить источник</button>
          </div>
          <details>
            <summary>Заметки агента</summary>
            <textarea name="memory" maxlength="24000" rows="4" aria-label="Заметки агента" placeholder="Что стоит помнить о тебе и проектах?">${esc(a?.memory || '')}</textarea>
          </details>
        </section>

        <section class="o-profile-section" aria-labelledby="o-model-label">
          <div class="o-section-heading"><strong id="o-model-label">Модель и поведение</strong></div>
          <div class="o-profile-model">
            <label>Провайдер<select name="provider">${options(a?.provider || agent.provider)}</select></label>
            <label>Модель<input name="model" maxlength="200" value="${esc((a || agent).model)}" placeholder="Можно выбрать в чате"></label>
          </div>
          <label>Инструкции<textarea name="instructions" maxlength="12000" rows="3" placeholder="Роль, стиль и правила работы">${esc(a?.instructions || '')}</textarea></label>
          <label class="o-check"><input type="checkbox" name="search" ${a?.search ? 'checked' : ''}>Разрешить поиск в других чатах этого агента</label>
        </section>
        <div class="o-flex o-profile-meta">
          <small>Инструкции, заметки и файлы памяти получает выбранный провайдер.</small>
          ${a?.spent ? '<small>Расходы · ' + money(a.spent) + '</small>' : ''}
          ${a && state.agents.length > 1 ? '<button class="o-remove" type="button">Удалить агента</button>' : ''}
        </div>
      </div>
    `, data => saveAgent({
      id: a?.id, ...Object.fromEntries(data), memoryMode, memoryToken: selectedMemory?.token, avatarChange,
    }), a ? 'Сохранить профиль' : 'Создать агента', true)
    const name = form.elements.name
    const file = form.querySelector('[type=file]')
    const alert = form.querySelector('[role=alert]')
    const choosePhoto = form.querySelector('[data-photo=choose]')
    const clearPhoto = form.querySelector('[data-photo=clear]')
    const source = form.querySelector('.o-memory-source')
    const off = form.querySelector('[data-memory=off]')
    const refresh = () => {
      const currentAvatar = avatarChange ?? a?.avatar
      form.querySelector('.o-profile-avatar').innerHTML = avatar({ name: name.value.trim(), avatar: currentAvatar })
      clearPhoto.hidden = !currentAvatar
      const mode = memoryMode ?? 'folder'
      source.firstElementChild.textContent = selectedMemory ? 'Копировать «' + selectedMemory.name + '»' :
        mode === 'file' ? 'Файл памяти' : mode === 'folder' ? 'Папка памяти' : 'Источник отключён'
      source.lastElementChild.textContent = mode
        ? 'Orbit/agents/' + (name.value.trim() || 'Имя агента') + '/' + (mode === 'file' ? 'Memory.md' : 'Memory')
        : ''
      off.hidden = !mode
    }
    name.oninput = refresh
    choosePhoto.onclick = () => file.click()
    clearPhoto.onclick = () => { avatarChange = ''; file.value = ''; refresh() }
    file.onchange = async () => {
      const image = file.files[0]
      if (!image) return
      const submit = form.querySelector('[type=submit]')
      submit.disabled = true
      choosePhoto.disabled = true
      clearPhoto.disabled = true
      try {
        if (image.size > 20 * 1024 * 1024) throw Error('Выбери изображение до 20 МБ')
        const bitmap = await createImageBitmap(image)
        try {
          const canvas = document.createElement('canvas')
          canvas.width = canvas.height = 192
          const side = Math.min(bitmap.width, bitmap.height)
          canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2,
            side, side, 0, 0, 192, 192)
          avatarChange = canvas.toDataURL('image/png')
          alert.textContent = ''
          refresh()
        } finally { bitmap.close() }
      } catch (error) { alert.textContent = error.message || 'Не удалось прочитать изображение' }
      finally { submit.disabled = choosePhoto.disabled = clearPhoto.disabled = false; file.value = '' }
    }
    for (const button of form.querySelectorAll('[data-memory]')) button.onclick = async () => {
      try {
        const mode = button.dataset.memory
        if (mode === 'open') return await api('openMemory', { id: a.id })
        if (mode === 'orbit' || mode === 'off') {
          selectedMemory = undefined
          memoryMode = mode === 'orbit' ? 'folder' : ''
        } else {
          const selected = await api('pickMemory', { mode })
          if (!selected) return
          selectedMemory = selected
          memoryMode = mode
        }
        alert.textContent = ''
        refresh()
      } catch (error) { alert.textContent = error.message.replace(/^.*?Error: /, '') }
    }
    refresh()
    if (focusMemory) form.querySelector('[data-memory=folder]').focus()
    form.elements.provider.onchange = () => { form.elements.model.value = '' }
    const remove = form.querySelector('.o-remove')
    if (remove) remove.onclick = async () => {
      if (!await ask('Удалить агента «' + a.name + '»?', 'Чаты и встроенные заметки будут удалены. Файлы профиля останутся в архиве Orbit.', 'Удалить', true)) return
      state = await api('removeAgent', { id: a.id })
      pruneVisits()
      $('#o-dialog').close()
      await select(agent.id, agent.id === a.id ? null : chat)
    }
  }
  function memory(extra = '') {
    dialog('Память · ' + esc(agent.name), `
      <small>Эти записи получит модель в каждом чате агента. Изменения действуют со следующего запроса.</small>
      <textarea name="memory" autofocus rows="11" maxlength="24000" aria-label="Память агента" placeholder="Что стоит помнить о тебе и проектах?">${esc([agent.memory, extra].filter(Boolean).join('\n\n'))}</textarea>
    `, data => saveAgent({ ...agent, memory: data.get('memory') }))
  }
  function providerDialog() {
    const form = dialog('Подключение', `
      <label>Провайдер для агента<select name="provider">${options(agent.provider)}</select></label>
      <div id="o-key"></div>
      <small>Ключ доступен агентам Orbit с этим провайдером. История Vesta и аккаунты ChatGPT хранятся отдельно.</small>
    `, async data => {
      const provider = data.get('provider')
      if (data.get('key')) {
        state = await api('key', { provider, key: data.get('key') })
        catalogs.delete(provider)
      }
      if (agent.provider !== provider) await saveAgent({ ...agent, provider, model: '' })
      sidebar()
      controls()
    })
    const refresh = () => {
      const provider = form.elements.provider.value
      const saved = state.keys.includes(provider)
      const slot = $('#o-key')
      if (provider === 'Ollama') {
        slot.innerHTML = '<small>Локальный сервер · 127.0.0.1:11434</small>'
        return
      }
      const router = provider === 'OpenRouter'
      slot.innerHTML = `
        <label>API-ключ<input name="key" type="password" maxlength="1024" autocomplete="off" ${saved ? '' : 'required'} placeholder="${saved ? 'Ключ сохранён' : 'Вставь ключ'}"></label>
        <div class="o-flex"><button type="button">Ключи и лимиты ↗</button>
        ${saved ? '<button class="o-remove" type="button">Удалить ключ</button>' : ''}</div><small></small>`
      slot.querySelector('button').onclick = () => call('link', router ? 'https://openrouter.ai/settings/keys' : 'https://platform.openai.com/api-keys')
      if (saved) slot.querySelector('.o-remove').onclick = async () => {
        if (!await ask('Удалить ключ ' + provider + '?', 'Все агенты этого провайдера потеряют доступ к новым запросам.', 'Удалить', true)) return
        state = await api('key', { provider, remove: true })
        catalogs.delete(provider)
        refresh()
        sidebar()
        controls()
      }
      if (saved && router) {
        const label = slot.querySelector('small')
        label.textContent = 'Проверяю лимит ключа…'
        api('credit').then(c => {
          label.textContent = 'Потрачено ' + money(c.used) + (c.remaining == null ? ' · Лимит не задан' : ' · Осталось ' + money(c.remaining))
        }).catch(() => { label.textContent = 'Лимит ключа недоступен' })
      }
    }
    form.elements.provider.onchange = refresh
    refresh()
  }
  async function modelsDialog() {
    const provider = agent.provider
    const form = dialog('Модель · ' + provider, `
      <input type="search" autofocus name="query" placeholder="Найти модель или ввести ID" maxlength="200">
      <div class="o-models">Загружаю модели…</div>
      <small>${provider === 'OpenRouter' ? 'Цены за 1 млн токенов на входе и выходе. ' : ''}Выбор действует для всех чатов агента.</small>`)
    const list = form.querySelector('.o-models')
    const query = form.elements.query
    let models = catalogs.get(provider) || []
    const key = m => provider + ':' + m.id
    const price = rate => rate != null && Number(rate) >= 0 ? money(Number(rate) * 1e6) : '—'
    function render() {
      const q = query.value.trim().toLowerCase()
      const matches = models.filter(m => (m.id + ' ' + m.name).toLowerCase().includes(q))
        .sort((a,b) => Number(favorites.has(key(b))) - Number(favorites.has(key(a))))
      if (q && !matches.some(m => m.id.toLowerCase() === q))
        matches.push({ id: query.value.trim(), name: 'Использовать ID' })
      list.innerHTML = matches.map(m => {
        const details = [m.context && m.context.toLocaleString('ru') + ' ток.', m.input && price(m.input) + ' / ' + price(m.output), m.tools && 'Инструменты'].filter(Boolean).join(' · ')
        return `<div class="o-flex" data-model="${esc(m.id)}">
          <button type="button" title="В избранное" aria-pressed="${favorites.has(key(m))}">${I('pin')}</button>
          <button type="button" title="${esc(m.id)}"><span>${clip(m.id)}<small>${esc(details || m.name)}</small></span>${m.id === agent.model ? I('check') : ''}</button></div>`
      }).join('') || '<small>Введи ID модели вручную</small>'
    }
    list.onclick = async e => {
      const b = e.target.closest('button')
      if (!b) return
      const model = b.parentElement.dataset.model
      if (b.hasAttribute('aria-pressed')) {
        const k = key({ id: model })
        if (favorites.has(k)) favorites.delete(k)
        else favorites.add(k)
        pref('orbit.favorites', [...favorites])
        render()
        return
      }
      await saveAgent({ ...agent, model })
      $('#o-dialog').close()
    }
    query.oninput = render
    query.onkeydown = e => {
      if (e.key === 'Enter') { e.preventDefault(); list.querySelector('button:last-child')?.click() }
    }
    if (models.length) render()
    try {
      models = await loadCatalog(provider)
      render()
    } catch (e) {
      form.querySelector('[role=alert]').textContent = e.message.replace(/^.*?Error: /,'')
      render()
    }
  }
  function logoPose(icon, mark) {
    if (!icon) return { opacity: 0, transform: 'scale(.9)' }
    const rect = icon.getBoundingClientRect()
    const dx = rect.left + rect.width / 2 - innerWidth / 2
    const dy = rect.top + rect.height / 2 - innerHeight / 2
    const scale = icon.getScreenCTM().a * mark.viewBox.baseVal.width / mark.clientWidth
    return { opacity: 1, transform: `translate(${dx}px, ${dy}px) scale(${scale})` }
  }
  function visibleLogo(...selectors) {
    return selectors.map($).find(el => el?.getBoundingClientRect().width)
  }
  let switching = false
  async function switchMode(entering, swap) {
    if (switching) return
    if (reduceMotion.matches || document.hidden) return swap()
    switching = true
    const vesta = () => visibleLogo('#brand .logo', '#setup header svg')
    const source = entering ? vesta() : visibleLogo('.o-brand .orbit-mark')
    const curtain = document.createElement('div')
    curtain.id = 'orbit-transition'
    curtain.innerHTML = '<div class="orbit-shade"></div><div class="orbit-flight">' + orbitMark('flight-ring') + '</div>'
    curtain.tabIndex = -1
    curtain.onkeydown = e => { e.preventDefault(); e.stopPropagation() }
    document.body.append(curtain)
    curtain.focus({ preventScroll: true })
    const shade = curtain.firstElementChild
    const carrier = curtain.lastElementChild
    const mark = carrier.firstElementChild
    const center = { opacity: 1, transform: 'translate(0px, 0px) scale(1)' }
    const glide = 'cubic-bezier(.34,0,.42,1)'
    const flyTime = entering ? 690 : 580
    const holdTime = 600
    const duration = entering ? 550 : 540
    const play = (node, frames, duration, delay = 0, easing = ease) =>
      node.animate(frames, { duration, delay, easing, fill: 'both' })
    let target, sourceLabel, targetLabel
    try {
      const start = logoPose(source, mark)
      if (source) {
        source.style.visibility = 'hidden'
        const label = source.closest('button')
        if (label) sourceLabel = play(label, { opacity: [1, 0] }, 75)
      }
      const cover = play(shade, { opacity: [0, 1] }, 360, 0, 'ease-in-out')
      play(carrier, [start, center], flyTime, 0, glide)
      play(mark, [
        { transform: 'none', easing: 'ease-in-out' },
        { transform: 'translateY(-42px) rotate(-4deg)', offset: .37, easing: 'ease-in-out' },
        { transform: 'scale(1.055)', offset: .77, easing: 'ease-in-out' },
        { transform: 'none' },
      ], flyTime / .77, 0, 'linear')

      // Sweep a highlight across a private gradient so the original logos stay still.
      const gradient = $(entering ? '#jade' : '#iris').cloneNode(true)
      gradient.id = 'orbit-flight'
      mark.append(gradient)
      mark.setAttribute('fill', 'url(#orbit-flight)')
      const stops = $(entering ? '#iris' : '#jade').children
      Array.from(gradient.children).forEach((stop, i) => play(stop, {
        stopColor: [stop.getAttribute('stop-color'), i === 2 ? '#f5ffff' : '#9cdafc', stops[i].getAttribute('stop-color')],
      }, 460, 125 + i * 60, 'ease-in-out'))

      for (const stroke of mark.querySelectorAll('.orbit-band, .orbit-cut')) {
        play(stroke, { strokeDasharray: entering ? ['0 100', '100 100'] : ['100 100', '0 100'] },
          560, flyTime - 360, 'ease-in-out')
      }
      play(mark.querySelector('.orbit-core'), [
        { transform: 'none', easing: 'ease-in-out' },
        { transform: 'translateY(-10px) scale(.84)', offset: .46, easing: glide },
        { transform: 'none' },
      ], 600, flyTime - 460, 'linear')
      await waitForMotion([cover], 460)
      swap()

      // Hold the finished logo only after the ring, core and gradient have settled.
      await waitForMotion(carrier.getAnimations({ subtree: true }), flyTime + 100)
      target = entering ? visibleLogo('.o-welcome .orbit-mark', '.o-brand .orbit-mark') : vesta()
      const end = logoPose(target, mark)
      if (target) target.style.visibility = 'hidden'
      const label = target?.closest('button')
      if (label) targetLabel = play(label, { opacity: [0, 1] }, 80, holdTime + duration - 80)
      await waitForMotion([
        play(shade, { opacity: [1, 0] }, duration, holdTime, 'cubic-bezier(.58,0,.54,1)'),
        carrier.animate([center, end], { duration, delay: holdTime, easing: glide, fill: 'forwards' }),
      ], holdTime + duration + 100)
    } finally {
      sourceLabel?.cancel()
      targetLabel?.cancel()
      if (source) source.style.visibility = ''
      if (target) target.style.visibility = ''
      curtain.remove()
      switching = false
    }
  }
  async function dispatch(op, el) {
    if (switching) return
    const id = el?.dataset.id
    switch (op) {
      case 'exit':
        disableDesktop()
        spending.show(false)
        await switchMode(false, () => {
          setMode('vesta')
          root.hidden = true
          document.body.classList.remove('in-orbit')
          $('#panel').setAttribute('aria-expanded', String(!$('aside').hidden))
          if (started) sync()
          if (!started) { started = true; boot() }
        })
        if (!$('main').hidden) text.focus()
        break
      case 'back':
      case 'forward': {
        const index = position + (op === 'back' ? -1 : 1)
        const target = visits[index]
        if (target) return select(target.agent, target.chat, index)
        break
      }
      case 'toggle':
        $('#o-usage').hidePopover()
        root.classList.toggle('o-folded')
        navigation()
        break
      case 'new': return select(agent.id)
      case 'exportSession':
        if (jobs.has(id || chat)) throw Error('Дождись завершения ответа')
        return transferSession(op, { id: id || chat })
      case 'importSession': {
        const target = agent
        const imported = await transferSession(op, { agent: target.id, name: target.name })
        if (!imported) return
        state = await api('state')
        $('#o-find').value = ''
        $('#o-find').hidden = true
        return select(target.id, imported.id)
      }
      case 'context':
        fullContext = !fullContext
        pref('fullContext', fullContext)
        renderContext()
        if (started && !$('main').hidden) usage()
        break
      case 'agent': return resume(id)
      case 'chat': return select(agent.id, id)
      case 'add': return edit()
      case 'edit':
        state = await api('state')
        return edit(state.agents.find(a => a.id === agent.id))
      case 'configure': return edit(state.agents.find(a => a.id === id))
      case 'model': return modelsDialog()
      case 'provider': return providerDialog()
      case 'memory': return edit(agent, true)
      case 'copy': return navigator.clipboard.writeText(rows.find(r => r.id === +el.parentElement.dataset.turn).reply)
      case 'remember': return memory(rows.find(r => r.id === +el.parentElement.dataset.turn).reply)
      case 'restore': {
        const input = $('#o-prompt')
        input.value = [input.value, rows.find(r => r.id === +el.parentElement.dataset.turn).prompt].filter(Boolean).join('\n')
        input.oninput()
        input.focus()
        break
      }
      case 'submit': return submit()
      case 'find':
        root.classList.remove('o-folded')
        $('#o-find').hidden = !$('#o-find').hidden
        $('#o-find').value = ''
        $('#o-find').focus()
        sidebar()
        break
      case 'screen':
        if (showScreen) {
          showScreen = false
          if (jobs.has(chat)) await api('stop', { id: chat })
        } else {
          if (jobs.has(chat)) throw Error('Дождись завершения ответа')
          showScreen = await ask('Дать агенту доступ к компьютеру?', 'Агент сможет управлять окнами и отправлять снимки экрана в ' + agent.provider + '. Esc прерывает управление. Доступ отключится при смене чата.', 'Разрешить')
        }
        controls()
        break
      case 'rename': {
        const row = state.chats.find(c => c.id === id)
        if (!row) return
        const name = await editChatTitle(row.title)
        if (name) await api('rename', { id, title: name })
        return
      }
      case 'delete':
        if (await ask('Удалить чат?', 'Переписку нельзя будет восстановить.', 'Удалить', true)) {
          state = await api('delete', { id })
          drafts.delete(id)
          pruneVisits()
          if (id === chat) return select(agent.id)
          sidebar()
        }
    }
  }
  async function enterOrbit(animate = true) {
    if (switching || !root.hidden) return
    if (!root.childElementCount) mount()
    state = await api('state')
    pruneVisits()
    hide()
    if (agent) await select(agent.id, state.chats.find(c => c.id === chat && c.agent === agent.id)?.id)
    else await resume(getPref('orbit.agent', ''))
    const show = () => {
      document.body.classList.add('in-orbit')
      root.hidden = false
      sidebar()
      setMode('orbit')
      $('#o-feed').scrollTop = $('#o-feed').scrollHeight
    }
    if (animate) await switchMode(true, show)
    else show()
    $('#o-prompt').focus()
  }
  orbitCommand = key => {
    if (!document.querySelector('dialog[open]')) return dispatch(({ search: 'find', panel: 'toggle' })[key] || key).catch(error)
  }
  document.addEventListener('keydown', e => {
    if (root.hidden || !state || document.querySelector('dialog[open]') || e.repeat) return
    const key = e.ctrlKey ? { KeyN: 'new', KeyB: 'toggle', KeyK: 'find' }[e.code]
      : e.altKey ? { ArrowLeft: 'back', ArrowRight: 'forward' }[e.code] : null
    if (key) { e.preventDefault(); dispatch(key).catch(error) }
    if (e.key === 'Escape' && jobs.has(chat)) api('stop', { id: chat }).catch(error)
  })
  const modes = [
    { key: 'vesta', name: 'Vesta', icon: I('logo'), select: () => dispatch('exit') },
    { key: 'orbit', name: 'Orbit', icon: orbitMark('menu-ring'), select: enterOrbit },
  ]
  const picker = $('#mode-picker')
  const context = $('#window-menu')
  const trigger = '[popovertarget="mode-picker"]'
  const currentMode = () => root.hidden ? 'vesta' : 'orbit'
  function setMode(key) {
    document.title = modes.find(m => m.key === key).name
    sessionStorage.setItem('vesta.mode', key)
    if (!client.initialMode) pref('orbit.active', key === 'orbit')
    call('windowMode', key).catch(error)
  }
  function place(menu, x, y) {
    menu.style.left = Math.max(6, Math.min(x, innerWidth - menu.offsetWidth - 6)) + 'px'
    menu.style.top = Math.max(38, Math.min(y, innerHeight - menu.offsetHeight - 6)) + 'px'
  }
  function newWindow(key) {
    context.hidePopover()
    picker.hidePopover()
    call('newWindow', key).catch(error)
  }
  picker.innerHTML = modes.map(({ key, name, icon }) =>
    `<div data-mode="${key}">
      <button role="menuitemradio">${icon}${name}${I('check')}</button>
      <button role="menuitem" title="Открыть в новом окне" aria-label="Открыть ${name} в новом окне">${I('external')}</button>
    </div>`).join('')
  context.innerHTML = '<button role="menuitem">' + I('external') + 'Открыть в новом окне</button>'
  picker.onbeforetoggle = e => {
    if (e.newState !== 'open') return
    hide()
    for (const row of picker.children)
      row.firstElementChild.setAttribute('aria-checked', String(row.dataset.mode === currentMode()))
    const anchor = (root.hidden ? $('#brand') : $('.o-brand')).querySelector(trigger)
    const rect = anchor.getBoundingClientRect()
    picker.style.left = Math.max(9, rect.left) + 'px'
    picker.style.top = rect.bottom + 5 + 'px'
  }
  picker.ontoggle = e => {
    if (e.newState === 'open') picker.querySelector('[aria-checked="true"]').focus()
  }
  picker.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    const key = button.parentElement.dataset.mode
    if (button.role === 'menuitem') return newWindow(key)
    picker.hidePopover()
    if (key !== currentMode()) modes.find(m => m.key === key).select().catch(error)
  }
  document.addEventListener('contextmenu', e => {
    const target = e.target.closest(trigger + ', #mode-picker [data-mode], #orbit-login')
    if (!target || switching) return
    e.preventDefault()
    const key = target.dataset.mode || (target.id === 'orbit-login' ? 'orbit' : currentMode())
    context.querySelector('button').onclick = () => newWindow(key)
    context.showPopover()
    place(context, e.clientX, e.clientY)
    context.firstElementChild.focus()
  })
  document.addEventListener('keydown', e => {
    if (!picker.matches(':popover-open') && !context.matches(':popover-open')) return
    if (e.key === 'Escape') {
      e.stopImmediatePropagation()
      return
    }
    if (context.matches(':popover-open') || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    const rows = [...picker.children]
    const i = rows.indexOf(document.activeElement.parentElement)
    rows[(i + rows.length + (e.key === 'ArrowDown' ? 1 : -1)) % rows.length].firstElementChild.focus()
  }, true)
  $('#orbit-login').onclick = () => enterOrbit().catch(error)
  $('#orbit-login').hidden = false
  const initial = sessionStorage.getItem('vesta.mode') || client.initialMode ||
    (getPref('orbit.active', false) ? 'orbit' : 'vesta')
  function startVesta() {
    setMode('vesta')
    started = true
    boot()
  }
  if (initial === 'orbit') enterOrbit(false).catch(e => { error(e); startVesta() })
  else startVesta()
}
