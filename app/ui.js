const $ = (s) => document.querySelector(s),
  call = client.call

let profiles = [],
  active,
  id = null,
  chats = [],
  running = false,
  timer,
  limits
function error(e) {
  $('#auth').close()
  $('#error').textContent = String(e.message || e).replace(/^.*?Error: /, '')
  $('#error').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => ($('#error').hidden = true), 9000)
}
window.onunhandledrejection = (e) => error(e.reason)
function stage(n) {
  const check = $('#check')
  check.dataset.stage = n
  $('#check [role=status]').textContent = [
    'Проверка окружения…',
    'Поиск Codex CLI…',
    'Подключение к Codex…',
    'Готово',
  ][n]
  $('.track').setAttribute('aria-valuenow', n)
}
function row(parent, text, action) {
  const el = document.createElement('button')
  el.textContent = el.title = text
  el.onclick = action
  parent.append(el)
  return el
}

const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const paths = {
  panel: 'M5 4H19Q22 4 22 7V17Q22 20 19 20H5Q2 20 2 17V7Q2 4 5 4ZM9 4V20',
  right: 'M5 4H19Q22 4 22 7V17Q22 20 19 20H5Q2 20 2 17V7Q2 4 5 4ZM15 4V20',
  back: 'M15 5L8 12L15 19',
  chev: 'M9 5L16 12L9 19',
  down: 'M5 9L12 16L19 9',
  new: 'M13 4H6Q3 4 3 7V18Q3 21 6 21H17Q20 21 20 18V11M10 14L11 10L19 2L22 5L14 13Z',
  search: 'M17 10a7 7 0 1 1-14 0a7 7 0 1 1 14 0M15 15L21 21',
  plus: 'M12 4V20M4 12H20',
  folder: 'M2 7Q2 4 5 4H10L12 7H20Q22 7 22 9V17Q22 20 19 20H5Q2 20 2 17ZM2 10H22',
  pin: 'M14 3L21 10L17 11L13 16L12 20L4 12L8 11L13 6ZM8 16L3 21',
  copy: 'M9 9H21V21H9ZM15 6V3H3V15H6',
  check: 'M4 12L10 18L21 6',
  file: 'M5 3H14L20 9V21H5ZM14 3V9H20',
  branch: 'M6 4V15M9 17Q18 17 18 9M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M21 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  layers: 'M2 7L12 2L22 7L12 12Z',
  bolt: 'M13.5 2L4 14H11L10 22L20 9H13Z',
  reset: 'M4 5V11H10M4 11A8 8 0 1 1 6 18',
  shield: 'M12 2L21 6V11Q21 18 12 22Q3 18 3 11V6ZM8 12L11 15L16 9',
  unlock:
    'M7 10V7a5 5 0 0 1 9.9-1M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM12 14v3',
  send: 'M12 20V4M5 11L12 4L19 11',
  close: 'M5 5L19 19M19 5L5 19',
  min: 'M4 12H20',
  max: 'M5 5H19V19H5Z',
  gear: 'M10 2H14L14.6 4.5L16.3 5.3L18.6 4.1L21 7.4L19.4 9.3L19.8 11L22 12V15L19.5 15.6L18.4 17.3L19.1 19.3L16 21.3L14.1 19.6L12 20L10 22L7 20.5L7.2 18L5.7 16.7L3.3 16.9L2 13.5L4 12L4.2 10L2.7 8.1L4.8 5L7.1 5.9L9.1 4.7ZM15.5 12A3.5 3.5 0 1 1 8.5 12A3.5 3.5 0 1 1 15.5 12Z',
  trash: 'M3 6H21M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17',
  logout: 'M10 4H4V20H10M9 12H21M16 7L21 12L16 17',
  sort: 'M3 6H21M6 12H18M9 18H15',
  code: 'M7 6L1 12L7 18M17 6L23 12L17 18M14 3L10 21',
  clock: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M12 6V12L16 14',
  settings:
    'M3 7H8M13 7H21M3 17H13M18 17H21M13 7a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0M18 17a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0',
  thumb: 'M3 10H7V21H3ZM7 11Q12 8 12 3Q16 2 16 6L15 10H20Q22 10 21 14L19 21H7',
  x: 'M5 5L19 19M5 19L19 5',
}
const I = (k) =>
  k === 'logo'
    ? '<svg class="logo" viewBox="0 0 34 32" fill="url(#jade)"><path d="M1 3h7l9 18L26 3h7L17 32Z"/><path d="M12 3h10l-5 10Z"/></svg>'
    : k === 'more'
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>'
      : '<svg class="' +
        k +
        '" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' +
        paths[k] +
        '"/></svg>'
const icon = (action, k, title) =>
    '<button class="icon" data-action="' +
    action +
    '" title="' +
    title +
    '" aria-label="' +
    title +
    '">' +
    I(k) +
    '</button>',
  gap = '<span class="gap"></span>'

const pop = $('#pop'),
  text = $('textarea'),
  drawer = $('#drawer')
const getPref = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem('vesta.' + k)) ?? fallback
  } catch {
    return fallback
  }
}
const pref = (k, v) => localStorage.setItem('vesta.' + k, JSON.stringify(v))
const quota = new Map()
const pinned = new Set(getPref('pins', [])),
  folded = new Set(getPref('folded', []))
let simple = getPref('simple', false),
  reverse = getPref('reverse', false),
  wide = getPref('wide', false)
let models = [],
  model = '',
  effort = '',
  mode = 'read',
  folder = null,
  files = [],
  drafts = new Map(),
  items = [],
  changes = [],
  usageInfo = null,
  tokens = {},
  live,
  steps,
  loading = false,
  inactive = false
let trail = [null],
  at = 0
const access = { read: 'Только чтение', workspace: 'Рабочая папка', full: 'Полный доступ' }
const accessIcons = { read: 'shield', workspace: 'folder', full: 'unlock' }
const accessMenu = $('#access-menu')
accessMenu.innerHTML = Object.entries(access)
  .map(
    ([key, label]) =>
      `<button role="menuitemradio" data-action="mode:${key}" data-access="${key}">${I(accessIcons[key])}${label}${I('check')}</button>`,
  )
  .join('')
accessMenu.onbeforetoggle = (event) => {
  $('#mode')?.setAttribute('aria-expanded', String(event.newState === 'open'))
  if (event.newState === 'open') {
    for (const option of accessMenu.children) {
      option.setAttribute('aria-checked', String(option.dataset.access === mode))
    }
  }
}
accessMenu.ontoggle = () => {
  if (accessMenu.matches(':popover-open') && $('#mode')?.matches(':focus-visible')) {
    accessMenu.querySelector('[aria-checked=true]').focus()
  }
}
accessMenu.onkeydown = (event) => {
  const keys = ['ArrowUp', 'ArrowDown', 'Home', 'End']
  if (!keys.includes(event.key)) return
  event.preventDefault()
  const options = [...accessMenu.children]
  const i = options.indexOf(document.activeElement)
  const next = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: -1 }
  options.at(next[event.key] % options.length).focus()
}
const levels = {
  none: 'Без рассуждений',
  minimal: 'Минимальное',
  low: 'Низкое',
  medium: 'Среднее',
  high: 'Высокое',
  xhigh: 'Очень высокое',
  max: 'Максимальное',
  ultra: 'Ультра',
  persistent: 'Непрерывное',
}
const reasoning = $('#reasoning')
const slider = $('#effort-range')
const expandEfforts = $('#extra-efforts')
const extraLevels = new Set(['max', 'ultra', 'persistent'])
const levelName = (key) => levels[key] || key
let stepsShown = []
let expandedEfforts = false
expandEfforts.innerHTML = I('layers').replace(
  '</svg>',
  '<path fill="none" d="M2 12L12 17L22 12M2 17L12 22L22 17"/></svg>',
)
const fastButton = $('#fast-mode')
fastButton.innerHTML = I('bolt')
let fast = false
const fastKey = () => 'fast.' + active + '.' + model
function renderFast(m) {
  fastButton.disabled = !m?.fastTier
  fastButton.setAttribute('aria-pressed', String(fast))
  fastButton.title = m?.fastTier
    ? 'Fast · Ускоряет ответы и может увеличить расход лимитов'
    : 'Fast недоступен для этой модели'
  fastButton.setAttribute('aria-label', fastButton.title)
  const trigger = $('#model')
  trigger.classList.toggle('fast', fast)
  trigger.title = [m?.name || model, levelName(effort), fast ? 'Fast' : ''].filter(Boolean).join(' · ')
}
fastButton.onclick = () => {
  const m = models.find((x) => x.model === model)
  if (!m?.fastTier || running || loading || inactive) return
  fast = !fast
  pref(fastKey(), fast)
  renderFast(m)
}
function smoothLabel(node, value) {
  if (node.textContent === value) return
  node.textContent = value
  if (reduceMotion.matches || !reasoning.matches(':popover-open')) return
  node.getAnimations().forEach((a) => a.cancel())
  node.animate(
    [
      { opacity: 0.3, transform: 'translateY(3px)' },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 165, easing: ease },
  )
}
function moveDots(n, index) {
  const dots = $('.reason-dots')
  while (dots.children.length <= n) dots.append(document.createElement('i'))
  Array.from(dots.children).forEach((dot, i) => {
    dot.style.left = 100 * Math.min(i / Math.max(n, 1), 1) + '%'
    dot.classList.toggle('here', i === index || i > n)
  })
}
let ratings
const ratingNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 })
const ratingButton = $('#benchmark')
const ratingDetails = $('#benchmark-details')
$('#benchmark-link').onclick = () => call('benchmark')
function modelScores(id) {
  return (ratings?.rows || []).filter((row) => row.id === id).sort((a, b) => b.score - a.score)
}
function updateComparison() {
  ratingButton.hidden = !ratings
  if (!ratings) return
  const rows = modelScores(model)
  const exact = rows.find((row) => row.effort === effort)
  const score = exact ? ratingNumber.format(exact.score) : '—'
  const closest =
    exact &&
    ratings.rows
      .filter((row) => row.id.startsWith('claude-'))
      .sort((a, b) => Math.abs(a.score - exact.score) - Math.abs(b.score - exact.score))[0]
  const near = closest && Math.abs(exact.score - closest.score) <= 3
  const detail = $('#benchmark-copy')
  let comparison = ''
  if (closest) {
    const name = closest.id.replace(
      /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/,
      (_, family, major, minor) =>
        family[0].toUpperCase() + family.slice(1) + ' ' + major + (minor ? '.' + minor : ''),
    )
    const label = esc(name + ' · ' + levelName(closest.effort))
    if (near) comparison = '≈ ' + label
    else comparison = 'Подробнее'
    detail.innerHTML =
      '<b>Исправлено ошибок из ' +
      ratings.total +
      '</b>' +
      '<div class="row"><span>' +
      esc((models.find((m) => m.model === model)?.name || model) + ' · ' + levelName(effort)) +
      '</span>' +
      gap +
      '<strong>' +
      score +
      '</strong></div>' +
      '<div class="row"><span>' +
      label +
      '</span>' +
      gap +
      '<strong>' +
      ratingNumber.format(closest.score) +
      '</strong></div>' +
      '<small>Ближайший результат Claude. Среднее по ' +
      exact.runs +
      ' запускам Codex CLI и ' +
      closest.runs +
      ' запускам Claude Code. Сравнение только по этому тесту.</small>'
  } else {
    comparison = 'Нет замера'
    detail.innerHTML =
      '<b>Нет результата для этого уровня</b><small>Показаны только проверенные уровни этой модели.</small>' +
      rows
        .map(
          (row) =>
            '<div class="row">' +
            esc(levelName(row.effort)) +
            gap +
            '<strong>' +
            ratingNumber.format(row.score) +
            ' / ' +
            ratings.total +
            '</strong></div>',
        )
        .join('')
  }
  detail.innerHTML += '<small>Данные от ' + esc(ratings.updated) + '</small>'
  ratingButton.innerHTML =
    '<span>Bug Hunt <b>' +
    score +
    '</b></span>' +
    gap +
    '<span class="clip">' +
    comparison +
    '</span>' +
    I('chev')
}
function modelRating(m) {
  const best = modelScores(m.model)[0]
  const hint = best
    ? 'Bug Hunt Bench · ' + levelName(best.effort) + ' · ' + best.score + ' / ' + ratings.total
    : 'Нет замеров'
  return (
    '<span class="model-rating" title="' +
    esc(hint) +
    '">' +
    (best ? ratingNumber.format(best.score) : '—') +
    '</span>'
  )
}

const effortHelp = {
  ultra: {
    summary: 'Автоматическое делегирование задач',
    detail: 'Codex рассуждает на максимальном уровне и может сам поручить части задачи другим агентам.',
    example: 'При проверке проекта один агент может искать ошибки в коде, а другой — проверять тесты.',
  },
  persistent: {
    summary: 'Продолжительная работа над задачей',
    detail: 'Codex дольше работает над одной задачей, когда для результата нужно несколько попыток.',
    example:
      'Если сборка падает, Codex может изучить ошибку, исправить код и повторить проверку. Ты можешь остановить работу в любой момент.',
  },
}
const helpButton = $('#reason-help')
const effortTip = $('#reason-details')
$('#reset-effort').innerHTML = I('reset')
function renderEffort() {
  const m = models.find((x) => x.model === model)
  if (!m?.efforts.length) return
  const basic = m.efforts.filter((key) => !extraLevels.has(key))
  const extra = extraLevels.has(effort)
  const expanded = expandedEfforts || extra
  stepsShown = expanded ? m.efforts : basic
  expandEfforts.hidden = !basic.length || basic.length === m.efforts.length
  expandEfforts.setAttribute('aria-pressed', String(expanded))
  expandEfforts.title = extra
    ? 'Для сворачивания выберите базовый уровень'
    : expanded
      ? 'Скрыть дополнительные уровни'
      : 'Показать все уровни мышления'
  expandEfforts.setAttribute('aria-label', expandEfforts.title)
  expandEfforts.disabled = extra
  const n = stepsShown.length - 1
  const index = Math.max(0, stepsShown.indexOf(effort))
  slider.max = n
  slider.value = index
  slider.disabled = !n
  slider.setAttribute('aria-valuetext', levelName(effort))
  const fraction = n ? index / n : 0
  reasoning.style.setProperty('--pos', fraction)
  reasoning.dataset.level = effort
  smoothLabel(reasoning.querySelector('output'), levelName(effort))
  if ($('#pick-model').textContent !== (m.name || model))
    $('#pick-model').innerHTML = esc(m.name || model) + I('chev')
  $('#reset-effort').title = 'По умолчанию — ' + levelName(m.effort || m.efforts[0])
  moveDots(n, index)
  updateComparison()
  const help = effortHelp[effort]
  const summary = $('#reason-summary')
  summary.inert = !help
  summary.classList.toggle('visible', !!help)
  if (!help) return effortTip.hidePopover()
  smoothLabel($('#reason-note'), help.summary)
  helpButton.setAttribute('aria-label', 'Подробнее о режиме «' + levelName(effort) + '»')
  $('#reason-copy').innerHTML = esc(help.detail) + '<span>' + esc(help.example) + '</span>'
}
function changeEffort(value) {
  const m = models.find((x) => x.model === model)
  if (running || loading || inactive || !m?.efforts.includes(value)) return
  effort = value
  pref('effort.' + model, value)
  const badge = $('#effort')
  const width = badge.getBoundingClientRect().width
  smoothLabel(badge, levelName(value))
  if (!reduceMotion.matches && width)
    badge.animate([{ width: width + 'px' }, { width: badge.offsetWidth + 'px' }], {
      duration: 180,
      easing: ease,
    })
  renderFast(m)
  renderEffort()
}
slider.oninput = () => changeEffort(stepsShown[slider.valueAsNumber])
expandEfforts.onclick = () => {
  expandedEfforts = !expandedEfforts
  renderEffort()
}
$('#reset-effort').onclick = () => {
  const m = models.find((x) => x.model === model)
  expandedEfforts = false
  changeEffort(m.efforts.includes(m.effort) ? m.effort : m.efforts[0])
}
reasoning.onbeforetoggle = (e) => {
  if (e.newState !== 'open') return
  const bounds = $('#model').getBoundingClientRect()
  reasoning.style.setProperty('--anchor-offset', bounds.width / 2 + 'px')
  expandedEfforts = extraLevels.has(effort)
  renderEffort()
}
reasoning.ontoggle = () => {
  if (reasoning.matches(':popover-open') && $('#model')?.matches(':focus-visible')) slider.focus()
}

const currentChat = () => chats.find((c) => c.id === id)
const short = (s) => s?.split(/[\\/]/).pop() || ''
const fmt = (n) => n.toLocaleString('ru-RU')
const toast = (t) => {
  clearTimeout(timer)
  $('#toast').textContent = t
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 2400)
}
const btn = (a, t, cls = '') => '<button class="' + cls + '" data-action="' + esc(a) + '">' + t + '</button>'
const rowChat = (c) =>
  btn(
    'go:' + c.id,
    (pinned.has(c.id) ? I('pin') : '') +
      '<span class="clip" title="' +
      esc(c.title) +
      '">' +
      esc(c.title) +
      '</span>',
    c.id === id ? 'active' : '',
  )
$('#brand').innerHTML =
  I('logo') +
  'Vesta' +
  gap +
  icon('sort', 'sort', 'Порядок чатов') +
  icon('settings', 'settings', 'Настройки вида')
$('#create').innerHTML = I('new') + 'Новый чат<kbd>Ctrl N</kbd>'
$('#search').innerHTML = I('search') + 'Поиск<kbd>Ctrl K</kbd>'
function nav() {
  const groups = new Map(),
    recent = [],
    pins = []
  for (const c of reverse ? [...chats].reverse() : chats) {
    if (pinned.has(c.id)) {
      pins.push(c)
      continue
    }
    if (!c.project || simple) {
      recent.push(c)
      continue
    }
    if (!groups.has(c.project)) groups.set(c.project, [])
    groups.get(c.project).push(c)
  }
  let s = pins.length ? '<div class="group">Закреплённые</div>' + pins.map(rowChat).join('') : ''
  if (groups.size) s += '<div class="group">Проекты</div>'
  for (const [name, rows] of groups) {
    s += btn(
      'fold:' + name,
      I('folder') +
        '<span class="clip">' +
        esc(name) +
        '</span>' +
        gap +
        I(folded.has(name) ? 'chev' : 'down'),
      'folder',
    )
    if (!folded.has(name)) s += '<div class="nested">' + rows.map(rowChat).join('') + '</div>'
  }
  if (recent.length) s += '<div class="group">Недавние</div>' + recent.map(rowChat).join('')
  $('nav').innerHTML =
    s || '<div class="group">' + (loading ? 'Загрузка чатов…' : 'Пока нет чатов') + '</div>'
  sync()
}
function sync() {
  const blocked = running || loading || inactive
  $('#back').disabled = blocked || at === 0
  $('#forward').disabled = blocked || at === trail.length - 1
  $('#create').disabled = blocked
  $('#profile').disabled = running || loading
  $('#send').disabled = loading || inactive
  $('main').style.setProperty('--w', wide ? '900px' : '760px')
}
function panel(visible) {
  $('.quota')?.remove()
  $('aside').hidden = !visible
  if (visible) $('footer').insertAdjacentHTML('beforeend', ring)
  usage()
  updateRing()
  $('#panel').setAttribute('aria-expanded', String(visible))
  hide()
}
function header() {
  const c = currentChat(),
    project = c?.project || (c?.home ? 'Vesta' : short(c?.cwd || folder))
  const label = project || (!id ? 'Выбрать папку' : '')
  $('#bar').innerHTML =
    (label
      ? btn(id ? 'drawer' : 'folder', I('folder') + '<span class="clip">' + esc(label) + '</span>', 'crumb') +
        '<span class="dim slash">/</span>'
      : '') +
    '<strong class="clip">' +
    esc(c?.title || (id ? 'Чат' : 'Новый чат')) +
    '</strong>' +
    icon('options', 'down', 'Действия с чатом') +
    gap +
    (changes.length ? btn('diff', I('file') + counts(changes), 'diff') : '') +
    (id ? icon('pin', 'pin', pinned.has(id) ? 'Открепить' : 'Закрепить') : '') +
    icon('drawer', 'right', 'Сведения о чате')
  if (pinned.has(id)) $('[data-action=pin]').classList.add('pinned')
}
function chooseModel(name) {
  const m = models.find((x) => x.model === name) || models.find((x) => x.default) || models[0]
  model = m?.model || ''
  fast = !!m?.fastTier && getPref(fastKey(), false) === true
  const saved = getPref('effort.' + model, '')
  effort = m?.efforts.includes(saved) ? saved : m?.efforts.includes(m.effort) ? m.effort : m?.efforts[0] || ''
}
function tools() {
  if (reasoning.matches(':popover-open')) reasoning.hidePopover()
  const m = models.find((x) => x.model === model)
  $('.tools').innerHTML =
    icon('attach', 'plus', 'Прикрепить изображение или текстовый файл') +
    '<button id="mode" popovertarget="access-menu" aria-expanded="false" aria-haspopup="menu" data-access="' +
    mode +
    '" title="' +
    access[mode] +
    '">' +
    I(accessIcons[mode]) +
    access[mode] +
    I('down') +
    '</button>' +
    gap +
    '<button id="model" ' +
    (m?.efforts.length ? 'popovertarget="reasoning" aria-haspopup="dialog"' : 'data-action="model"') +
    ' title="' +
    esc([m?.name || model, levelName(effort)].filter(Boolean).join(' · ')) +
    '"><span class="clip">' +
    esc(m?.name || model || 'Авто') +
    '</span>' +
    '<span class="fast-badge">' +
    I('bolt') +
    '</span>' +
    (m?.efforts.length ? '<span id="effort" class="clip">' + esc(levelName(effort)) + '</span>' : I('down')) +
    '</button>' +
    '<button class="icon" id="send" data-action="send" title="' +
    (running ? 'Остановить' : 'Отправить') +
    '">' +
    (running ? '■' : I('send')) +
    '</button>'
  renderFast(m)
  $('.tools')
    .querySelectorAll('button:not(#send)')
    .forEach((b) => (b.disabled = loading || running || inactive))
  fileList()
  usage()
  sync()
}
function windows(now = Date.now(), source = limits) {
  return [source?.primary, source?.secondary]
    .filter((w) => Number.isFinite(w?.usedPercent))
    .map((w) => {
      const duration = w.windowDurationMins
      const reset = w.resetsAt > 0 ? w.resetsAt * 1000 : null
      const minutes = reset ? Math.max(0, Math.ceil((reset - now) / 60000)) : null
      const left = Math.max(0, Math.min(100, 100 - w.usedPercent))
      const label =
        duration === 10080
          ? 'Недельный лимит'
          : duration === 300
            ? '5-часовой лимит'
            : duration
              ? 'Лимит за ' + (duration % 60 ? duration + ' мин' : duration / 60 + ' ч')
              : 'Лимит'
      const time =
        minutes == null
          ? Math.round(left) + '%'
          : minutes === 0
            ? '…'
            : minutes >= 1440
              ? Math.floor(minutes / 1440) + 'д'
              : minutes < 60
                ? minutes + 'м'
                : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0')
      const date = reset
        ? new Date(reset).toLocaleString('ru-RU', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })
        : ''
      const tone = left <= 20 ? 'critical' : left <= 50 ? 'warning' : 'normal'
      return { label, left, reset, minutes, time, date, tone, duration }
    })
}
function quotaArc(d) {
  return `<path d="${d}"/><path class="remaining" d="${d}" pathLength="100" stroke-dasharray="0 100"/>`
}
const ring = `<button data-action="limits" class="quota" aria-label="Лимиты">
  <svg viewBox="0 0 40 40" aria-hidden="true">
    ${quotaArc('M2.25 17 A18 18 0 0 1 37.75 17')}
    ${quotaArc('M2.25 23 A18 18 0 0 0 37.75 23')}
  </svg><span>—</span></button>`
let nextLimitCheck = 0
function updateRing() {
  const b = $('.quota')
  if (!b) return
  const list = windows()
  paintRing(b, list)
  if (manager.open)
    for (const card of cards.children) {
      const data = quota.get(card.dataset.profile)
      if (data && !card.classList.contains('needs-login')) paintCardRing(card, windows(Date.now(), data))
    }
  refreshRing(b, list)
}
function paintRing(b, list) {
  const weekly = list.find((x) => x.duration === 10080)
  const upper = list.find((x) => x !== weekly)
  const lower = weekly ?? list[1]
  b.querySelector('span').textContent = (upper ?? lower)?.time ?? '—'
  b.querySelectorAll('.remaining').forEach((arc, i) => {
    const w = i === 0 ? upper : lower
    arc.setAttribute('stroke-dasharray', (w && w.minutes !== 0 ? w.left : 0) + ' 100')
    arc.dataset.tone = w?.tone ?? 'normal'
  })
  b.title =
    list
      .map(
        (x) =>
          x.label +
          ' · ' +
          (x.minutes === 0
            ? 'ожидаем обновления'
            : x.left + '% осталось' + (x.date ? ' · сброс ' + x.date : '')),
      )
      .join('\n') || 'Лимиты пока неизвестны'
  b.setAttribute('aria-label', b.title)
}
function refreshRing(b, list) {
  if (pop.querySelector('.quota-details')) showLimits(b)
  const expired = list.some((x) => x.minutes === 0)
  if (expired && Date.now() >= nextLimitCheck) {
    nextLimitCheck = Date.now() + 300000
    call('refreshLimits').catch(() => {})
  }
}
setInterval(() => {
  if (!document.hidden && !$('main').hidden) updateRing()
}, 10000)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) updateRing()
})
let fullContext = getPref('fullContext', false)
const observedWindows = new Map()
function shortTokens(n) {
  if (n < 1000) return String(n)
  const unit = n >= 1000000 ? 1000000 : 1000
  return (n / unit).toFixed(n < 10 * unit ? 1 : 0).replace(/\.0$/, '') + (unit === 1000 ? 'k' : 'M')
}
function estimate(m) {
  return m?.window || observedWindows.get(active + ':' + m?.model)
}
const draftWindows = new Map()
function contextKey(name = model) {
  return 'window.' + active + '.' + (id || 'new') + '.' + name
}
function choice(m) {
  if (!m?.extended) return { enabled: false, pending: false }
  const k = contextKey(m.model)
  return (id ? getPref(k, null) : draftWindows.get(k)) || { enabled: false, pending: false }
}
function setWindowChoice(value) {
  if (id) pref(contextKey(), value)
  else draftWindows.set(contextKey(), value)
}
function modelMenu(b, older = false) {
  const selected = models.find((m) => m.model === model)
  const enabled = choice(selected).enabled
  const previous = models.filter((m) => m.older)
  const visible = older ? previous : models.filter((m) => !m.older || m === selected)
  const list = visible
    .map((m) => {
      const size = choice(m).enabled ? m.extended : estimate(m)
      return btn(
        'model:' + m.model,
        '<span class="clip">' +
          esc(m.name || m.model) +
          '</span>' +
          gap +
          modelRating(m) +
          '<span class="model-size">' +
          (size ? fmt(size) : '—') +
          '</span>' +
          I('check'),
        m === selected ? 'model-option chosen' : 'model-option',
      )
    })
    .join('')
  const toggle =
    '<button class="long-toggle" data-action="extended" role="switch" aria-checked="' +
    enabled +
    '" ' +
    (selected?.extended ? '' : 'disabled') +
    '>Расширенный контекст' +
    gap +
    '<i></i></button>'
  const note = selected?.extended
    ? fmt(selected.window) +
      ' → ' +
      fmt(selected.extended) +
      ' токенов<br>Для этого чата со следующего запроса. Большой контекст может быстрее расходовать лимит.'
    : 'Для этой модели нет данных о большем окне.'
  const nav =
    '<button class="model-versions">' +
    (older ? I('back') + 'Старые версии' : 'Старые версии' + gap + I('chev')) +
    '</button>'
  const heading =
    '<div class="model-columns"><span>Модель</span>' +
    gap +
    '<span title="Лучший результат модели в Bug Hunt Bench из 105">Bug Hunt · макс.</span><span>Контекст</span></div>'
  const content = older
    ? nav + heading + list
    : heading + list + (previous.length ? nav : '') + toggle + '<div class="long-note">' + note + '</div>'
  menu(b, '<div class="model-menu">' + content + '</div>')
  const versions = pop.querySelector('.model-versions')
  if (versions) {
    versions.setAttribute('aria-label', older ? 'Назад к актуальным моделям' : 'Показать старые версии')
    versions.onclick = (e) => {
      e.stopPropagation()
      modelMenu($('#model'), !older)
      pop.querySelector('.model-versions').focus({ preventScroll: true })
    }
  }
  if (!reduceMotion.matches)
    pop.firstChild.animate(
      [
        { opacity: 0, transform: 'translateY(4px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 150, easing: ease },
    )
}
function toggleWindow() {
  const m = models.find((x) => x.model === model)
  if (!m?.extended) return
  const enabled = !choice(m).enabled
  const size = enabled ? m.extended : m.window
  if (
    !enabled &&
    usageInfo?.used > size &&
    !confirm(
      'Текущий контекст больше стандартного окна. Codex может сжать историю при следующем сообщении. Уменьшить окно?',
    )
  )
    return
  setWindowChoice({ enabled, pending: true })
  tools()
  modelMenu($('#model'))
}

function usage() {
  const used = usageInfo?.used ?? (id ? null : 0)
  const selected = models.find((m) => m.model === model)
  const switching = model && usageInfo?.model && usageInfo.model !== model
  const { enabled, pending } = choice(selected)
  const actual = !pending && !switching && usageInfo?.window > 0
  const size = actual ? usageInfo.window : enabled ? selected.extended : estimate(selected)
  const pct = size && used != null ? (used / size) * 100 : null
  const f = fullContext ? fmt : shortTokens
  const ratio = used == null ? '—' : f(used)
  const details = size ? ' / ' + (!actual && (enabled || pending) ? '≈' : '') + f(size) : ''
  const exact = pct != null ? pct.toFixed(1) + '%' : ''
  const context =
    '<strong>' +
    ratio +
    '</strong><span>' +
    details +
    (fullContext && exact ? ' · ' + exact : '') +
    '</span>' +
    (pct != null ? '<span class="ctx-bar"><i></i></span>' : '')
  const refocus = document.activeElement?.dataset.action === 'context'
  $('.line').innerHTML =
    btn('context', context, 'ctx') +
    (enabled ? '<span class="long-tag" title="Расширенный контекст">Расш.</span>' : '') +
    gap
  if ($('aside').hidden) {
    $('.line').insertAdjacentHTML('beforeend', ring)
    updateRing()
  }
  const button = $('.line .ctx')
  const hint = [
    'Контекст: ' +
      (used == null ? '—' : fmt(used)) +
      (size ? ' / ' + fmt(size) : '') +
      (exact ? ' · ' + exact : ''),
    actual
      ? 'По последнему запросу Codex'
      : size
        ? 'Оценка для выбранной модели. Уточнится после ответа.'
        : 'Размер окна пока неизвестен',
    switching ? 'Число занятых токенов относится к предыдущей модели.' : '',
    'Нажми, чтобы переключить формат',
  ]
    .filter(Boolean)
    .join('\n')
  button.title = hint
  button.setAttribute('aria-label', hint)
  button.setAttribute('aria-pressed', String(fullContext))
  if (pct != null) button.querySelector('i').style.width = Math.min(100, pct) + '%'
  if (refocus) button.focus({ preventScroll: true })
}

function inline(s) {
  return esc(s)
    .replace(/\x60([^\x60\n]+)\x60/g, '<code>$1</code>')
    .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
}
function markdown(s) {
  return s
    .split('\x60\x60\x60')
    .map((part, i) => {
      if (i % 2) return '<pre>' + esc(part.replace(/^[\w+-]*\r?\n/, '').trimEnd()) + '</pre>'
      return part
        .trim()
        .split(/\r?\n\s*\r?\n/)
        .map((x) => {
          if (/^[-*] /m.test(x) && x.split('\n').every((l) => /^[-*] /.test(l)))
            return (
              '<ul>' +
              x
                .split('\n')
                .map((l) => '<li>' + inline(l.slice(2)) + '</li>')
                .join('') +
              '</ul>'
            )
          return (
            '<p>' +
            inline(x)
              .replace(/^#{1,6} (.*)$/gm, '<b>$1</b>')
              .replaceAll('\n', '<br>') +
            '</p>'
          )
        })
        .join('')
    })
    .join('')
}
function counts(list) {
  let a = 0,
    d = 0
  for (const c of list) {
    for (const l of (c.diff || '').trimEnd().split('\n')) {
      if (c.kind?.type === 'add') {
        if (c.diff) a++
      } else if (c.kind?.type === 'delete') {
        if (c.diff) d++
      } else if (l.startsWith('+') && !l.startsWith('+++ ')) a++
      else if (l.startsWith('-') && !l.startsWith('--- ')) d++
    }
  }
  return '<span class="plus">+' + a + '</span> <span class="minus">−' + d + '</span>'
}
function trace(list, duration, working = false) {
  const time = duration != null ? ' · ' + Math.max(1, Math.round(duration / 1000)) + ' с' : ''
  const title = working
    ? 'В работе…'
    : list.length
      ? 'Действия · ' + list.length + time
      : 'Ответ за ' + Math.max(1, Math.round(duration / 1000)) + ' с'
  return (
    '<details class="work"><summary>' +
    I('logo') +
    title +
    (list.length ? I('chev') : '') +
    '</summary><div class="trace">' +
    list
      .map(
        (x) =>
          '<div>' +
          esc(x.label) +
          (x.status ? ' · ' + esc(x.status) : '') +
          (x.output ? '<pre>' + esc(x.output) + '</pre>' : '') +
          '</div>',
      )
      .join('') +
    '</div></details>'
  )
}
function fileRow(c, i) {
  return btn(
    'code:' + i,
    I('file') +
      '<span class="clip" title="' +
      esc(c.path) +
      '">' +
      esc(short(c.path)) +
      '</span>' +
      gap +
      counts([c]),
    'file',
  )
}
function itemHTML(item, i) {
  if (item.user) return '<div class="mine">' + esc(item.text) + '</div>'
  const list = item.steps || [],
    files = list.filter((s) => !['failed', 'declined'].includes(s.status)).flatMap((s) => s.changes || [])
  const start = changes.length
  changes.push(...files)
  const cost = tokens[item.turnId]
  return (
    (list.length || item.duration ? trace(list, item.duration) : '') +
    '<div class="reply">' +
    markdown(item.text || '') +
    '</div>' +
    (files.length
      ? '<details class="changes" open><summary>' +
        I('chev') +
        'Изменено файлов · ' +
        files.length +
        gap +
        counts(files) +
        '</summary>' +
        files.map((f, j) => fileRow(f, j + start)).join('') +
        '</details>'
      : '') +
    '<div class="stats">' +
    icon('copy:' + i, 'copy', 'Копировать ответ') +
    icon('more:' + i, 'more', 'Действия') +
    (cost ? '<span>Токены · ' + fmt(cost) + '</span>' : '') +
    '</div>'
  )
}
function display() {
  changes = []
  const time = items.find((i) => i.time)?.time
  $('#content').innerHTML =
    (time
      ? '<div class="time">' +
        new Date(time * 1000).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' }) +
        '</div>'
      : '') +
    (items.length
      ? items.map(itemHTML).join('')
      : '<div class="empty">' +
        I('logo') +
        '<h1>С чего начнём?</h1>' +
        btn('suggest:0', I('code') + 'Разобрать код') +
        btn('suggest:1', I('file') + 'Составить план') +
        '</div>')
  drawer.hidden = true
  header()
  nav()
  tools()
  bottom()
}
function bottom() {
  $('#feed').scrollTop = $('#feed').scrollHeight
}
async function refresh() {
  chats = await call('list')
  nav()
}
async function openChat(key, record = true) {
  if (running || loading || inactive) return
  loading = true
  tools()
  try {
    const result = key ? await call('read', key) : { items: [] }
    drafts.set(id, { text: text.value, files })
    id = key
    items = result.items
    tokens = result.tokens || {}
    usageInfo = result.usage ? { ...result.usage, model: currentChat()?.model } : null
    files = drafts.get(id)?.files || []
    text.value = drafts.get(id)?.text || ''
    text.oninput()
    if (record && trail[at] !== id) trail.splice(++at, Infinity, id)
    mode = 'read'
    chooseModel(currentChat()?.model || getPref('model', ''))
    display()
    text.focus()
  } finally {
    loading = false
    tools()
  }
}

function hide() {
  if (reasoning.matches(':popover-open')) reasoning.hidePopover()
  if (accessMenu.matches(':popover-open')) accessMenu.hidePopover()
  pop.hidden = true
  pop.replaceChildren()
}
function position(b) {
  if (pop.querySelector('.model-menu')) {
    pop.style.left = pop.style.top = ''
    return
  }
  const r = b.getBoundingClientRect()
  pop.style.left = Math.max(6, Math.min(innerWidth - pop.offsetWidth - 8, r.left)) + 'px'
  pop.style.top =
    Math.max(
      38,
      r.bottom + pop.offsetHeight + 6 > innerHeight ? r.top - pop.offsetHeight - 5 : r.bottom + 5,
    ) + 'px'
}
function menu(b, html) {
  pop.innerHTML = html
  pop.hidden = false
  position(b)
}
function opts(b, pairs) {
  menu(b, pairs.map(([k, t]) => btn(k, t)).join(''))
}
function inspect(i) {
  drawer.hidden = false
  drawer.innerHTML =
    '<header>' +
    (i != null ? 'Изменения' : 'Сведения о чате') +
    gap +
    icon('close', 'close', 'Закрыть') +
    '</header>'
  if (i == null)
    drawer.innerHTML +=
      '<p>' +
      esc(currentChat()?.title || 'Новый чат') +
      '</p><p>' +
      esc(model || 'Авто') +
      ' · ' +
      esc(levels[effort] || effort) +
      '<br>' +
      access[mode] +
      '</p><p>' +
      esc(currentChat()?.cwd || folder || 'Папка Vesta') +
      '</p>'
  changes.forEach((f, j) => {
    drawer.insertAdjacentHTML(
      'beforeend',
      fileRow(f, j) +
        (j === i
          ? '<p>' +
            esc(f.path) +
            '</p><pre>' +
            (f.diff || 'Нет текста изменений')
              .split('\n')
              .map(
                (l) =>
                  '<span class="' +
                  (l.startsWith('+') ? 'plus' : l.startsWith('-') ? 'minus' : '') +
                  '">' +
                  esc(l) +
                  '</span>',
              )
              .join('\n') +
            '</pre>'
          : ''),
    )
  })
  if (i != null) drawer.querySelectorAll('.file')[i]?.scrollIntoView({ block: 'nearest' })
}
function fileList() {
  $('#attachments').innerHTML = files
    .map((f, i) => btn('remove:' + i, I('file') + '<span class="clip">' + esc(f.name) + '</span>' + I('x')))
    .join('')
}
function showLimits(b) {
  const list = windows()
  const plan = limits?.planType || profiles.find((x) => x.id === active)?.plan
  const credits = limits?.credits
  const balance = credits?.unlimited ? 'Без ограничений' : credits?.balance
  const rows = list
    .map(
      (w) =>
        '<div class="quota-item" data-tone="' +
        w.tone +
        '"><div class="row">' +
        esc(w.label) +
        gap +
        '<b>' +
        (w.minutes === 0 ? 'Обновляется' : 'Осталось ' + w.left + '%') +
        '</b></div><div class="meter"><i></i></div><small>' +
        (w.minutes === 0
          ? 'Ожидаем данные от Codex'
          : w.date
            ? 'Сброс ' + esc(w.date)
            : 'Время сброса неизвестно') +
        '</small></div>',
    )
    .join('')
  const body =
    '<div class="quota-details"><div class="row dim">Лимиты Codex' +
    gap +
    '<b>' +
    esc(plan ? plan[0].toUpperCase() + plan.slice(1) : '') +
    '</b></div>' +
    (rows || '<p>Codex пока не сообщил лимиты</p>') +
    (balance != null ? '<div class="row">Кредиты' + gap + esc(balance) + '</div>' : '') +
    '</div>'
  const details = pop.querySelector('.quota-details')
  if (details) details.outerHTML = body
  else menu(b, body + btn('manageUsage', 'Управлять использованием' + gap + '↗'))
  pop
    .querySelectorAll('.meter i')
    .forEach((el, i) => (el.style.width = (list[i].minutes === 0 ? 0 : list[i].left) + '%'))
  position(b)
  if (!$('aside').hidden) pop.style.left = '8px'
}
function search() {
  menu(
    $('#topAnchor') || $('#panel'),
    '<input placeholder="Найти чат…" aria-label="Поиск"><div id="results"></div>',
  )
  const q = $('#pop input')
  q.oninput = () => {
    $('#results').innerHTML =
      chats
        .filter((c) => (c.title + ' ' + c.project).toLowerCase().includes(q.value.toLowerCase()))
        .map(rowChat)
        .join('') || '<button disabled>Нет совпадений</button>'
  }
  q.onkeydown = (e) => {
    if (e.key === 'Enter') $('#results button')?.click()
  }
  q.oninput()
  q.focus()
}
async function act(k, b) {
  const pos = k.indexOf(':'),
    a = pos < 0 ? k : k.slice(0, pos),
    v = pos < 0 ? '' : k.slice(pos + 1)
  if (
    [
      'new',
      'go',
      'back',
      'forward',
      'folder',
      'profile',
      'switch',
      'logout',
      'attach',
      'add',
      'remove',
      'mode',
      'model',
      'extended',
    ].includes(a) &&
    (running || loading)
  )
    return toast('Дождись завершения текущей операции')
  switch (a) {
    case 'go':
      return openChat(v)
    case 'back':
    case 'forward': {
      const next = at + (a === 'back' ? -1 : 1)
      if (next >= 0 && next < trail.length) {
        await openChat(trail[next], false)
        at = next
        sync()
      }
      break
    }
    case 'new':
      return openChat(null)
    case 'panel':
      return panel($('aside').hidden)
    case 'fold':
      folded.has(v) ? folded.delete(v) : folded.add(v)
      pref('folded', [...folded])
      nav()
      break
    case 'pin':
      if (id) {
        pinned.has(id) ? pinned.delete(id) : pinned.add(id)
        pref('pins', [...pinned])
        nav()
        header()
      }
      break
    case 'search':
      return search()
    case 'sort':
      return opts(b, [
        ['group', simple ? 'По проектам' : 'Единый список'],
        ['reverse', reverse ? 'Сначала новые' : 'Сначала старые'],
      ])
    case 'settings':
      return opts(b, [
        ['width', wide ? 'Обычная ширина' : 'Широкий чат'],
        ['refresh', 'Обновить историю'],
      ])
    case 'refresh':
      if (!running && !loading) {
        await refresh()
        toast('История обновлена')
      }
      break
    case 'group':
      simple = !simple
      pref('simple', simple)
      nav()
      break
    case 'reverse':
      reverse = !reverse
      pref('reverse', reverse)
      nav()
      break
    case 'width':
      wide = !wide
      pref('wide', wide)
      sync()
      break
    case 'options':
      return opts(b, [
        ...(id
          ? [['pin', pinned.has(id) ? 'Открепить чат' : 'Закрепить чат']]
          : [
              ['folder', 'Выбрать папку'],
              ['resetFolder', 'Папка Vesta'],
            ]),
        ['drawer', 'Сведения о чате'],
        ['width', 'Изменить ширину чата'],
      ])
    case 'folder':
      folder = await call('folder')
      header()
      break
    case 'resetFolder':
      folder = null
      header()
      break
    case 'copy':
      await navigator.clipboard.writeText(items[+v].text)
      toast('Ответ скопирован')
      break
    case 'more':
      return opts(b, [
        ['copy:' + v, 'Копировать ответ'],
        ['quote:' + v, 'Цитировать'],
        ['drawer', 'Сведения о чате'],
      ])
    case 'quote':
      text.value +=
        items[+v].text
          .split('\n')
          .map((l) => '> ' + l)
          .join('\n') + '\n'
      text.oninput()
      text.focus()
      break
    case 'drawer':
      drawer.hidden ? inspect() : (drawer.hidden = true)
      break
    case 'close':
      drawer.hidden = true
      break
    case 'code':
    case 'diff':
      inspect(+(v || 0))
      break
    case 'profile':
      return accounts(b)
    case 'manageUsage':
      return call('manageUsage')
    case 'limits':
      return showLimits(b)
    case 'context':
      fullContext = !fullContext
      pref('fullContext', fullContext)
      usage()
      break
    case 'mode':
      if (!Object.hasOwn(access, v)) return
      mode = v
      tools()
      $('#mode').focus({ preventScroll: true })
      break
    case 'extended':
      return toggleWindow()
    case 'model':
      if (!models.length) return toast('Codex не вернул список моделей')
      if (!v) return modelMenu($('#model') || b)
      chooseModel(v)
      pref('model', model)
      tools()
      break
    case 'suggest':
      text.value = +v ? 'Составь план работы над ' : 'Разбери этот код и объясни '
      text.focus()
      break
    case 'attach':
      files.push(...(await call('attach')))
      fileList()
      break
    case 'remove':
      files.splice(+v, 1)
      fileList()
      break
    case 'send':
      return send()
  }
}
function command(key) {
  if (!$('#tools').hidden && !manager.open && !$('#auth').open) {
    hide()
    return act(key, $('#panel'))
  }
}
document.addEventListener('click', (e) => {
  if (e.target.closest('#reasoning') && !e.target.closest('#pick-model')) return
  if (e.target.closest('#mode,#model[popovertarget]')) {
    pop.hidden = true
    pop.replaceChildren()
    return
  }
  const b = e.target.closest('button[data-action]')
  if (!b && pop.contains(e.target)) return
  const r = b?.getBoundingClientRect()
  hide()
  if (b) act(b.dataset.action, { getBoundingClientRect: () => r })
})
document.addEventListener('keydown', (e) => {
  if (accessMenu.matches(':popover-open') || reasoning.matches(':popover-open')) return
  if (e.key === 'Escape' && !manager.open) {
    hide()
    drawer.hidden = true
  }
})
text.oninput = () => {
  text.style.height = 'auto'
  text.style.height = Math.min(text.scrollHeight, 160) + 'px'
}
text.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault()
    if (!running) send()
  }
}
function renderAvatar(me, holder = $('#profile .avatar')) {
  holder.textContent = holder.dataset.initials
  if (!me.avatar?.startsWith('data:image/png;base64,')) return
  const photo = new Image()
  photo.alt = ''
  photo.onerror = () => {
    if (holder.contains(photo)) holder.textContent = holder.dataset.initials
  }
  photo.src = me.avatar
  holder.replaceChildren(photo)
}

const quotaTimes = new Map()
function initialsFor(display) {
  return display
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join('')
    .toUpperCase()
}
function drawAccount(button, x, status) {
  if (button.classList.contains('profile-card')) return drawCard(button, x, status)
  const label = x.name || x.email.split('@')[0]
  const avatar = button.querySelector('.avatar')
  avatar.dataset.initials = initialsFor(label)
  renderAvatar(x, avatar)
  button.querySelector('b').textContent = label
  const bars = button.querySelector('.account-bars')
  const list = windows(Date.now(), quota.get(x.id) ?? null)
  button.title = [
    x.email,
    x.plan,
    ...list.map(
      (w) =>
        w.label +
        ' · ' +
        (w.minutes === 0 ? 'обновляется' : w.left + '% осталось' + (w.date ? ' · сброс ' + w.date : '')),
    ),
  ]
    .filter(Boolean)
    .join('\n')
  bars.replaceChildren()
  if (status || !list.length) {
    bars.textContent =
      status === 'login' ? 'Нужен вход' : status === 'unavailable' ? 'Нет данных' : 'Проверяю…'
    return
  }
  for (const w of list.sort((a, b) => a.duration - b.duration)) {
    const bar = document.createElement('span')
    bar.dataset.tone = w.tone
    const period =
      w.duration === 10080 ? '7д' : w.duration === 300 ? '5ч' : w.duration ? w.duration + 'м' : ''
    bar.innerHTML = esc(period) + ' <strong>' + (w.minutes === 0 ? '…' : w.left + '%') + '</strong><i></i>'
    bar.style.setProperty('--left', (w.minutes === 0 ? 0 : w.left) + '%')
    bars.append(bar)
  }
}
async function loadAccount(button, x) {
  const stamp = quotaTimes.get(x.id)
  if (
    stamp &&
    Date.now() - stamp < 45000 &&
    !windows(Date.now(), quota.get(x.id) ?? null).some((w) => w.minutes === 0)
  )
    return
  const result = await call('profileLimits', x.id).catch(() => ({ status: 'unavailable' }))
  if (!profiles.includes(x)) return
  if (quotaTimes.get(x.id) !== stamp) {
    if (button.isConnected) drawAccount(button, x)
    return
  }
  if (result.name) x.name = result.name
  if (result.value && windows(Date.now(), result.value).length) {
    quota.set(x.id, result.value)
    quotaTimes.set(x.id, Date.now())
    if (x.id === active) {
      limits = result.value
      updateRing()
    }
  } else {
    quota.delete(x.id)
    quotaTimes.delete(x.id)
  }
  if (button.isConnected) drawAccount(button, x, quota.has(x.id) ? null : result.status || 'unavailable')
}
function accounts(anchor) {
  menu(anchor, '<div class="account-list"></div>')
  const list = pop.firstChild
  const add = (name, action, parent = pop) =>
    row(parent, name, (event) => {
      event.stopPropagation()
      hide()
      return action()
    })

  const checks = []
  for (const x of profiles) {
    const selected = x.id === active && !inactive
    const button = add('', () => (selected ? undefined : selectAccount(x)), list)
    button.className = 'account-row' + (selected ? ' selected' : '')
    button.dataset.profile = x.id
    button.innerHTML =
      '<span class="avatar"></span><b class="clip"></b><span class="account-bars"></span>' +
      (selected ? I('check') : '<span></span>')
    drawAccount(button, x)
    checks.push([button, x])
  }
  const manageButton = add('Управление аккаунтами', manageAccounts)
  manageButton.insertAdjacentHTML('afterbegin', I('settings'))
  position(anchor)
  if (!$('aside').hidden) pop.style.left = '8px'
  checkAccounts(list, checks)
}
const manager = $('#accounts')
const cards = $('#account-cards')
const closeManager = () => manager.close()
const closeButton = manager.querySelector('.account-heading button')
closeButton.innerHTML = I('x')
closeButton.onclick = closeManager
manager.onclose = () => cards.replaceChildren()
function managerAction(parent, label, action, style = '') {
  const button = row(parent, label, async () => {
    $('#account-error').hidden = true
    try {
      await action()
    } catch (e) {
      if (!manager.open) return error(e)
      $('#account-error').textContent = String(e.message || e).replace(/^.*?Error: /, '')
      $('#account-error').hidden = false
    }
  })
  button.className = style
  return button
}
function bindOptions(button, panel) {
  button.popoverTargetElement = panel
  panel.addEventListener('beforetoggle', (e) => {
    if (e.newState !== 'open') return
    queueMicrotask(() => {
      const r = button.getBoundingClientRect()
      panel.style.left = Math.max(8, r.right - panel.offsetWidth) + 'px'
      panel.style.top =
        (r.bottom + panel.offsetHeight + 8 > innerHeight ? r.top - panel.offsetHeight - 4 : r.bottom + 4) +
        'px'
    })
  })
}
function paintCardRing(card, list, status) {
  const button = card.querySelector('.quota')
  paintRing(button, list)
  const details = card.querySelector('.profile-limits')
  if (!list.length) {
    const message =
      status === 'login'
        ? 'Нужен повторный вход'
        : status === 'unavailable'
          ? 'Лимиты временно недоступны'
          : 'Проверяю лимиты…'
    button.title = message
    button.setAttribute('aria-label', message)
    details.textContent = message
    return
  }
  details.innerHTML = list
    .map(
      (w) =>
        '<div data-tone="' +
        w.tone +
        '"><div class="row">' +
        esc(w.label) +
        gap +
        '<strong>' +
        (w.minutes === 0 ? '…' : w.left + '%') +
        '</strong></div><small>' +
        esc(w.minutes === 0 ? 'Ожидаем обновления' : w.date ? 'Сброс ' + w.date : 'Время сброса неизвестно') +
        '</small></div>',
    )
    .join('')
}
function drawCard(card, x, status) {
  const label = x.name || x.email.split('@')[0]
  const holder = card.querySelector('.avatar')
  holder.dataset.initials = initialsFor(label)
  renderAvatar(x, holder)
  card.querySelector('b').textContent = label
  card.querySelector('.who').title = label + ' · ' + x.email
  const loginNeeded = status === 'login' || (inactive && x.id === active)
  card.classList.toggle('needs-login', loginNeeded)
  const switcher = card.querySelector('.card-switch')
  if (switcher) switcher.textContent = loginNeeded ? 'Войти' : 'Выбрать'
  paintCardRing(
    card,
    loginNeeded ? [] : windows(Date.now(), quota.get(x.id) ?? null),
    loginNeeded ? 'login' : status,
  )
}
async function selectAccount(x) {
  try {
    await enter(await call('switch', x.id))
  } catch (e) {
    if (x.id !== 'system' && e.message.includes('повторный')) return login(x.id)
    throw e
  }
}
function checkAccounts(list, checks) {
  const check = async () => {
    while (list.isConnected && list.firstChild && checks.length) await loadAccount(...checks.shift())
  }
  void check()
  void check()
}
function manageAccounts() {
  hide()
  cards.replaceChildren()
  $('#account-error').hidden = true
  const checks = []
  for (const x of [...profiles].sort((a, b) => Number(b.id === active) - Number(a.id === active))) {
    const selected = x.id === active
    const card = document.createElement('div')
    card.className = 'profile-card' + (selected && !inactive ? ' current' : '')
    card.dataset.profile = x.id
    card.innerHTML =
      '<div class="profile-head"><div class="profile-photo"><span class="avatar"></span></div><div class="who"><div class="row"><b class="clip"></b>' +
      (x.plan ? '<span class="plan">' + esc(x.plan) + '</span>' : '') +
      '</div><small class="clip">' +
      esc(x.email) +
      '</small></div></div><div class="profile-options profile-limits" popover></div>'
    cards.append(card)
    const head = card.firstChild
    if (selected && !inactive) {
      const current = document.createElement('span')
      current.className = 'current-label'
      current.innerHTML = I('check') + 'Активный'
      head.append(current)
    }
    const actions = document.createElement('div')
    actions.className = 'profile-options'
    actions.popover = 'auto'
    card.append(actions)
    const updatePhoto = async (action) => {
      x.avatar = await call('avatar', { id: x.id, action })
      if (selected) renderAvatar(x)
      renderAvatar(x, card.querySelector('.avatar'))
      removePhoto.hidden = !x.avatar
    }
    const photo = managerAction(head, 'Выбрать фото', () => updatePhoto('pick'), 'photo-button')
    photo.replaceChildren(head.firstChild)
    photo.setAttribute('aria-label', 'Выбрать фото')
    head.prepend(photo)
    photo.disabled = inactive
    const pick = managerAction(actions, 'Выбрать фото', () => updatePhoto('pick'))
    pick.disabled = inactive
    const removePhoto = managerAction(actions, 'Удалить фото', () => updatePhoto('remove'), 'remove-photo')
    removePhoto.hidden = !x.avatar
    removePhoto.disabled = inactive
    if (!selected || inactive)
      managerAction(
        head,
        'Выбрать',
        () => {
          if (card.classList.contains('needs-login') && x.id !== 'system') return login(x.id)
          return selectAccount(x)
        },
        'card-switch',
      )
    head.insertAdjacentHTML('beforeend', ring)
    const circle = head.querySelector('.quota')
    circle.removeAttribute('data-action')
    bindOptions(circle, card.querySelector('.profile-limits'))
    const more = document.createElement('button')
    more.className = 'profile-more'
    more.innerHTML = I('gear')
    more.title = 'Настройки аккаунта'
    more.setAttribute('aria-label', more.title + ' ' + x.email)
    head.append(more)
    bindOptions(more, actions)
    actions.onclick = () => actions.hidePopover()
    const leave = managerAction(
      actions,
      selected ? 'Выйти' : 'Удалить из Vesta',
      async () => {
        const unsaved =
          selected &&
          (text.value.trim() || [...drafts.values()].some((d) => d.text || d.files.length) || files.length)
        if (
          !confirm(
            (selected ? 'Выйти из аккаунта ' : 'Убрать из Vesta аккаунт ') +
              x.email +
              '?' +
              (x.id === 'system'
                ? ' Вход в системный Codex CLI сохранится.'
                : ' Сеанс этого профиля завершится.') +
              ' История чатов сохранится.' +
              (unsaved ? ' Черновики будут потеряны.' : ''),
          )
        )
          return
        if (selected) return call('logout')
        const data = await call('removeProfile', x.id)
        profiles = data.profiles
        systemAvailable = data.systemAvailable
        quota.delete(x.id)
        quotaTimes.delete(x.id)
        manageAccounts()
      },
      'card-leave',
    )
    leave.setAttribute('aria-label', leave.title + ' · ' + x.email)
    leave.insertAdjacentHTML('afterbegin', I(selected ? 'logout' : 'trash'))
    drawCard(card, x)
    checks.push([card, x])
  }
  const actions = $('#account-actions')
  actions.replaceChildren()
  managerAction(actions, '＋  Добавить аккаунт', () => login(), 'add-account')
  if (systemAvailable)
    managerAction(actions, 'Аккаунт Codex CLI', async () => enter(await call('switch', 'system')))
  if (!manager.open) manager.showModal()
  checkAccounts(cards, checks)
}

let systemAvailable = false
async function enter(data) {
  closeManager()
  $('#auth').close()
  profiles = data.profiles
  active = data.active
  inactive = !!data.inactive
  systemAvailable = data.systemAvailable
  const me = profiles.find((x) => x.id === active)
  const display = data.name || me.email.split('@')[0]
  const initials = initialsFor(display)
  $('footer').innerHTML =
    '<button data-action="profile" id="profile" title="' +
    esc(me.email) +
    '"><span class="avatar" data-initials="' +
    esc(initials) +
    '"></span><span class="profile-caption"><b class="clip">' +
    esc(inactive ? 'Войти' : display) +
    '</b><small class="clip">' +
    esc(me.plan || '') +
    '</small></span></button>' +
    ($('aside').hidden ? '' : ring)
  renderAvatar(me)
  nextLimitCheck = 0
  limits = quota.get(active) || null
  updateRing()
  models = []
  loading = true
  showWorkspace()
  tools()
  nav()
  header()
  if (inactive) {
    loading = false
    panel(true)
    tools()
    accounts($('#profile'))
    error(data.problem)
    return
  }
  const who = active
  call('models')
    .then((result) => {
      if (active !== who) return
      models = result
      chooseModel(currentChat()?.model || getPref('model', ''))
      tools()
    })
    .catch(() => {})
  try {
    await refresh()
  } finally {
    loading = false
    tools()
  }
  await openChat(chats.some((c) => c.id === id) ? id : null)
}

for (const key of ['panel', 'back', 'forward']) $('#' + key).onclick = () => command(key)
for (const button of document.querySelectorAll('[data-menu]')) {
  button.setAttribute('aria-haspopup', 'menu')
  button.onmousedown = (e) => e.preventDefault()
  button.onclick = () => {
    const r = button.getBoundingClientRect()
    button.setAttribute('aria-expanded', 'true')
    return call('menu', {
      name: button.dataset.menu,
      x: r.left,
      y: r.bottom + 3,
      sidebar: !$('aside').hidden,
      canBack: !$('#back').disabled,
      canForward: !$('#forward').disabled,
      ready: !$('#create').disabled,
    })
  }
}
document.addEventListener('keydown', (e) => {
  if (e.shiftKey || e.repeat || $('#tools').hidden || manager.open || $('#auth').open) return
  const key =
    e.altKey && !e.ctrlKey
      ? { ArrowLeft: 'back', ArrowRight: 'forward' }[e.code]
      : e.ctrlKey && !e.altKey
        ? { KeyB: 'panel', KeyN: 'new', KeyK: 'search' }[e.code]
        : null
  if (key) {
    e.preventDefault()
    command(key)
  }
})

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
const ease = 'cubic-bezier(.22,1,.36,1)'
function reveal(element, delay = 0, from = 'translateY(12px)') {
  return element.animate(
    [
      { opacity: 0, transform: from },
      { opacity: 1, transform: 'none' },
    ],
    { duration: 380, delay, easing: ease, fill: 'backwards' },
  )
}
// Minimized windows may stop producing frames. Never block startup on a paint.
function waitForMotion(animations, timeout) {
  return Promise.race([
    Promise.allSettled(animations.map((a) => a.finished)),
    new Promise((resolve) => setTimeout(resolve, timeout)),
  ])
}
async function finishLoading() {
  stage(3)
  if (reduceMotion.matches) return
  const fill = $('.track span')
  fill.getBoundingClientRect()
  await waitForMotion(fill.getAnimations(), 210)
}
async function showLogin(existing) {
  const check = $('#check'),
    login = $('#login'),
    journal = $('#setup details')
  const primary = existing ? $('#existing') : $('#sign')
  $('#existing').hidden = !existing
  primary.classList.add('primary')
  if (existing) {
    $('#existing span').textContent = 'Продолжить как ' + existing.split('@')[0]
    login.classList.toggle('long-name', existing.split('@')[0].length > 12)
    $('#existing').title = existing
    $('#sign span').textContent = 'Войти в другой аккаунт'
  }
  const animate = !reduceMotion.matches
  if (animate) {
    const fade = { duration: 90, easing: 'ease-in', fill: 'forwards' }
    await waitForMotion(
      [$('#check p'), journal].map((el) => el.animate([{ opacity: 1 }, { opacity: 0 }], fade)),
      120,
    )
  }
  const bar = $('.track').getBoundingClientRect()
  check.hidden = true
  login.hidden = false
  if (!animate) return
  journal.getAnimations().forEach((a) => a.cancel())
  const rect = primary.getBoundingClientRect()
  const dy = bar.top + bar.height / 2 - rect.top - rect.height / 2
  const dx = bar.left + bar.width / 2 - rect.left - rect.width / 2
  const start =
    'translate(' +
    dx +
    'px,' +
    dy +
    'px) scale(' +
    bar.width / rect.width +
    ',' +
    bar.height / rect.height +
    ')'
  const timing = { duration: 540, easing: 'cubic-bezier(.45,0,.15,1)' }
  primary.animate(
    [
      { transform: start, borderRadius: '4px  / 50%' },
      { transform: 'none', borderRadius: '10px / 10px' },
    ],
    timing,
  )
  primary.querySelector('i').animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], timing)
  reveal(primary.querySelector('span'), 275, 'none')
  if (existing) reveal($('#sign'), 375, 'none')
  reveal(journal, existing ? 445 : 375, 'none')
}
function showWorkspace() {
  const setup = $('#setup'),
    main = $('main')
  if (!main.hidden) return
  main.hidden = false
  $('#tools').hidden = false
  if (reduceMotion.matches) {
    setup.hidden = true
    return
  }
  setup.inert = true
  setup.classList.add('leaving')
  const exit = setup.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 205, easing: 'ease-in' })
  waitForMotion([exit], 240).then(() => {
    setup.hidden = true
  })
  reveal($('aside'), 150, 'translateX(-14px)')
  reveal($('#chat'), 190)
}

let signing = null
function resetLogin() {
  if (!signing) return
  signing.removeAttribute('aria-busy')
  signing.querySelector('.pending-label')?.remove()
  for (const button of document.querySelectorAll('#login button')) button.disabled = false
  signing = null
}
async function signIn(button, key) {
  if (signing) return
  signing = button
  for (const b of document.querySelectorAll('#login button')) b.disabled = true
  const label = document.createElement('span')
  label.className = 'pending-label'
  label.setAttribute('role', 'status')
  label.textContent = key ? 'Входим…' : 'Открываем браузер…'
  button.append(label)
  button.setAttribute('aria-busy', 'true')
  try {
    if (!key) return await login()
    const result = await call('switch', key)
    await enter(result)
  } catch (e) {
    if (key && key !== 'system' && e.message.includes('повторный')) {
      try {
        return await login(key)
      } catch (loginError) {
        e = loginError
      }
    }
    resetLogin()
    error(e)
  }
}
async function login(key) {
  closeManager()
  $('#auth').showModal()
  await call('add', key)
  if (signing) signing.querySelector('.pending-label').textContent = 'Ждём входа…'
}
async function boot() {
  try {
    stage(0)
    const data = await call('init')
    if (!data.welcome) {
      stage(3)
      return await enter(data)
    }
    await finishLoading()
    for (const x of data.saved || []) {
      const saved = row($('#login'), 'Продолжить как ' + x.email, () => signIn(saved, x.id))
      const caption = document.createElement('span')
      caption.textContent = saved.textContent
      saved.replaceChildren(caption)
    }
    await showLogin(data.existing)
  } catch (e) {
    error(e)
    $('#check [role=status]').textContent = 'Не удалось завершить запуск'
    $('#check').classList.add('failed')
    $('#retry').hidden = false
  }
}

let sending
async function send() {
  if (running) return call('stop')
  const value = text.value.trim()
  if (loading || inactive || (!value && !files.length)) return
  running = true
  tools()
  hide()
  if (usageInfo) usageInfo.live = false
  const prior = id
  const selectedModel = models.find((m) => m.model === model)
  const windowChoice = choice(selectedModel)
  const draftKey = contextKey()
  const selected = files
  text.value = ''
  text.oninput()
  files = []
  fileList()
  $('.empty')?.remove()
  const mine = document.createElement('div')
  mine.className = 'mine'
  mine.textContent = [value, ...selected.map((f) => f.name)].filter(Boolean).join('\n')
  live = document.createElement('div')
  live.innerHTML = '<div class="liveTrace">' + trace([], null, true) + '</div><div class="liveText"></div>'
  $('#content').append(mine, live)
  bottom()
  steps = new Map()
  try {
    sending = call('send', {
      id,
      text: value,
      extended: windowChoice.enabled,
      fast,
      model,
      effort,
      mode,
      files: selected.map((f) => f.id),
      folder: !!folder,
    })
    id = await sending
    if (!prior) {
      trail[at] = id
      drafts.delete(null)
      if (draftWindows.has(draftKey)) setWindowChoice(draftWindows.get(draftKey))
      draftWindows.clear()
    }
    if (mode === 'full') mode = 'read'
    tools()
  } catch (e) {
    mine.remove()
    live.remove()
    text.value = value + (text.value ? '\n' + text.value : '')
    text.oninput()
    files = selected
    running = false
    display()
    error(e)
  } finally {
    sending = null
  }
}
client.on(async (type, data) => {
  if (type === 'command') return command(data)
  if (type === 'menuClosed')
    document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'))
  if (type === 'stage') stage(data)
  if (type === 'install') $('#check [role=status]').textContent = 'Загрузка Codex CLI…'
  if (type === 'ratings') {
    ratings = data
    if (reasoning.matches(':popover-open')) updateComparison()
    if (pop.querySelector('.model-menu')) {
      for (const button of pop.querySelectorAll('.model-option')) {
        const m = models.find((x) => 'model:' + x.model === button.dataset.action)
        if (m) button.querySelector('.model-rating').outerHTML = modelRating(m)
      }
    }
  }
  if (type === 'log') $('pre').textContent += data + '\n'
  if (type === 'signed') await enter(data)
  if (type === 'failure') {
    resetLogin()
    error(data)
  }
  if (type === 'limits') {
    quota.set(data.profile, data.value)
    quotaTimes.set(data.profile, Date.now())
    const account = profiles.find((x) => x.id === data.profile)
    const button = [...pop.querySelectorAll('.account-row')].find((b) => b.dataset.profile === data.profile)
    if (account && button) drawAccount(button, account)
    const card = [...cards.children].find((el) => el.dataset.profile === data.profile)
    if (account && card) drawCard(card, account)
    if (active === data.profile) {
      limits = data.value
      updateRing()
    }
  }
  if (type === 'usage' && (running || data.id === id)) {
    usageInfo = { ...data, model, live: true }
    const selected = models.find((m) => m.model === model)
    const { enabled, pending } = choice(selected)
    if (data.window > 0 && model) {
      if (!enabled) observedWindows.set(active + ':' + model, data.window)
      if (enabled || pending) {
        if (enabled && data.window < selected.extended)
          toast('Codex сообщил окно ' + fmt(data.window) + ' токенов')
        setWindowChoice({ enabled, pending: false })
      }
    }
    usage()
  }
  if (type === 'step' && running) {
    steps.set(data.id, data)
    const el = live.querySelector('.liveTrace'),
      expanded = el.querySelector('details').open
    el.innerHTML = trace([...steps.values()], null, true)
    el.querySelector('details').open = expanded
  }
  if (type === 'delta' && running) {
    const feed = $('#feed'),
      near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 80
    live.querySelector('.liveText').append(data)
    if (near) bottom()
  }
  if (type === 'done' && running) {
    if (sending) await sending
    running = false
    loading = true
    tools()
    const last = usageInfo
    try {
      await refresh()
      if (!currentChat()) {
        await new Promise((r) => setTimeout(r, 200))
        await refresh()
      }
      if (currentChat()) {
        const data = await call('read', id)
        if (data.items.length) {
          items = data.items
          tokens = data.tokens || {}
          usageInfo = last?.live
            ? last
            : data.usage
              ? { ...data.usage, model: currentChat()?.model || model }
              : last
          display()
        }
      }
    } finally {
      if (live?.isConnected) live.querySelector('.liveTrace').textContent = data ? 'Остановлено' : 'Завершено'
      loading = false
      tools()
      if (data) error(data)
    }
  }
})
$('#existing').onclick = () => signIn($('#existing'), 'system')
$('#sign').onclick = () => signIn($('#sign'))
$('#retry').onclick = () => call('reload')
$('#cancel').onclick = async () => {
  await call('cancel')
  $('#auth').close()
  resetLogin()
}
$('#auth').oncancel = (e) => {
  e.preventDefault()
  $('#cancel').click()
}
boot()
