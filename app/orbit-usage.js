function orbitUsage(api, money) {
  const badge = $('#o-quota')
  const panel = $('#o-usage')
  const refresh = panel.querySelector('button')
  const details = panel.querySelector('section')
  const status = panel.querySelector('small')
  const line = (name, value) => '<div><span>' + name + '</span><strong>' + value + '</strong></div>'
  const fraction = (left, total) => money(left) + (total == null ? '' : ' / ' + money(total))
  const usd = value => value !== 0 && Math.abs(value) < .01 ? money(value) : '$' + value.toFixed(2)
  let enabled = false, usage, pending, failure, timer

  function draw() {
    if (!enabled) return
    const u = usage
    const hint = u?.balance != null ? 'Баланс ' + usd(u.balance)
      : u?.remaining != null ? 'Лимит · осталось ' + usd(u.remaining)
      : u?.used != null ? 'Потрачено ' + usd(u.used)
      : failure ? 'Нет данных' : 'Проверяю баланс…'
    $('#o-connection small').textContent = hint
    refresh.disabled = !!pending
    status.textContent = pending ? 'Обновляю…' : failure || (u ? 'Обновлено в ' +
      new Date(u.updated).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) : '')
    const cap = u?.budget || u
    const ratio = cap?.remaining != null && cap.limit > 0
      ? Math.min(1, Math.max(0, cap.remaining / cap.limit)) : null
    const exhausted = (u?.balance ?? 1) <= 0 || (cap?.remaining ?? 1) <= 0
    badge.dataset.level = exhausted || (ratio != null && ratio <= .2) ? 'low'
      : ratio != null && ratio <= .5 ? 'mid' : 'ok'
    badge.title = 'Баланс и лимиты OpenRouter' + (ratio == null ? '' : ' · осталось ' + Math.round(100 * ratio) + '% бюджета')
    badge.innerHTML = ratio == null
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg>'
      : '<svg viewBox="0 0 32 32" fill="none" stroke-width="2.4"><circle cx="16" cy="16" r="14" stroke="' +
        (exhausted ? '#803b3b' : '#424242') + '"/><circle cx="16" cy="16" r="14" stroke="currentColor" transform="rotate(-90 16 16)" pathLength="100" stroke-dasharray="' +
        (ratio * 100) + ' 100"/></svg><span>' + Math.round(ratio * 100) + '%</span>'
    if (!u) { details.replaceChildren(); return }
    const period = { daily: 'день', weekly: 'неделя', monthly: 'месяц' }[u.reset]
    let html = line('Баланс аккаунта', u.balance == null ? 'Недоступен' : usd(u.balance))
    html += line('Лимит ключа' + (period ? ' · ' + period : ''), u.remaining != null
      ? fraction(u.remaining, u.limit) : u.limit == null ? 'Без лимита' : '—')
    if (u.budget) {
      if (u.budget.limit !== u.limit || u.budget.remaining !== u.remaining)
        html += line('Доступно по бюджету', fraction(u.budget.remaining, u.budget.limit))
      if (u.budget.reset) html += line('Сброс бюджета', new Date(u.budget.reset).toLocaleString('ru',
        { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
    }
    if (u.free) html += line('Бесплатные запросы', u.free.remaining + (u.free.limit == null ? '' : ' / ' + u.free.limit))
    html += '<h4>Расходы ключа · UTC</h4>'
    for (const [field, title] of [['today','Сегодня'], ['week','Эта неделя'], ['month','Этот месяц'], ['used','За всё время']])
      if (u[field] != null) html += line(title, money(u[field]))
    details.innerHTML = html
  }

  async function load(force = false) {
    if (!enabled || pending || $('#orbit').hidden || document.hidden) return
    const request = pending = api('credit', { refresh: force })
    failure = ''
    draw()
    try {
      const value = await request
      if (pending === request) usage = value
    } catch {
      if (pending === request) failure = usage ? 'Данные устарели' : 'Не удалось получить данные'
    } finally {
      if (pending === request) { pending = null; draw() }
    }
  }
  refresh.onclick = () => load(true)
  panel.ontoggle = e => { if (e.newState === 'open') load() }
  document.addEventListener('visibilitychange', () => load())
  window.addEventListener('focus', () => load())
  function show(active) {
    badge.hidden = !active
    if (active !== enabled) {
      enabled = active
      clearInterval(timer)
      pending = usage = failure = null
      if (active) {
        timer = setInterval(load, 60000)
        load()
      } else panel.hidePopover()
    }
    draw()
  }
  return { show, load }
}
