const $ = (s) => document.querySelector(s),
  call = client.call

let profiles = [],
  active,
  id = null,
  chats = [],
  running = null,
  timer,
  limits
function error(e) {
  $('#toast').hidden = true
  $('#error').textContent = String(e?.message || e).replace(/^.*?Error: /, '')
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
  $('.track span').style.removeProperty('width')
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
  slides: 'M6 3H18M5 7H19Q22 7 22 10V18Q22 21 19 21H5Q2 21 2 18V10Q2 7 5 7Z',
  archive: 'M3 4H21V9H3ZM5 9V20H19V9M10 13H14',
  grid: 'M3 4H21V20H3ZM3 10H21M9 10V20M3 15H21',
  expand: 'M4 10V4H10M14 4H20V10M20 14V20H14M10 20H4V14',
  external: 'M13 4H20V11M20 4L10 14M9 5H4V20H19V15',
  panel: 'M5 4H19Q22 4 22 7V17Q22 20 19 20H5Q2 20 2 17V7Q2 4 5 4ZM9 4V20',
  monitor: 'M4 4H20Q22 4 22 6V15Q22 17 20 17H4Q2 17 2 15V6Q2 4 4 4ZM12 17V21M8 21H16',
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
  export: 'M12 15V3M7 8L12 3L17 8M4 13V20H20V13',
  import: 'M12 3V15M7 10L12 15L17 10M4 13V20H20V13',
  check: 'M4 12L10 18L21 6',
  file: 'M5 3H14L20 9V21H5ZM14 3V9H20',
  branch: 'M6 4V15M9 17Q18 17 18 9M9 18a3 3 0 1 1-6 0a3 3 0 1 1 6 0M21 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0',
  layers: 'M2 7L12 2L22 7L12 12Z',
  bolt: 'M13.5 2L4 14H11L10 22L20 9H13Z',
  reset: 'M4 5V11H10M4 11A8 8 0 1 1 6 18',
  shield: 'M12 2L21 6V11Q21 18 12 22Q3 18 3 11V6ZM8 12L11 15L16 9',
  unlock:
    'M7 10V7a5 5 0 0 1 9.9-1M6 10h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2ZM12 14v3',
  terminal: 'M3 4H21V20H3ZM7 9L10 12L7 15M13 15H17',
  comment: 'M6 4H18Q21 4 21 7V15Q21 18 18 18H10L5 21V18Q3 18 3 15V7Q3 4 6 4ZM7 9H17M7 13H13',
  photo: 'M3 4H21V20H3ZM3 17L10 10L15 15L18 12L21 15M16 8H17',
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
    esc(action) +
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
let chatFolders = new ChatFolders(getPref('chatFolders', {}))
window.addEventListener('storage', (event) => {
  if (event.key !== 'vesta.chatFolders') return
  const { draft } = chatFolders
  chatFolders = new ChatFolders(getPref('chatFolders', {}))
  if (chatFolders.name(draft)) chatFolders.draft = draft
  nav()
  header()
})
const quota = new Map()
const pinned = new Set(getPref('pins', [])),
  folded = new Set(getPref('folded', []))
let simple = getPref('simple', false),
  oldestFirst = getPref('chatOrder', 'newest') === 'oldest',
  wide = getPref('wide', false)
let computer = getPref('computerUse', true)
let models = [],
  model = '',
  effort = '',
  mode = getPref('accessMode', 'full'),
  folder = null,
  files = [],
  drafts = new Map(),
  items = [],
  changes = [],
  usageInfo = null,
  tokens = {},
  loading = false,
  inactive = false
let trail = [null],
  at = 0
const access = { read: 'Только чтение', workspace: 'Рабочая папка', full: 'Полный доступ' }
if (!Object.hasOwn(access, mode)) mode = 'read'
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
const ratingDetails = $('#benchmark-details')
$('#benchmark-link').onclick = () => call('benchmark')
function modelScores(id) {
  return (ratings?.rows || []).filter((row) => row.id === id).sort((a, b) => b.score - a.score)
}
const effortOrder = ['low', 'medium', 'high', 'xhigh', 'max', 'ultra', 'persistent']
function comparisonFor(m) {
  const target = m.model === model ? effort : preferredEffort(m)
  const claude = (ratings?.rows || []).filter((row) => row.id.startsWith('claude-'))
  const shared = new Set(claude.map((row) => row.effort))
  const rows = modelScores(m.model).filter((row) => shared.has(row.effort))
  const measured =
    rows.find((row) => row.effort === target) ??
    rows.reduce(
      (highest, row) =>
        !highest || effortOrder.indexOf(row.effort) > effortOrder.indexOf(highest.effort) ? row : highest,
      null,
    )
  if (!measured) return
  const match = claude
    .filter((row) => row.effort === measured.effort)
    .sort((a, b) => Math.abs(a.score - measured.score) - Math.abs(b.score - measured.score))[0]
  const family = claude.filter((row) => row.id === match.id).sort((a, b) => b.score - a.score)
  const closest = family.find((row) => row.score <= measured.score) ?? family.at(-1)
  const name = closest.id.replace(
    /^claude-([a-z]+)-(\d+)(?:-(\d+))?$/,
    (_, family, major, minor) =>
      'Claude ' + family[0].toUpperCase() + family.slice(1) + ' ' + major + (minor ? '.' + minor : ''),
  )
  const fallback = measured.effort !== target
  const near = Math.abs(measured.score - closest.score) <= 3
  const sign = closest.score > measured.score ? '<' : near ? '≈' : '>'
  const label = (m.name || m.model).replace(/^GPT-([\d.]+)[ -](.+)$/i, '$2 $1')
  const level = (key) => (key === 'xhigh' ? 'xHigh' : key[0].toUpperCase() + key.slice(1))
  const brief =
    label +
    ' ' +
    level(measured.effort) +
    (fallback ? '*' : '') +
    ' ' +
    sign +
    ' ' +
    name.replace(/^Claude /, '') +
    ' ' +
    level(closest.effort)
  return { measured, closest, name, fallback, near, brief, target }
}
function showComparison(m, { measured, closest, name, fallback, near, target }) {
  const row = (title, entry) =>
    '<div class="row"><span>' +
    esc(title) +
    '<small>' +
    esc(levelName(entry.effort)) +
    '</small></span>' +
    gap +
    '<strong>' +
    ratingNumber.format(entry.score) +
    '</strong></div>'
  const selected = m.name || m.model
  $('#benchmark-copy').innerHTML =
    '<b>Intelligence Index</b>' +
    row(selected, measured) +
    row(name, closest) +
    (fallback
      ? '<small class="fallback">* Для режима «' +
        esc(levelName(target)) +
        '» нет пары замеров. Модель Claude выбрана на самом высоком общем уровне — «' +
        esc(levelName(measured.effort)) +
        '».</small>'
      : '') +
    '<small>Модель Claude выбираем на том же уровне мышления. ' +
    (closest.score > measured.score
      ? 'Все её результаты выше, показан минимальный. '
      : 'Показан ближайший балл не выше результата Codex. ') +
    (near
      ? 'Разница в пределах трёх баллов.'
      : 'Разница — ' + ratingNumber.format(Math.abs(measured.score - closest.score)) + '.') +
    '</small>' +
    '<small class="credit">Снимок от ' +
    esc(ratings.updated) +
    '</small>'
}
function renderComparisons() {
  const panel = pop.querySelector('.estimate')
  const button = $('#comparison-template').content.firstElementChild.cloneNode(true)
  panel.replaceChildren(button)
  function preview(m, result) {
    panel.hidden = !result
    if (!result) return
    button.querySelector('span').textContent = result.brief
    button.setAttribute('aria-label', result.brief + '. Оценка по Artificial Analysis. Подробнее')
    button.onclick = () => showComparison(m, result)
  }
  let initial
  for (const option of pop.querySelectorAll('.model-option')) {
    const m = models.find((x) => 'model:' + x.model === option.dataset.action)
    const result = m && comparisonFor(m)
    option.querySelector('.model-rating').textContent = result
      ? ratingNumber.format(result.measured.score)
      : '—'
    option.onpointerenter = option.onfocus = () => preview(m, result)
    if (!initial || m?.model === model) initial = option
  }
  if (initial) initial.onfocus()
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
  saveSelection()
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
  $('#error').hidden = true
  $('#toast').textContent = t
  $('#toast').hidden = false
  timer = setTimeout(() => ($('#toast').hidden = true), 2400)
}
const btn = (a, t, cls = '', attrs = '') =>
  '<button class="' + cls + '" data-action="' + esc(a) + '"' + attrs + '>' + t + '</button>'
const jobs = new Map()
const finished = new Map()
function taskBadge(key) {
  const result = finished.get(key)
  if (jobs.has(key))
    return '<span class="task-badge working" role="img" aria-label="В работе" title="В работе"></span>'
  if (!result) return ''
  return !result.error
    ? '<span class="task-badge ready" role="img" aria-label="Ответ готов" title="Ответ готов"></span>'
    : '<span class="task-badge failed" role="img" aria-label="Ошибка" title="' +
        esc(result.error) +
        '">!</span>'
}
const rowChat = (c) =>
  btn(
    'go:' + c.id,
    (pinned.has(c.id) ? I('pin') : '') +
      '<span class="clip" title="' +
      esc(c.title) +
      '">' +
      esc(c.title) +
      '</span>' +
      taskBadge(c.id),
    c.id === id ? 'active' : '',
    ' draggable="true"',
  )
$('#brand').innerHTML =
  '<button popovertarget="mode-picker" title="Выбрать режим" aria-haspopup="menu">' + I('logo') + 'Vesta' + I('down') + '</button>' +
  gap +
  icon('sort', 'sort', 'Порядок чатов') +
  icon('settings', 'settings', 'Настройки вида')
$('#create').innerHTML = I('new') + 'Новый чат<kbd>Ctrl N</kbd>'
$('#search').innerHTML = I('search') + 'Поиск<kbd>Ctrl K</kbd>'
function nav() {
  const folders = simple ? new Map() : chatFolders.list(chats),
    groups = new Map(),
    recent = [],
    pins = []
  for (const c of oldestFirst ? [...chats].reverse() : chats) {
    if (pinned.has(c.id)) {
      pins.push(c)
      continue
    }
    const key = chatFolders.key(c)
    if (!folders.has(key)) {
      recent.push(c)
      continue
    }
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(c)
  }
  let s = pins.length ? '<div class="group">Закреплённые</div>' + pins.map(rowChat).join('') : ''
  if (!simple) s += '<div class="group">Папки' + gap + icon('createFolder', 'plus', 'Создать папку') + '</div>'
  for (const [key, name] of folders) {
    const rows = groups.get(key) || []
    s += '<div class="folder-block" data-destination="' + esc(key) + '"><div class="folder-head">' + btn(
      'fold:' + key,
      I('folder') +
        '<span class="clip" title="' + esc(name) + '">' +
        esc(name) +
        '</span>' +
        gap +
        I(folded.has(name) ? 'chev' : 'down'),
      'folder',
      ' aria-expanded="' + !folded.has(name) + '"',
    ) + icon('folderMenu:' + key, 'more', 'Действия с папкой') + '</div>'
    if (!folded.has(name)) s += '<div class="nested">' + (rows.length
      ? rows.map(rowChat).join('')
      : btn('newInFolder:' + key, I('new') + 'Новый чат', 'empty-folder')) + '</div>'
    s += '</div>'
  }
  if (recent.length || folders.size)
    s += '<div class="recent-chats" data-destination=""><div class="group">Недавние</div>' + recent.map(rowChat).join('') + '</div>'
  if (!chats.length && !folders.size) s += '<div class="group">' + (loading ? 'Загрузка чатов…' : 'Пока нет чатов') + '</div>'
  $('nav').innerHTML = s
  sync()
}
function sync() {
  const blocked = !!running?.starting || !!running?.steering || loading || inactive
  if ($('#orbit').hidden) {
    $('#back').disabled = blocked || at === 0
    $('#forward').disabled = blocked || at === trail.length - 1
  }
  $('#create').disabled = blocked && !opening
  $('#profile').disabled = !!running || jobs.size > 0 || loading
  $('#profile').title = jobs.size
    ? 'Сначала дождись завершения задач во всех чатах'
    : profiles.find((x) => x.id === active)?.email || ''
  updateSend()
  $('main').style.setProperty('--w', wide ? '900px' : '736px')
}
function panel(visible) {
  $('button.quota')?.remove()
  $('aside').hidden = !visible
  if (visible) $('footer').insertAdjacentHTML('beforeend', ring)
  usage()
  updateRing()
  $('#panel').setAttribute('aria-expanded', String(visible))
  hide()
}
function header() {
  const c = currentChat(),
    group = chatFolders.name(chatFolders.key(c)),
    label = group || (c?.home ? 'Vesta' : short(c?.cwd || folder)) || (!id ? 'Выбрать папку' : ''),
    draft = chatFolders.name(chatFolders.draft)
  $('#bar').innerHTML =
    (label
      ? btn(id ? 'drawer' : 'folder', I('folder') + '<span class="clip">' + esc(label) + '</span>', 'crumb') +
        '<span class="dim slash">/</span>'
      : '') +
    '<strong class="clip">' +
    esc(c?.title || (id ? 'Чат' : 'Новый чат' + (draft ? ' · ' + draft : ''))) +
    '</strong>' +
    icon('options', 'down', 'Действия с чатом') +
    gap +
    (changes.length ? btn('diff', I('file') + counts(changes.flatMap((turn) => turn.files)), 'diff') : '') +
    (id ? icon('pin', 'pin', pinned.has(id) ? 'Открепить' : 'Закрепить') : '') +
    icon('drawer', 'right', 'Сведения о чате')
  if (pinned.has(id)) $('[data-action=pin]').classList.add('pinned')
}
function chatSelection(chat) {
  const saved = getPref('selection.' + chat.id, null)
  if (saved?.pending || (!chat.model && saved)) return saved
  return {
    model: chat.model,
    effort: chat.effort ?? (saved?.model === chat.model ? saved?.effort : null),
  }
}
function saveSelection() {
  if (id) pref('selection.' + id, { model, effort, pending: true })
  else {
    pref('model', model)
    pref('effort.' + model, effort)
  }
}
function chooseModel(name, level) {
  let m = models.find((x) => x.model === name)
  if (!m && (!id || !name)) m = models.find((x) => x.default) || models[0]
  model = m?.model || name || ''
  fast = !!m?.fastTier && getPref(fastKey(), false) === true
  effort = !m ? level || '' : m.efforts.includes(level) ? level : preferredEffort(m)
}
function restoreSelection() {
  const selection = id ? chatSelection(currentChat() || { id }) : { model: getPref('model', '') }
  chooseModel(selection.model, selection.effort)
}
function preferredEffort(m) {
  const saved = id ? '' : getPref('effort.' + m?.model, '')
  return m?.efforts.includes(saved) ? saved : m?.efforts.includes(m.effort) ? m.effort : m?.efforts[0] || ''
}
function desktopTask() {
  const active = [...jobs.values()].filter((job) => job.usingDesktop && !job.done)
  const current = running?.usingDesktop && !running.done ? running : null
  if (current?.desktopTimer) return current
  return active.find((job) => job.desktopTimer) || current || active[0]
}
function updateComputer() {
  const button = $('#computer')
  if (!button) return
  const task = desktopTask()
  const enabled = mode === 'full' && computer
  button.classList.toggle('controlling', !!task)
  button.setAttribute('aria-pressed', String(!!task || enabled))
  button.disabled = task ? !task.turn || task.starting || task.stopping : !!(running || loading || inactive)
  const title = task
    ? (task.stopping ? 'Останавливаю… · ' : 'Остановить задачу с управлением компьютером · ') +
      (chats.find((c) => c.id === task.key)?.title || 'Новый чат')
    : mode !== 'full'
      ? 'Управление компьютером доступно при полном доступе'
      : enabled
        ? 'Автоматическое управление компьютером разрешено · Отключить'
        : 'Разрешить автоматическое управление компьютером'
  button.title = title
  button.setAttribute('aria-label', title)
}
const markdownIcon =
  '<svg viewBox="0 0 20 16" fill="none" stroke="currentColor" aria-hidden="true">' +
  '<rect x="1" y="1.5" width="18" height="13" rx="2.5" stroke-width="1.25"/>' +
  '<path d="M4 11V5l3 3.5L10 5v6M14.5 5v6m-2.25-2.4L14.5 11l2.25-2.4" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/></svg>'
function tools() {
  if (reasoning.matches(':popover-open')) reasoning.hidePopover()
  const m = models.find((x) => x.model === model)
  $('.tools').innerHTML =
    icon('attach', 'plus', 'Прикрепить файлы') +
    '<button id="mode" popovertarget="access-menu" aria-expanded="false" aria-haspopup="menu" data-access="' +
    mode +
    '" title="' +
    access[mode] +
    '">' +
    I(accessIcons[mode]) +
    access[mode] +
    I('down') +
    '</button>' +
    '<button id="computer" data-action="computer">' +
    I('monitor') +
    '</button>' +
    '<button id="preview-toggle" aria-controls="draft-text" aria-pressed="' + previewEnabled +
    '" aria-label="Подсветка Markdown" title="Подсветка Markdown (Ctrl+Shift+M)">' + markdownIcon + '</button>' +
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
    (running
      ? '<button class="icon" id="stop" data-action="stop" title="Остановить" aria-label="Остановить">' +
        '<svg viewBox="0 0 11 11" aria-hidden="true"><rect width="11" height="11" rx="2" fill="currentColor"/></svg></button>'
      : '') +
    '<button class="icon" id="send" data-action="send" title="' +
    (running ? 'Уточнить задачу' : 'Отправить') +
    '">' +
    I('send') +
    '</button>'
  renderFast(m)
  $('.tools')
    .querySelectorAll('button:not(#send):not(#stop):not(#preview-toggle):not([data-action=attach])')
    .forEach((b) => (b.disabled = loading || running || inactive))
  $('#preview-toggle').onclick = togglePreview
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
      const exhausted = left === 0 && minutes !== 0
      return { label, left, reset, minutes, time, date, tone, duration, exhausted }
    })
}
function quotaArc(d) {
  return `<path d="${d}"/><path class="remaining" d="${d}" pathLength="100" stroke-dasharray="0 100"/>`
}
const ringFace = `<svg viewBox="0 0 40 40" aria-hidden="true">
    ${quotaArc('M2.25 17 A18 18 0 0 1 37.75 17')}
    ${quotaArc('M2.25 23 A18 18 0 0 0 37.75 23')}
  </svg><span>—</span>`
const ring = `<button data-action="limits" class="quota" aria-label="Лимиты">${ringFace}</button>`
let nextLimitCheck = 0
function updateRing() {
  const b = $('button.quota')
  if (!b) return
  const list = windows()
  paintRing(b, list)
  for (const row of pop.querySelectorAll('.account-row')) {
    const data = quota.get(row.dataset.profile)
    if (data) paintRing(row.querySelector('.quota'), windows(Date.now(), data))
  }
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
  const empty = list.filter(w => w.exhausted)
  const timer = upper?.exhausted ? upper : lower?.exhausted ? lower : upper ?? lower
  b.querySelector('span').textContent = timer?.time ?? '—'
  b.classList.toggle('exhausted', !!empty.length)
  const status = b.closest('.account-row')?.querySelector('.quota-status')
  if (status) {
    const periods = empty.map(w => w.duration === 300 ? '5 ч' : w.duration === 10080 ? '7 д' : 'Лимит')
    status.textContent = periods.length ? periods.join(' / ') + ' · 0%' : ''
  }
  b.querySelectorAll('.remaining').forEach((arc, i) => {
    const w = i === 0 ? upper : lower
    arc.classList.toggle('exhausted', !!w?.exhausted)
    arc.setAttribute('stroke-dasharray', w?.exhausted ? 'none' : (w && w.minutes !== 0 ? w.left : 0) + ' 100')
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
            : (x.exhausted ? 'исчерпан' : x.left + '% осталось') + (x.date ? ' · сброс ' + x.date : '')),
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
          '<span class="model-rating"></span>' +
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
      ' токенов<button class="context-info" popovertarget="context-warning" aria-label="Об изменении контекста">!</button>' +
      '<div id="context-warning" popover>Для этого чата со следующего запроса. Большой контекст может быстрее расходовать лимит.</div>'
    : 'Для этой модели нет данных о большем окне.'
  const nav =
    '<button class="model-versions">' +
    (older ? I('back') + 'Старые версии' : 'Старые версии' + gap + I('chev')) +
    '</button>'
  const heading =
    '<div class="model-columns"><span>Модель</span>' +
    gap +
    '<span title="Artificial Analysis Intelligence Index">Индекс</span><span>Контекст</span></div>'
  const estimatePanel = '<div class="estimate" hidden></div>'
  const content = older
    ? nav + heading + list + estimatePanel
    : heading +
      list +
      (previous.length ? nav : '') +
      estimatePanel +
      toggle +
      '<div class="long-note">' +
      note +
      '</div>'
  menu(b, '<div class="model-menu">' + content + '</div>')
  renderComparisons()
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
const notice = $('#notice')
function editChatTitle(title, isFolder = false, validate = () => '') {
  const dialog = $('#rename-chat')
  if (dialog.open) return Promise.resolve(null)
  const input = dialog.querySelector('input')
  const save = dialog.querySelector('.primary')
  const warning = dialog.querySelector('[role=alert]')
  $('#rename-title').textContent = isFolder ? (title ? 'Переименовать папку' : 'Новая папка') : 'Переименовать чат'
  input.placeholder = isFolder ? 'Название папки' : 'Название чата'
  input.setAttribute('aria-label', input.placeholder)
  save.textContent = isFolder && !title ? 'Создать' : 'Сохранить'
  input.value = title
  input.oninput = () => {
    const value = input.value.trim()
    warning.textContent = validate(value)
    warning.hidden = !warning.textContent
    save.disabled = !value || value === title || !warning.hidden
  }
  input.oninput()
  dialog.returnValue = 'cancel'
  dialog.querySelector('[type=button]').onclick = () => dialog.close('cancel')
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === 'save' ? input.value.trim() : null)
    dialog.showModal()
    input.select()
  })
}
function ask(title, detail, action, danger = false) {
  if (notice.open) return Promise.resolve(false)
  notice.returnValue = 'cancel'
  notice.querySelector('strong').textContent = title
  notice.querySelector('p').textContent = detail
  const accept = notice.querySelector('[value=accept]')
  accept.textContent = action || 'Закрыть'
  accept.classList.toggle('danger', danger)
  notice.querySelector('[autofocus]').hidden = !action
  return new Promise((resolve) => {
    notice.onclose = () => resolve(notice.returnValue === 'accept')
    notice.showModal()
  })
}
async function toggleWindow() {
  const m = models.find((x) => x.model === model)
  if (!m?.extended) return
  const enabled = !choice(m).enabled
  const size = enabled ? m.extended : m.window
  if (
    !enabled &&
    usageInfo?.used > size &&
    !(await ask(
      'Уменьшить окно контекста?',
      'Текущий контекст больше стандартного окна. Codex может сжать историю при следующем сообщении.',
      'Уменьшить',
    ))
  )
    return
  setWindowChoice({ enabled, pending: true })
  tools()
  modelMenu($('#model'))
}

function contextMeter(used, size, estimateSize = false, estimateUsed = false) {
  const pct = size && used != null ? (used / size) * 100 : null
  const f = fullContext ? fmt : shortTokens
  const ratio = used == null ? '—' : (estimateUsed ? '≈' : '') + f(used)
  const details = size ? ' / ' + (estimateSize ? '≈' : '') + f(size) : ''
  const exact = pct != null ? pct.toFixed(1) + '%' : ''
  const context =
    '<strong>' +
    ratio +
    '</strong><span>' +
    details +
    (fullContext && exact ? ' · ' + exact : '') +
    '</span>' +
    (pct != null ? '<span class="ctx-bar"><i></i></span>' : '')
  return { context, pct, exact }
}
function usage() {
  const used = usageInfo?.used ?? (id ? null : 0)
  const selected = models.find((m) => m.model === model)
  const switching = model && usageInfo?.model && usageInfo.model !== model
  const { enabled, pending } = choice(selected)
  const actual = !pending && !switching && usageInfo?.window > 0
  const size = actual ? usageInfo.window : enabled ? selected.extended : estimate(selected)
  const { context, pct, exact } = contextMeter(used, size, !actual && (enabled || pending), usageInfo?.imported)
  const refocus = document.activeElement?.dataset.action === 'context'
  $('.line').innerHTML =
    btn('context', context, 'ctx') +
    btn('compression', I('down'), 'compact-menu') +
    (enabled ? '<span class="long-tag" title="Расширенный контекст">Расш.</span>' : '') +
    gap
  if ($('aside').hidden) {
    $('.line').insertAdjacentHTML('beforeend', ring)
    updateRing()
  }
  const button = $('.line .ctx')
  const compactButton = $('.compact-menu')
  compactButton.title = running?.compacting
    ? 'Сжимаем контекст…'
    : 'Сжатие контекста · ' + (autoCompact ? autoCompact + '%' : 'Авто')
  compactButton.setAttribute('aria-label', compactButton.title)
  compactButton.disabled = running || loading
  const hint = [
    'Контекст: ' +
      (used == null ? '—' : fmt(used)) +
      (size ? ' / ' + fmt(size) : '') +
      (exact ? ' · ' + exact : ''),
    usageInfo?.imported ? 'Оценка из импортированной сессии. Уточнится после ответа.' : actual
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

function inline(s, pictures, streaming) {
  if (s.includes('\n')) {
    const lines = s.split(/\r?\n/)
    return lines.map((line, i) => inline(line, pictures, streaming && i === lines.length - 1)).join('\n')
  }
  const pattern =
    /\x60([^\x60\n]*)\x60|!?\[([^\]\n]*)\]\(((?:[^()\n]|\([^()\n]*\))+)\)|https?:\/\/[^\s<>"\x60*]+|\*\*|~~|\*|\x60/gi
  const tags = { '**': 'b', '*': 'em', '~~': 's' }
  const open = []
  let result = '',
    pos = 0
  for (const match of s.matchAll(pattern)) {
    result += esc(s.slice(pos, match.index))
    const [raw, code, label, target] = match
    pos = match.index + raw.length
    if (code !== undefined) {
      result += '<code>' + esc(code) + '</code>'
      continue
    }
    if (raw === '\x60') {
      if (streaming) {
        result += '<code>' + esc(s.slice(pos)) + '</code>'
        pos = s.length
        break
      }
      result += raw
      continue
    }
    if (tags[raw]) {
      if (open.at(-1)?.marker === raw) {
        result += '</' + tags[raw] + '>'
        open.pop()
      } else if (streaming && pos === s.length) {
        // A delimiter can arrive one character at a time.
        continue
      } else if (!s[pos] || /\s/.test(s[pos]) || open.some(frame => frame.marker === raw)) {
        result += raw
      } else {
        open.push({ marker: raw, start: result.length })
        result += '<' + tags[raw] + '>'
      }
      continue
    }
    if (raw.startsWith('!') && Object.hasOwn(pictures, raw)) {
      result += picture(pictures[raw], label || 'Изображение', 'answer-image', fileView.linkTarget(target))
      continue
    }
    let url = target ? fileView.linkTarget(target) : raw.replace(/[.,;:!?»]+$/, '')
    if (!target && url.endsWith(')') && url.split(')').length > url.split('(').length) url = url.slice(0, -1)
    if (!/^(?:https?:\/\/|file:\/\/\/|[a-z]:[\\/])/i.test(url)) {
      result += esc(raw)
      continue
    }
    const local = !/^https?:/i.test(url)
    const folderLink = local && (/[\\/]$/.test(url) || /^(?:открыть папку|папка|open folder)$/i.test(label))
    result +=
      '<a href="#" class="chat-link" data-url="' +
      esc(url) +
      '" title="' +
      esc(local ? 'Просмотреть · ' + url : url) +
      '">' +
      (local ? folderLink ? I('folder') : fileView.describe(url).icon : '') +
      esc(label || url).replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>') +
      '</a>'
    if (!target) result += esc(raw.slice(url.length))
  }
  result += esc(s.slice(pos))
  for (const { marker, start } of open.reverse()) {
    const tag = tags[marker]
    if (streaming) result += '</' + tag + '>'
    else result = result.slice(0, start) + marker + result.slice(start + tag.length + 2)
  }
  return result
}
function picture(src, name, kind, url = '') {
  return (
    '<button class="picture ' +
    kind +
    '" data-url="' +
    esc(url) +
    '" title="' +
    esc(name) +
    '"><img loading="lazy" src="' +
    esc(src) +
    '" alt="' +
    esc(name) +
    '"></button>'
  )
}
function tableCells(line) {
  const cells = []
  let value = ''
  const row = line.trim().replace(/^\|/, '')
  for (let i = 0; i < row.length; i++) {
    if (row[i] === '\\' && row[i + 1] === '|') value += row[++i]
    else if (row[i] === '\x60' && row.indexOf('\x60', i + 1) !== -1) {
      const end = row.indexOf('\x60', i + 1)
      value += row.slice(i, end + 1).replaceAll('\\|', '|')
      i = end
    } else if (row[i] === '|') {
      cells.push(value.trim())
      value = ''
    } else value += row[i]
  }
  if (value || !row.endsWith('|')) cells.push(value.trim())
  return cells
}
function tableBlock(text, format, paragraph) {
  if (!text.includes('|') || !text.includes('-')) return paragraph(text)
  const lines = text.split(/\r?\n/)
  let start = 0, html = ''
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].includes('|') || !/^[\s:|-]+$/.test(lines[i]) || !lines[i - 1].includes('|')) continue
    const rules = tableCells(lines[i])
    if (!rules.length || rules.length > 128 || !rules.every(rule => /^:?-+:?$/.test(rule))) continue
    const header = tableCells(lines[i - 1])
    if (header.length !== rules.length) continue
    if (start < i - 1) html += paragraph(lines.slice(start, i - 1).join('\n'))
    const row = (cells, tag) => '<tr>' + rules.map((rule, j) => {
      const align = !rule.endsWith(':') ? 'left' : rule.startsWith(':') ? 'center' : 'right'
      return '<' + tag + ' class="cell-' + align + '">' + format(cells[j] || '') + '</' + tag + '>'
    }).join('') + '</tr>'
    html += '<div class="table-scroll" tabindex="0"><table><thead>' + row(header, 'th') + '</thead><tbody>'
    while (i + 1 < lines.length && lines[i + 1].includes('|')) html += row(tableCells(lines[++i]), 'td')
    html += '</tbody></table></div>'
    start = i + 1
    i++
  }
  return html + (start < lines.length ? paragraph(lines.slice(start).join('\n')) : '')
}
function markdown(s, pictures = {}, streaming = false) {
  const format = (value) => inline(value, pictures, streaming)
  return s
    .split('\x60\x60\x60')
    .map((part, i) => {
      if (i % 2) return '<pre>' + esc(part.replace(/^[\w+-]*\r?\n/, '').trimEnd()) + '</pre>'
      return part
        .trim()
        .split(/\r?\n\s*\r?\n/)
        .map((block) => tableBlock(block, format, (x) => {
          if (x.includes('](')) {
            const lines = x.split(/\r?\n/)
            const cards = lines.map(fileView.card)
            if (cards.some(Boolean))
              return lines.map((line, i) => cards[i] || '<p>' + format(line) + '</p>').join('')
          }
          const lines = x.split(/\r?\n/)
          const list = lines.every(l => /^[-*] /.test(l)) ? 'ul' :
            lines.every(l => /^\d+\. /.test(l)) ? 'ol' : null
          if (list)
            return '<' + list + '>' + lines.map(l => '<li>' + format(l.slice(l.indexOf(' ') + 1)) + '</li>').join('') +
              '</' + list + '>'
          if (lines.every(l => /^> ?/.test(l)))
            return '<blockquote>' + lines.map(l => format(l.replace(/^> ?/, ''))).join('<br>') + '</blockquote>'
          return (
            '<p>' +
            format(x)
              .replace(/^#{1,6} (.*)$/gm, '<b>$1</b>')
              .replaceAll('\n', '<br>') +
            '</p>'
          )
        }))
        .join('')
    })
    .join('')
}
// Patch the open block in place so a growing table keeps its scroll position.
function patchMarkdown(parent, content, animate, fixed = 0) {
  let node = parent.childNodes[fixed]
  for (const next of [...content.childNodes]) {
    const after = node?.nextSibling
    if (node?.isEqualNode(next)) {
      node = after
      continue
    }
    if (next.nodeType === Node.TEXT_NODE && (node?.nodeType === Node.TEXT_NODE || node?.classList?.contains('md-flow'))) {
      const before = node.textContent
      if (animate && next.data.length > before.length && next.data.startsWith(before)) {
        let flow = node
        if (node.nodeType === Node.TEXT_NODE) {
          flow = document.createElement('span')
          flow.className = 'md-flow'
          node.replaceWith(flow)
          flow.append(node)
        }
        const addition = document.createElement('span')
        addition.textContent = next.data.slice(before.length)
        flow.append(addition)
        addition.animate([{ opacity: 0.18 }, { opacity: 1 }], { duration: 170, easing: 'ease-out' })
          .finished.then(() => {
            const previous = addition.previousSibling
            if (previous?.nodeType === Node.TEXT_NODE) {
              previous.appendData(addition.textContent)
              addition.remove()
            } else addition.replaceWith(addition.textContent)
            if (!flow.childElementCount) flow.replaceWith(flow.textContent)
          }).catch(() => {})
      } else if (!animate || before !== next.data) node.replaceWith(next)
    } else if (node?.nodeType === Node.ELEMENT_NODE && node.nodeName === next.nodeName &&
      node.attributes.length === next.attributes.length &&
      [...node.attributes].every(a => next.getAttribute(a.name) === a.value)) {
      patchMarkdown(node, next, animate)
    } else if (node) node.replaceWith(next)
    else parent.append(next)
    node = after
  }
  while (node) {
    const after = node.nextSibling
    node.remove()
    node = after
  }
}
function markdownStream(body) {
  const template = document.createElement('template')
  const pictures = {}
  let tail = '', fixed = 0
  function draw(html, animate) {
    template.innerHTML = html
    patchMarkdown(body, template.content, animate, fixed)
  }
  return {
    pictures,
    append(delta, animate) {
      tail += delta
      // Paragraphs and closed fences can no longer change with the next token.
      let cut = 0, fenced = false
      for (const token of tail.matchAll(/\x60{3}|\r?\n[ \t]*\r?\n/g)) {
        if (token[0] === '\x60\x60\x60') {
          fenced = !fenced
          cut = fenced ? token.index : token.index + 3
        } else if (!fenced) cut = token.index + token[0].length
      }
      if (cut) {
        draw(markdown(tail.slice(0, cut), pictures), animate)
        fixed = body.childNodes.length
        tail = tail.slice(cut)
      }
      if (tail) draw(markdown(tail, pictures, true), animate)
    },
    finish(value, pictures) {
      fixed = 0
      tail = ''
      draw(markdown(value, pictures), false)
    },
  }
}
function counts(list) {
  let a = 0,
    d = 0
  for (const c of list.flatMap((file) => file.patches || [file])) {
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
function elapsed(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000))
  return seconds < 60
    ? seconds + ' с'
    : Math.floor(seconds / 60) + ' мин' + (seconds % 60 ? ' ' + (seconds % 60) + ' с' : '')
}
function trace(list, duration, index) {
  const time = duration == null ? '' : ' · ' + elapsed(duration)
  if (!list.length) return '<div class="trace-time">' + I('logo') + 'Ответ за ' + elapsed(duration) + '</div>'
  const count = list.filter((step) => step.kind !== 'commentary').length
  return (
    '<details class="work" data-turn-index="' +
    index +
    '"><summary>' +
    I('logo') +
    (count ? 'Действия · ' + count : 'Ход работы') +
    time +
    I('chev') +
    '</summary><div class="trace"></div></details>'
  )
}
function traceRow(step, index) {
  if (step.kind === 'commentary')
    return (
      '<div class="trace-note">' +
      I('comment') +
      '<div>' +
      markdown(step.text, step.pictures) +
      '</div></div>'
    )
  const failed = ['failed', 'declined'].includes(step.status)
  let { glyph, label } = describeStep({ ...step, done: true }, failed)
  const command = step.kind === 'commandExecution'
  if (command && (!step.action || step.action.type === 'unknown')) {
    const clean = step.label.replace(
      /^.*?\b(?:pwsh|powershell|cmd)(?:\.exe)?["']?\s+(?:-command|-c|\/c)\s+["']?/i,
      '',
    )
    const first = clean.split(/[;\r\n|]/, 1)[0].trim()
    const file = first.match(
      /^(Get-Content|Select-String|Get-ChildItem)\s+(?:-(?:Literal)?Path\s+)?["']?([^"'\s]+)/i,
    )
    if (file && !file[2].startsWith('-')) {
      const [icon, name] = {
        'get-content': ['file', 'Чтение'],
        'select-string': ['search', 'Поиск'],
        'get-childitem': ['folder', 'Просмотр папки'],
      }[file[1].toLowerCase()]
      glyph = icon
      label = name + ' · ' + short(file[2])
    } else label = first.startsWith('$') ? 'Команда PowerShell' : first || 'Команда'
    if (failed) label = 'Ошибка · ' + label
  }
  const expandable = command || step.output || step.changes?.length
  const time = step.durationMs > 0 ? '<small>' + elapsed(step.durationMs) + '</small>' : ''
  const content = I(glyph) + '<span class="clip">' + esc(label.slice(0, 160)) + '</span>' + time
  const cls = failed ? 'trace-row failed' : 'trace-row'
  return expandable
    ? '<details class="' +
        cls +
        '" data-step="' +
        index +
        '"><summary>' +
        content +
        I('chev') +
        '</summary></details>'
    : '<div class="' + cls + '">' + content + '</div>'
}
$('#content').addEventListener(
  'toggle',
  (e) => {
    const row = e.target
    if (!row.open || !row.isConnected) return
    const group = row.closest('.work[data-turn-index]')
    if (!group) return
    const list = items.at(Number(group.dataset.turnIndex))?.steps
    if (!list) return
    if (row === group) {
      const trace = group.querySelector('.trace')
      if (!trace.childElementCount) trace.innerHTML = list.map(traceRow).join('')
    } else if (row.hasAttribute('data-step') && !row.querySelector('pre')) {
      const step = list[Number(row.dataset.step)]
      const detail = document.createElement('pre')
      detail.tabIndex = 0
      detail.textContent = [
        step.kind === 'commandExecution' ? step.label : '',
        step.changes?.map((c) => c.path).join('\n'),
        step.output,
      ]
        .filter(Boolean)
        .join('\n\n')
      row.append(detail)
    }
  },
  true,
)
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
function draftHTML(value) {
  const html = markdown(value)
  return /<(?:b|em|s|a|code|pre|ul|ol|blockquote|button|table)\b/.test(html) ? html : esc(value).replaceAll('\n', '<br>')
}
function userMessageHTML(value, files = []) {
  const attachments = files
    .map((f) => {
      if (f.src) return picture(f.src, f.name, 'thumbnail', f.path ? encodeURI(f.path) : '')
      if (!f.path) return '<span class="file-label">' + esc(f.name) + '</span>'
      return '<a href="#" class="chat-link file-chip" data-url="' + esc(encodeURI(f.path)) +
        '" title="Просмотреть · ' + esc(f.path) + '">' + I('file') +
        '<span class="clip">' + esc(f.name) + '</span></a>'
    })
    .join('')
  return (
    (attachments ? '<div class="message-files">' + attachments + '</div>' : '') +
    (value ? '<div class="mine">' + draftHTML(value) + '</div>' : '')
  )
}
const viewer = $('#image-viewer')
viewer.onclick = () => viewer.close()
viewer.onclose = () => viewer.querySelector('img').removeAttribute('src')
function openMessageLink(event) {
  const link = event.target.closest('.chat-link, .file-card')
  if (link) {
    event.preventDefault()
    const url = link.dataset.url
    if (/^https?:/i.test(url)) call('link', url).catch(error)
    else fileView.open(url)
    return
  }
  const button = event.target.closest('.picture')
  const img = button?.querySelector('img')
  if (!img) return
  fileView.open(button.dataset.url, img.src, img.alt)
}
$('#content').addEventListener('click', openMessageLink)
$('#attachments').addEventListener('click', openMessageLink)
function enlargeImage(img) {
  const full = viewer.querySelector('img')
  full.src = img.src
  full.alt = img.alt
  viewer.showModal()
}
document.addEventListener(
  'error',
  (event) => {
    const img = event.target
    if (img.tagName !== 'IMG') return
    const button = img.closest('.picture')
    if (button) {
      const label = document.createElement('span')
      label.className = 'file-label'
      label.textContent = img.alt
      label.title = 'Изображение недоступно'
      button.replaceWith(label)
    }
  },
  true,
)
const changeByTurn = new Map()
function indexChanges(list, offset) {
  for (const [i, item] of list.entries()) {
    if (item.user || !item.steps?.some(s => s.changes?.length)) continue
    const files = groupFiles(
      item.steps.filter((s) => !['failed', 'declined'].includes(s.status)).flatMap((s) => s.changes || []),
    )
    if (!files.length) continue
    const order = i + offset
    changeByTurn.set(order, changes.length)
    changes.push({ files, order })
  }
}
function itemHTML(item, i) {
  if (item.user) return userMessageHTML(item.text, item.images)
  const list = item.steps || []
  const index = changeByTurn.get(i)
  const cost = tokens[item.turnId]
  const work = list.length || item.duration ? trace(list, item.duration, i) : ''
  const card = index == null ? '' : changeCard(changes[index].files, index)
  if (!item.text?.trim()) return work + card
  return (
    work +
    '<div class="reply">' +
    markdown(item.text || '', item.pictures) +
    '</div>' +
    card +
    '<div class="stats">' +
    icon('copy:' + i, 'copy', 'Копировать ответ') +
    icon('more:' + i, 'more', 'Действия') +
    '<span data-cost="' +
    esc(item.turnId || '') +
    '">' +
    (cost ? 'Токены · ' + fmt(cost) : '') +
    '</span>' +
    '</div>'
  )
}
const historyPageSize = 12
let renderedCount = 0
let historyFrame = 0
function historyPage(start, end) {
  const html = items.slice(start, end).map((item, i) => itemHTML(item, start + i - items.length)).join('')
  return '<div class="history-page" data-count="' + (end - start) + '">' +
    messageDate(items.slice(start, end)) + html + '</div>'
}
function display(rebuildNav = true, count = historyPageSize) {
  cancelAnimationFrame(historyFrame)
  historyFrame = 0
  changes = []
  changeByTurn.clear()
  indexChanges(items, -items.length)
  renderedCount = Math.min(items.length, count)
  const pages = []
  for (let end = items.length; end > items.length - renderedCount; end -= historyPageSize)
    pages.push(historyPage(Math.max(items.length - renderedCount, end - historyPageSize), end))
  $('#content').innerHTML =
    (items.length
      ? pages.reverse().join('')
      : '<div class="empty">' +
        I('logo') +
        '<h1>С чего начнём?</h1>' +
        btn('suggest:0', I('code') + 'Разобрать код') +
        btn('suggest:1', I('file') + 'Составить план') +
        '</div>')
  if (!fileView.current()) closeDrawer()
  header()
  if (rebuildNav) nav()
  tools()
  bottom()
  scheduleHistory()
}
function messageDate(list) {
  const time = list.find((i) => i.time)?.time
  return time
    ? '<div class="time">' +
        new Date(time * 1000).toLocaleString('ru-RU', { dateStyle: 'long', timeStyle: 'short' }) +
        '</div>'
    : ''
}
let historyToken
async function prependHistory(token) {
  try {
    const older = await call('earlier', token)
    if (!older || historyToken !== token) return
    tokens = older.tokens || {}
    if (!usageInfo?.live && older.usage) {
      usageInfo = { ...older.usage, model: currentChat()?.model }
      usage()
    }
    const content = $('#content')
    for (const node of content.querySelectorAll('[data-cost]')) {
      const cost = tokens[node.dataset.cost]
      if (cost) node.textContent = 'Токены · ' + fmt(cost)
    }
    if (older.items.length) {
      // Negative turn indices stay stable as earlier messages arrive.
      indexChanges(older.items, -items.length - older.items.length)
      for (let end = older.items.length; end > 0; end -= 4096)
        items.unshift(...older.items.slice(Math.max(0, end - 4096), end))
      header()
      scheduleHistory()
    }
  } catch {
    if (historyToken === token) toast('Не удалось загрузить начало истории')
  } finally {
    if (historyToken === token) historyToken = null
  }
}
let followBottom = true
const chatFeed = $('#feed')
function scheduleHistory() {
  if (historyFrame || items.length <= historyPageSize) return
  historyFrame = requestAnimationFrame(() => {
    historyFrame = 0
    const height = chatFeed.clientHeight
    if (!height) return
    const content = $('#content')
    if (chatFeed.scrollTop < height && renderedCount < items.length) {
      const end = items.length - renderedCount
      const start = Math.max(0, end - historyPageSize)
      const first = content.firstElementChild
      const anchor = first?.querySelector(':scope > :not(.time)') || first
      const y = anchor?.getBoundingClientRect().top
      content.insertAdjacentHTML('afterbegin', historyPage(start, end))
      renderedCount += end - start
      if (followBottom) bottom()
      else if (anchor) chatFeed.scrollTop += anchor.getBoundingClientRect().top - y
      if (chatFeed.scrollTop < height) scheduleHistory()
    } else if (followBottom && renderedCount > historyPageSize * 2) {
      // Drop previously visited pages only when they are well above the viewport.
      const cutoff = chatFeed.getBoundingClientRect().top - height
      const pages = [...content.querySelectorAll(':scope > .history-page')]
      const stale = pages.slice(0, -2).filter(page => page.getBoundingClientRect().bottom < cutoff)
      for (const page of stale) {
        renderedCount -= Number(page.dataset.count)
        page.remove()
      }
      if (stale.length) bottom()
    }
  })
}
chatFeed.addEventListener('scroll', () => {
  followBottom = chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight < 4
  scheduleHistory()
})
new ResizeObserver(() => {
  if (followBottom) bottom()
  scheduleHistory()
}).observe($('#content'))
function bottom() {
  followBottom = true
  $('#feed').scrollTop = $('#feed').scrollHeight
}
async function refresh(render = true) {
  chats = await call('list')
  if (render) nav()
}
let opening = null
function highlightChat(key) {
  const selected = $('nav button.active')
  const target = key ? document.querySelector('nav [data-action="go:' + CSS.escape(key) + '"]') : null
  if (selected !== target) {
    selected?.classList.remove('active')
    target?.classList.add('active')
  }
}
async function openChat(key, record = true, initial = false) {
  if (running?.starting || running?.steering || (loading && !opening) || inactive) return false
  if (opening?.key === key || (!initial && key && id === key && !opening)) return false
  const request = { key }
  const interrupted = !!opening
  opening = request
  loading = true
  highlightChat(key)
  sync()
  $('#chat').inert = true
  chatFeed.setAttribute('aria-busy', 'true')
  const indicator = setTimeout(() => {
    if (opening === request) chatFeed.classList.add('waiting')
  }, 140)
  try {
    const pending = jobs.get(key)
    const result = pending || (key ? await call('recent', key) : { items: [] })
    if (request !== opening) return false
    if ((!key || pending) && interrupted) void call('read', null).catch(() => {})
    if (!result) return false
    if (running) {
      running.tokens = tokens
      running.usage = usageInfo
    }
    if (text.value || files.length || attaching) drafts.set(id, { text: text.value, files })
    else drafts.delete(id)
    running = pending || null
    const status = finished.get(key)
    finished.delete(key)
    id = key
    items = result.items
    tokens = result.tokens || {}
    usageInfo =
      pending?.usage ??
      status?.usage ??
      (result.usage ? { ...result.usage, model: currentChat()?.model } : null)
    files = drafts.get(id)?.files || []
    text.value = drafts.get(id)?.text || ''
    drafts.delete(id)
    text.oninput()
    if (record && trail[at] !== id) trail.splice(++at, Infinity, id)
    if (pending) {
      model = pending.model
      effort = pending.effort
      fast = pending.fast
      mode = pending.mode
    } else {
      restoreSelection()
      const saved = getPref('accessMode', 'full')
      mode = Object.hasOwn(access, saved) ? saved : 'read'
    }
    loading = false
    historyToken = result.earlier
    display(initial || !!status)
    if (pending) {
      $('.empty')?.remove()
      if (pending.mine) $('#content').append(pending.mine)
      $('#content').append(pending.live)
      bottom()
    }
    if (usageInfo?.live && usageInfo.model === model) showUsage(usageInfo)
    if (status?.error) error(status.error)
    if (historyToken) void prependHistory(historyToken)
    if (!initial && !reduceMotion.matches) {
      chatFeed.getAnimations().forEach((a) => a.cancel())
      chatFeed.animate(
        [
          { opacity: 0.55, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 155, easing: ease },
      )
    }
    return true
  } catch (e) {
    if (opening === request) throw e
    return false
  } finally {
    clearTimeout(indicator)
    if (opening === request) {
      opening = null
      loading = false
      highlightChat(id)
      chatFeed.classList.remove('waiting')
      chatFeed.removeAttribute('aria-busy')
      $('#chat').inert = false
      sync()
      text.focus({ preventScroll: true })
    }
  }
}

function hide() {
  $('nav .context-target')?.classList.remove('context-target')
  if (ratingDetails.matches(':popover-open')) ratingDetails.hidePopover()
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
function groupFiles(patches) {
  const files = new Map()
  for (const patch of patches) {
    const key = patch.path.replaceAll('\\', '/').toLowerCase()
    if (!files.has(key)) files.set(key, { path: patch.path, patches: [] })
    files.get(key).patches.push(patch)
  }
  return [...files.values()]
}
function changeCard(files, index) {
  const rows = files.map((file, j) => fileRow(file, index + ':' + j))
  const more =
    rows.length > 3
      ? '<details class="more-files"><summary>Ещё ' +
        (rows.length - 3) +
        I('down') +
        '</summary>' +
        rows.slice(3).join('') +
        '</details>'
      : ''
  return (
    '<section class="changes"><div class="change-summary">' +
    I('file') +
    '<div><strong>Изменено файлов · ' +
    files.length +
    '</strong><div>' +
    counts(files) +
    '</div></div>' +
    gap +
    btn('code:' + index, 'Просмотреть изменения', 'review-open') +
    '</div>' +
    rows.slice(0, 3).join('') +
    more +
    '</section>'
  )
}
function patchRows(patch) {
  let left = 1,
    right = 1,
    html = ''
  let removed = [],
    added = []
  function cell(num, value, kind = '') {
    if (value === undefined) return '<div class="blank"></div>'
    return '<div class="' + kind + '"><i>' + num + '</i>' + esc(value) + '</div>'
  }
  function flush() {
    for (let j = 0; j < Math.max(removed.length, added.length); j++) {
      html += cell(j < removed.length ? left++ : '', removed[j], 'removed')
      html += cell(j < added.length ? right++ : '', added[j], 'added')
    }
    removed = []
    added = []
  }
  const lines = (patch.diff || '').replace(/\r?\n$/, '').split(/\r?\n/)
  if (patch.kind?.type === 'add') added = lines
  else if (patch.kind?.type === 'delete') removed = lines
  else {
    let inHunk = false
    for (const line of lines) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(line)
      if (match) {
        flush()
        inHunk = true
        left = +match[1]
        right = +match[2]
        html += '<div class="hunk">' + esc(line) + '</div>'
      } else if (!inHunk && /^(--- |\+\+\+ |diff |index )/.test(line)) continue
      else if (line.startsWith('-')) removed.push(line.slice(1))
      else if (line.startsWith('+')) added.push(line.slice(1))
      else if (line.startsWith(' ')) {
        flush()
        html += cell(left++, line.slice(1)) + cell(right++, line.slice(1))
      }
    }
  }
  flush()
  return patch.diff && html ? html : '<div class="hunk">Нет текстовых изменений</div>'
}
function closeDrawer() {
  fileView.close()
  drawer.hidden = true
}
function review(index, target, all = false) {
  if (!changes.length) return
  fileView.close()
  const sorted = [...changes].sort((a, b) => a.order - b.order)
  const turn = changes[index] || sorted.at(-1)
  const files = all ? groupFiles(sorted.flatMap((t) => t.files.flatMap((f) => f.patches))) : turn.files
  drawer.hidden = false
  drawer.classList.add('review')
  drawer.innerHTML =
    '<div class="splitter"></div><header>Изменения' +
    gap +
    icon('close', 'close', 'Закрыть') +
    '</header><div class="review-bar"><select aria-label="Период изменений"><option>' +
    (turn === sorted.at(-1) ? 'Последний ход' : 'Выбранный ход') +
    '</option><option>Весь чат</option></select>' +
    counts(files) +
    '</div><div class="review-list">' +
    files
      .map(
        (file, j) =>
          '<details class="review-file"' +
          (target == null || j === target ? ' open' : '') +
          '><summary>' +
          I('chev') +
          '<span class="clip" title="' +
          esc(file.path) +
          '">' +
          esc(file.path.replaceAll('\\', '/').split('/').slice(-2).join('/')) +
          '</span>' +
          gap +
          counts([file]) +
          '</summary><div class="patch-grid">' +
          file.patches
            .map(
              (patch, n) =>
                (file.patches.length > 1 ? '<div class="hunk">Правка ' + (n + 1) + '</div>' : '') +
                patchRows(patch),
            )
            .join('') +
          '</div></details>',
      )
      .join('') +
    '</div>'
  const scope = drawer.querySelector('select')
  scope.selectedIndex = Number(all)
  scope.onchange = () => review(index, null, scope.selectedIndex === 1)
  wireSplitter()
  if (target != null) drawer.querySelectorAll('.review-file')[target]?.scrollIntoView({ block: 'start' })
}
function wireSplitter() {
  const grip = drawer.querySelector('.splitter')
  grip.onpointerdown = (e) => grip.setPointerCapture(e.pointerId)
  grip.onpointermove = (e) => {
    if (!grip.hasPointerCapture(e.pointerId)) return
    const box = $('#center').getBoundingClientRect()
    drawer.style.setProperty('--review-width', ((box.right - e.clientX) / box.width) * 100 + '%')
  }
}
function inspect() {
  fileView.close()
  drawer.classList.remove('review')
  drawer.hidden = false
  drawer.innerHTML = '<header>' + 'Сведения о чате' + gap + icon('close', 'close', 'Закрыть') + '</header>'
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
  if (changes.length) drawer.innerHTML += btn('diff', 'Просмотреть изменения')
}
const writer = $('#writer')
writer.onclose = () =>
  call('writerChoice', { token: writer.dataset.token, choice: writer.returnValue || 'cancel' })
let attaching = false
async function addFiles(list) {
  if (loading || inactive || attaching) return toast('Дождись завершения текущей операции')
  const target = files
  attaching = true
  sync()
  try {
    const errors = []
    if (!list) {
      target.push(...(await call('attach')))
    } else {
      for (const file of list) {
        try {
          target.push(await client.attachFile(file))
        } catch (e) {
          errors.push(file.name + ' · ' + e.message)
        }
      }
    }
    if (files === target) {
      fileList()
      text.focus()
    }
    if (errors.length) throw Error(errors.join('\n'))
  } finally {
    attaching = false
    sync()
  }
}
document.addEventListener('paste', (event) => {
  if (!$('#orbit').hidden) return
  if ($('main').hidden || document.querySelector('dialog[open]') || event.target.closest('input')) return
  const entries = [...event.clipboardData.files]
  if (!entries.length) return
  event.preventDefault()
  addFiles(entries).catch(error)
})
const chatArea = $('#chat')
document.addEventListener('dragover', (event) => {
  if (!event.dataTransfer.types.includes('Files')) return
  event.preventDefault()
  chatArea.classList.toggle('dropping', chatArea.contains(event.target) && !loading)
})
chatArea.addEventListener('dragleave', (event) => {
  if (!chatArea.contains(event.relatedTarget)) chatArea.classList.remove('dropping')
})
document.addEventListener('drop', (event) => {
  event.preventDefault()
  chatArea.classList.remove('dropping')
  if (!chatArea.contains(event.target) || document.querySelector('dialog[open]')) return
  const entries = [...event.dataTransfer.files]
  if (entries.length) addFiles(entries).catch(error)
})
function fileList() {
  updateSend()
  $('#attachments').innerHTML = files
    .map((f, i) => {
      const url = f.path ? encodeURI(f.path) : ''
      const type = fileView.describe(f.name)
      const open = f.src ? picture(f.src, f.name, 'draft-image', url) :
        '<button class="chat-link" data-url="' + esc(url) + '" title="' + esc(f.name) + '">' +
        type.tile + '<span class="file-description"><b class="clip">' + esc(f.name) +
        '</b><small>' + type.label + '</small></span></button>'
      return '<div class="draft-file">' + open + '<button data-action="remove:' + i +
        '" title="Убрать" aria-label="Убрать ' + esc(f.name) + '">' + I('x') + '</button></div>'
    })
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
        (w.minutes === 0 ? 'Обновляется' : w.exhausted ? 'Исчерпан' : 'Осталось ' + w.left + '%') +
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
        .filter((c) => (c.title + ' ' + chatFolders.name(chatFolders.key(c))).toLowerCase().includes(q.value.toLowerCase()))
        .map(rowChat)
        .join('') || '<button disabled>Нет совпадений</button>'
  }
  q.onkeydown = (e) => {
    if (e.key === 'Enter') $('#results button')?.click()
  }
  q.oninput()
  q.focus()
}
function showFolder(key) {
  if (simple) {
    simple = false
    pref('simple', false)
  }
  if (folded.delete(chatFolders.name(key))) pref('folded', [...folded])
  nav()
  header()
  $('nav [data-destination="' + CSS.escape(key) + '"] .folder-head')?.scrollIntoView({ block: 'nearest' })
}
function moveChat(chatId, key) {
  if (!chats.some(c => c.id === chatId) || (key && !chatFolders.name(key))) return
  chatFolders.assign(chatId, key)
  showFolder(key)
  $('nav [data-action="go:' + CSS.escape(chatId) + '"]')?.scrollIntoView({ block: 'nearest' })
  if (pinned.has(chatId)) toast(key ? 'В папке «' + chatFolders.name(key) + '» · Чат закреплён' : 'Чат остаётся закреплённым')
}
async function editFolder(key, chatId) {
  const name = await editChatTitle(chatFolders.name(key), true, value => {
    for (const [other, label] of chatFolders.list(chats)) {
      if (key !== other && label.toLowerCase() === value.toLowerCase()) return 'Папка с таким названием уже есть'
    }
    return ''
  })
  if (!name) return
  if (key && folded.delete(chatFolders.name(key))) pref('folded', [...folded])
  key ||= crypto.randomUUID()
  chatFolders.names[key] = name
  if (chatId) return moveChat(chatId, key)
  chatFolders.save()
  showFolder(key)
}
function folderMenu(key, anchor) {
  menu(anchor, '<div class="chat-actions">' +
    btn('newInFolder:' + key, I('new') + 'Новый чат в папке') +
    btn('renameFolder:' + key, I('folder') + 'Переименовать') +
    btn('deleteFolder:' + key, I('trash') + 'Удалить папку', 'delete-chat') + '</div>')
}
function moveMenu(chatId, anchor) {
  const selected = chatFolders.key(chats.find(c => c.id === chatId))
  let html = btn('createFolder:' + chatId, I('plus') + 'Новая папка…')
  if (chatFolders.name(selected)) html += btn('moveTo:' + chatId + ':', I('clock') + 'Убрать из папки')
  for (const [key, name] of chatFolders.list(chats)) {
    html += btn('moveTo:' + chatId + ':' + key, I('folder') + '<span class="clip">' + esc(name) +
      '</span>' + gap + (key === selected ? I('check') : ''))
  }
  menu(anchor, '<div class="chat-actions move-menu">' + html + '</div>')
}
const chatNav = $('nav')
let draggedChat = ''
function endChatDrag() {
  draggedChat = ''
  chatNav.querySelector('.drop-target')?.classList.remove('drop-target')
}
chatNav.addEventListener('dragstart', e => {
  const row = e.target.closest('[data-action^="go:"]')
  if (!row || simple) return e.preventDefault()
  draggedChat = row.dataset.action.slice(3)
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('application/x-vesta-chat', draggedChat)
})
chatNav.addEventListener('dragover', e => {
  if (!draggedChat) return
  const dest = e.target.closest('[data-destination]')
  const prev = chatNav.querySelector('.drop-target')
  if (prev !== dest) prev?.classList.remove('drop-target')
  if (!dest) return
  e.preventDefault()
  e.dataTransfer.dropEffect = 'move'
  dest.classList.add('drop-target')
})
chatNav.addEventListener('dragleave', e => {
  if (!chatNav.contains(e.relatedTarget)) chatNav.querySelector('.drop-target')?.classList.remove('drop-target')
})
chatNav.addEventListener('dragend', endChatDrag)
chatNav.addEventListener('drop', e => {
  const dest = e.target.closest('[data-destination]')
  if (dest && draggedChat && e.dataTransfer.getData('application/x-vesta-chat') === draggedChat) {
    e.preventDefault()
    moveChat(draggedChat, dest.dataset.destination)
  }
  endChatDrag()
})
function chatActions(key) {
  const action = (name, glyph, label) =>
    btn(name + ':' + key, I(glyph) + label, name === 'deleteChat' ? 'delete-chat' : '')
  return (
    '<div class="chat-actions">' +
    action('renameChat', 'new', 'Переименовать') +
    action('moveChat', 'folder', 'Переместить в папку…') +
    action('fork', 'branch', 'Создать ветку') +
    action('pin', 'pin', pinned.has(key) ? 'Открепить чат' : 'Закрепить чат') +
    action('exportSession', 'export', 'Экспортировать сессию…') +
    action('deleteChat', 'trash', 'Удалить чат') +
    '</div>'
  )
}
function chatMenu(key, anchor, extra = '') {
  menu(anchor, chatActions(key) + extra)
  if (jobs.has(key) || (running && id === key)) {
    for (const button of pop.querySelectorAll('[data-action^="fork:"], [data-action^="exportSession:"], .delete-chat')) {
      button.disabled = true
      button.title = 'Дождись завершения задачи в этом чате'
    }
  }
}
document.addEventListener('contextmenu', (event) => {
  const row = event.target.closest('nav .folder, nav [data-action^="go:"], #results [data-action^="go:"]')
  if (!row) {
    if (pop.querySelector('.chat-actions')) hide()
    return
  }
  event.preventDefault()
  if (loading || inactive) return
  const action = row.dataset.action
  const { clientX: left, clientY: top } = event
  hide()
  row.classList.add('context-target')
  const anchor = { getBoundingClientRect: () => ({ left, top, bottom: top }) }
  if (action.startsWith('fold:')) folderMenu(action.slice(5), anchor)
  else chatMenu(action.slice(3), anchor)
  pop.querySelector('button:enabled')?.focus({ preventScroll: true })
})
pop.addEventListener('keydown', (event) => {
  if (!pop.querySelector('.chat-actions') || !['ArrowUp', 'ArrowDown'].includes(event.key)) return
  event.preventDefault()
  const options = [...pop.querySelectorAll('button:enabled')]
  const next = options.indexOf(document.activeElement) + (event.key === 'ArrowUp' ? -1 : 1)
  options.at(next % options.length)?.focus()
})
async function deleteChat(key) {
  const chat = chats.find((c) => c.id === key)
  if (!chat) return
  const title = chat.title.length > 100 ? chat.title.slice(0, 100) + '…' : chat.title
  if (
    !(await ask(
      'Удалить чат?',
      '«' + title + '» исчезнет из общей истории всех аккаунтов на этом компьютере. Восстановить чат нельзя.',
      'Удалить',
      true,
    ))
  )
    return
  if (loading || jobs.has(key) || running?.starting || running?.steering)
    return toast('Дождись завершения текущей операции')
  loading = true
  tools()
  try {
    await call('deleteChat', key)
  } finally {
    loading = false
    tools()
  }
  chats = chats.filter((c) => c.id !== key)
  finished.delete(key)
  if (pinned.delete(key)) pref('pins', [...pinned])
  localStorage.removeItem('vesta.selection.' + key)
  if (Object.hasOwn(chatFolders.assignments, key)) {
    delete chatFolders.assignments[key]
    chatFolders.save()
  }
  const removed = key === id ? files : drafts.get(key)?.files
  drafts.delete(key)
  if (id === key) {
    text.value = ''
    files = []
    closeDrawer()
    if (at && trail[at - 1] === null) {
      trail.splice(at, 1)
      at--
    } else trail[at] = null
    await openChat(null, false)
  }
  at -= trail.slice(0, at).filter((x) => x === key).length
  trail = trail.filter((x) => x !== key)
  nav()
  toast('Чат удалён')
  await Promise.all((removed || []).map((file) => call('discardAttachment', file.id)))
}
async function transferSession(action, options) {
  const progress = $('#session-progress')
  if (progress.open || notice.open) return
  const wait = async (label, op, args) => {
    progress.querySelector('strong').textContent = label
    progress.showModal()
    try { return await call(op, args) }
    finally { progress.close() }
  }
  if (action === 'exportSession') {
    if (!options.id) throw Error('Сначала открой чат')
    if (!await ask('Экспортировать сессию?', 'В JSON войдут сообщения, встроенные изображения, журнал действий и изменения кода. Локальные файлы останутся ссылками. В переписке и выводе команд могут быть личные данные. Файл не зашифрован.', 'Выбрать папку')) return
    return wait('Сохраняю сессию…', action, options)
  }
  const preview = await wait('Читаю сессию…', 'previewImport')
  if (!preview) return
  const destination = options.agent ? 'у агента «' + options.name + '»' : 'в рабочей папке Vesta'
  const description = '«' + preview.title.slice(0, 100) + '» · ' + (preview.source === 'orbit' ? 'Orbit' : 'Vesta') +
    '\nЗапросов — ' + preview.count + ', изображений — ' + preview.images +
    '\n\nСоздам отдельный чат ' + destination + '. При продолжении история станет доступна модели. Импортируй только доверенные файлы.'
  if (!await ask('Импортировать сессию?', description, 'Импортировать')) {
    await call('cancelImport')
    return
  }
  return wait('Восстанавливаю историю…', action, { token: preview.token, agent: options.agent })
}
async function act(k, b) {
  const pos = k.indexOf(':'),
    a = pos < 0 ? k : k.slice(0, pos),
    v = pos < 0 ? '' : k.slice(pos + 1)
  if (jobs.size && ['profile', 'switch', 'logout', 'add'].includes(a))
    return toast('Сначала дождись завершения задач во всех чатах')
  if (
    ['folder', 'profile', 'switch', 'logout', 'add', 'mode', 'model', 'extended'].includes(a) &&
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
        if (await openChat(trail[next], false)) at = next
        sync()
      }
      break
    }
    case 'new':
    case 'newInFolder':
      if (await openChat(null)) {
        chatFolders.draft = v
        header()
      }
      return
    case 'panel':
      return panel($('aside').hidden)
    case 'folderMenu':
      return folderMenu(v, b)
    case 'createFolder':
      return editFolder('', v)
    case 'renameFolder':
      return editFolder(v)
    case 'deleteFolder': {
      const name = chatFolders.name(v)
      if (!await ask('Удалить папку «' + name + '»?', 'Чаты останутся в истории. Папки и файлы на диске сохранятся.', 'Удалить папку', true)) return
      chatFolders.remove(v)
      if (folded.delete(name)) pref('folded', [...folded])
      nav()
      header()
      return
    }
    case 'moveChat':
      return moveMenu(v, b)
    case 'moveTo': {
      const split = v.indexOf(':')
      return moveChat(v.slice(0, split), v.slice(split + 1))
    }
    case 'fold': {
      const name = chatFolders.name(v)
      folded.has(name) ? folded.delete(name) : folded.add(name)
      pref('folded', [...folded])
      nav()
      break
    }
    case 'pin': {
      const key = v || id
      if (chats.some((c) => c.id === key)) {
        pinned.has(key) ? pinned.delete(key) : pinned.add(key)
        pref('pins', [...pinned])
        nav()
        header()
      }
      break
    }
    case 'search':
      return search()
    case 'sort':
      return opts(b, [
        ['group', simple ? 'По папкам' : 'Единый список'],
        ['order:newest', 'Сначала новые' + gap + (oldestFirst ? '' : I('check'))],
        ['order:oldest', 'Сначала старые' + gap + (oldestFirst ? I('check') : '')],
      ])
    case 'settings':
      return opts(b, [
        ['width', wide ? 'Обычная ширина' : 'Широкий чат'],
        ['refresh', 'Обновить историю'],
      ])
    case 'refresh':
      if (!running && !loading) {
        await refresh()
        if (!running && !loading) {
          restoreSelection()
          tools()
        }
        toast('История обновлена')
      }
      break
    case 'group':
      simple = !simple
      pref('simple', simple)
      nav()
      break
    case 'order':
      oldestFirst = v === 'oldest'
      pref('chatOrder', v)
      nav()
      break
    case 'width':
      wide = !wide
      pref('wide', wide)
      sync()
      break
    case 'importSession':
    case 'exportSession': {
      if (loading || inactive || attaching || running?.starting || running?.steering)
        return toast('Дождись завершения текущей операции')
      const key = v || id
      if (a === 'exportSession') {
        const chat = chats.find(c => c.id === key)
        if (!chat) return toast('Сначала открой чат')
        if (jobs.has(key)) return toast('Дождись завершения ответа')
        const selection = key === id ? { model, effort } : chatSelection(chat)
        return transferSession(a, { id: key, selection })
      }
      const imported = await transferSession(a, {})
      if (!imported) return
      if (imported.selection.model) pref('selection.' + imported.id, { ...imported.selection, pending: true })
      await refresh()
      if (await openChat(imported.id)) toast('Сессия импортирована')
      break
    }
    case 'renameChat': {
      const chat = chats.find(c => c.id === v)
      if (!chat) return
      const title = await editChatTitle(chat.title)
      if (title) await call('renameChat', { id: v, title })
      return
    }
    case 'deleteChat':
    case 'fork': {
      const key = v || id
      const chat = chats.find((c) => c.id === key)
      if (!chat) return toast('Сначала открой чат')
      if (loading || inactive || attaching || jobs.has(key) || running?.starting || running?.steering)
        return toast('Дождись завершения текущей операции')
      if (a === 'deleteChat') return deleteChat(key)
      const selection = key === id ? { model, effort } : chatSelection(chat)
      loading = true
      tools()
      let next
      try {
        next = await call('fork', { id: key, model: selection.model, effort: selection.effort })
        if (chatFolders.key(chat) || Object.hasOwn(chatFolders.assignments, key))
          chatFolders.assign(next, chatFolders.key(chat))
        if (selection.model) pref('selection.' + next, { ...selection, pending: true })
        await refresh()
      } finally {
        loading = false
        tools()
      }
      if (await openChat(next)) toast('Создана новая ветка')
      return
    }
    case 'options':
      if (id)
        return chatMenu(
          id,
          b,
          btn('drawer', I('file') + 'Сведения о чате') + btn('width', I('panel') + 'Изменить ширину чата'),
        )
      return opts(b, [
        ['importSession', 'Импортировать сессию…'],
        ['folder', 'Выбрать папку'],
        ['resetFolder', 'Папка Vesta'],
        ['drawer', 'Сведения о чате'],
        ['width', 'Изменить ширину чата'],
      ])
    case 'folder':
      folder = (await call('folder')) ?? folder
      header()
      break
    case 'resetFolder':
      folder = null
      header()
      break
    case 'copy':
      await navigator.clipboard.writeText(items.at(+v).text)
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
        items
          .at(+v)
          .text.split('\n')
          .map((l) => '> ' + l)
          .join('\n') + '\n'
      text.oninput()
      text.focus()
      break
    case 'drawer':
      drawer.hidden ? inspect() : closeDrawer()
      break
    case 'close':
      closeDrawer()
      break
    case 'code':
      review(...v.split(':').map(Number))
      break
    case 'diff':
      review(undefined, null, true)
      break
    case 'profile':
      return accounts(b)
    case 'manageUsage':
      return call('manageUsage')
    case 'limits':
      return showLimits(b)
    case 'auto':
      autoCompact = Number(v)
      pref('autoCompact', autoCompact)
      usage()
      return toast(
        autoCompact ? 'Автосжатие при ' + v + '% со следующего запроса' : 'Автосжатие по настройкам Codex',
      )
    case 'compact':
      return compactNow()
    case 'compression':
      return compressionMenu()
    case 'context':
      fullContext = !fullContext
      pref('fullContext', fullContext)
      usage()
      break
    case 'computer': {
      const task = desktopTask()
      if (task) return stopTask(task)
      if (running || loading || inactive) return
      if (mode !== 'full') return toast('Для управления компьютером выбери «Полный доступ»')
      computer = !computer
      pref('computerUse', computer)
      updateComputer()
      return toast(
        computer
          ? 'Агент может управлять компьютером при полном доступе'
          : 'Автоматическое управление компьютером отключено',
      )
    }
    case 'mode':
      if (!Object.hasOwn(access, v)) return
      mode = v
      pref('accessMode', mode)
      tools()
      $('#mode').focus({ preventScroll: true })
      break
    case 'extended':
      return toggleWindow()
    case 'model':
      if (!models.length) return toast('Codex не вернул список моделей')
      if (!v) return modelMenu($('#model') || b)
      if (v !== model) {
        chooseModel(v)
        saveSelection()
      }
      tools()
      break
    case 'suggest':
      text.value = +v ? 'Составь план работы над ' : 'Разбери этот код и объясни '
      text.oninput()
      text.focus()
      break
    case 'attach':
      return addFiles()
    case 'remove':
      const [removed] = files.splice(+v, 1)
      if (removed) await call('discardAttachment', removed.id)
      fileList()
      break
    case 'stop':
      return stopTask(running)
    case 'send':
      return send()
  }
}
let orbitCommand
function command(key) {
  if (!$('#orbit').hidden) return orbitCommand(key)
  if (!$('#tools').hidden && !document.querySelector('dialog[open]')) {
    hide()
    return act(key, $('#panel'))
  }
}
document.addEventListener('click', (e) => {
  if (commands.contains(e.target) || ratingDetails.contains(e.target)) return
  if (e.target.closest('#reasoning') && !e.target.closest('#pick-model')) return
  if (e.target.closest('#mode,#model[popovertarget]')) {
    $('nav .context-target')?.classList.remove('context-target')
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
  if (!$('#orbit').hidden) return
  if (
    notice.open || $('#rename-chat').open ||
    writer.open ||
    viewer.open ||
    switchView.open ||
    pop.querySelector(':popover-open') ||
    ratingDetails.matches(':popover-open') ||
    accessMenu.matches(':popover-open') ||
    reasoning.matches(':popover-open')
  )
    return
  if (e.key === 'Escape' && !manager.open) {
    hide()
    closeDrawer()
  }
})
let autoCompact = getPref('autoCompact', 0)
const commands = $('#commands')
const shortcuts = [
  ['compact', 'Сжать контекст сейчас'],
  ['auto', 'Настроить автосжатие'],
  ['model', 'Выбрать модель'],
  ['limits', 'Показать лимиты'],
  ['new', 'Новый чат'],
  ['fork', 'Создать ветку'],
  ['search', 'Найти чат'],
  ['attach', 'Прикрепить файл'],
]
let commandIndex = 0
function commandList() {
  const match = /^\/([a-z]*)$/i.exec(text.value)
  const list =
    match && !running && !loading ? shortcuts.filter(([key]) => key.startsWith(match[1].toLowerCase())) : []
  commands.hidden = !list.length
  commandIndex = 0
  commands.innerHTML = list
    .map(
      ([key, label], i) =>
        '<button role="option" aria-selected="' +
        (i === 0) +
        '" data-shortcut="' +
        key +
        '"><b>/' +
        key +
        '</b><span>' +
        label +
        '</span></button>',
    )
    .join('')
}
commands.onmousedown = (e) => e.preventDefault()
commands.onclick = (e) => {
  e.stopPropagation()
  const key = e.target.closest('button')?.dataset.shortcut
  if (key) runShortcut(key)
}
document.addEventListener('pointerdown', (e) => {
  if (!commands.contains(e.target) && e.target !== text) commands.hidden = true
})
text.onfocus = commandList
function compressionMenu() {
  const trigger = $('.ctx')
  menu(
    trigger,
    '<div class="compression">' +
      btn('compact', 'Сжать контекст сейчас') +
      '<small>Автосжатие со следующего запроса</small>' +
      [0, 80, 90]
        .map((n) =>
          btn(
            'auto:' + n,
            (n ? 'При заполнении на ' + n + '%' : 'По настройкам Codex') +
              gap +
              (autoCompact === n ? I('check') : ''),
          ),
        )
        .join('') +
      '</div>',
  )
  pop.querySelector('[data-action="compact"]').disabled = !id || running || loading
  const m = models.find((x) => x.model === model)
  const windowSize = choice(m).enabled ? m?.extended : m?.window
  if (!windowSize)
    for (const button of pop.querySelectorAll('[data-action^="auto:"]:not([data-action="auto:0"])')) {
      button.disabled = true
      button.title = 'Codex не сообщил размер контекста'
    }
}
async function runShortcut(key) {
  if (loading || running || inactive) return
  if (text.value.trim().startsWith('/')) {
    text.value = ''
    text.oninput()
  }
  commands.hidden = true
  hide()
  if (key === 'compact') return compactNow()
  if (key === 'auto') return compressionMenu()
  if (key === 'model') return modelMenu($('#model'))
  if (key === 'limits') return showLimits($('button.quota'))
  return act(key)
}
async function compactNow() {
  if (!id || !items.length) return toast('Для сжатия нужен чат с сообщениями')
  if (usageInfo) usageInfo.live = false
  if (running || loading || inactive) return
  const job = startTimeline(null, true)
  tools()
  $('#content').append(job.live)
  bottom()
  try {
    const ok = await call('compact', {
      runId: job.runId,
      id,
      model,
      extended: choice(models.find((m) => m.model === model)).enabled,
      autoCompact,
    })
    if (ok) return taskStarted(job, id)
  } catch (e) {
    error(e)
  }
  job.live.remove()
  running = null
  tools()
}
const highlight = $('#draft-highlight')
let previewEnabled = getPref('markdownPreview', false)

// Keep every source character in the mirror. Editing, selection and undo stay native.
function highlightDraft(source) {
  const marker = (value) => '<span class="md-marker">' + esc(value) + '</span>'
  const tags = { '**': 'b', '*': 'em', '~~': 's' }
  const tokens = /\\[\\*~\x60[\]]|\x60([^\x60]+)\x60|(!?\[)([^\]]+)\]\(((?:[^()]|\([^()]*\))+)\)|https?:\/\/[^\s<>"\x60*]+|\*\*|~~|\*/gi
  let fenced = false
  return source.split('\n').map((line) => {
    if (/^\s*\x60{3}/.test(line)) {
      fenced = !fenced
      return marker(line)
    }
    if (fenced) return '<span class="md-code">' + esc(line) + '</span>'
    const prefix = line.match(/^(?:#{1,6} |>\s?|[-*] |\d+\. )/)?.[0] || ''
    const parts = []
    const open = []
    let pos = prefix.length
    tokens.lastIndex = pos
    for (const match of line.matchAll(tokens)) {
      const [raw, code, bracket, label, url] = match
      parts.push(esc(line.slice(pos, match.index)))
      pos = match.index + raw.length
      if (code) {
        parts.push(marker('\x60'), '<span class="md-code">', esc(code), '</span>', marker('\x60'))
      } else if (bracket) {
        parts.push(marker(bracket), '<span class="md-link">', esc(label), '</span>', marker('](' + url + ')'))
      } else if (tags[raw]) {
        const tag = tags[raw]
        if (open.at(-1)?.raw === raw && !/\s/.test(line[match.index - 1])) {
          parts[open.pop().index] = marker(raw) + '<' + tag + '>'
          parts.push('</' + tag + '>', marker(raw))
        } else {
          if (line[pos] && !/\s/.test(line[pos]) && !open.some(t => t.raw === raw))
            open.push({ raw, index: parts.length })
          parts.push(raw)
        }
      } else if (raw.startsWith('\\')) parts.push(esc(raw))
      else parts.push('<span class="md-link">', esc(raw), '</span>')
    }
    const body = parts.join('') + esc(line.slice(pos))
    if (prefix.startsWith('#')) return marker(prefix) + '<b>' + body + '</b>'
    if (prefix.startsWith('>')) return marker(prefix) + '<span class="md-quote">' + body + '</span>'
    return (prefix ? marker(prefix) : '') + body
  }).join('\n')
}
function bindMarkdown(input, mirror, enabled) {
  function syncScroll() {
    if (mirror.hidden) return
    mirror.scrollTop = input.scrollTop
    mirror.scrollLeft = input.scrollLeft
  }
  input.addEventListener('scroll', syncScroll)
  new ResizeObserver(syncScroll).observe(input)
  return () => {
    const source = input.value
    const html = enabled() && /[*~\x60>#]|\]\(|https?:\/\/|^(?:-|\d+\.) /im.test(source)
      ? highlightDraft(source) : ''
    mirror.hidden = !html.includes('<')
    if (mirror.hidden) mirror.replaceChildren()
    else {
      mirror.innerHTML = html
      syncScroll()
    }
  }
}
const refreshPreview = bindMarkdown(text, highlight, () => previewEnabled && commands.hidden)
function togglePreview() {
  previewEnabled = !previewEnabled
  pref('markdownPreview', previewEnabled)
  $('#preview-toggle')?.setAttribute('aria-pressed', String(previewEnabled))
  refreshPreview()
  if ($('#orbit').hidden) text.focus({ preventScroll: true })
}
text.oninput = (event) => {
  if (!event) updateSend()
  else if (running) {
    const sendButton = $('#send')
    const hidden = !files.length && !/\S/.test(text.value)
    if (sendButton && sendButton.hidden !== hidden) sendButton.hidden = hidden
  }
  if (!commands.hidden || text.value.startsWith('/')) commandList()
  if (previewEnabled) refreshPreview()
}
text.onkeydown = (e) => {
  if (e.isComposing) return
  if ((e.ctrlKey && e.shiftKey && e.code === 'KeyM') || (e.key === 'Escape' && !highlight.hidden)) {
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) togglePreview()
    return
  }
  if (!commands.hidden) {
    const rows = commands.children
    if (e.key === 'Escape') {
      commands.hidden = true
      e.preventDefault()
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      rows[commandIndex].setAttribute('aria-selected', 'false')
      commandIndex = (commandIndex + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length
      rows[commandIndex].setAttribute('aria-selected', 'true')
      rows[commandIndex].scrollIntoView({ block: 'nearest' })
      return
    }
    if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault()
      if (e.key === 'Tab') {
        text.value = '/' + rows[commandIndex].dataset.shortcut
        text.oninput()
        return
      }
      if (text.value === '/' && commandIndex === 0) return
      return runShortcut(rows[commandIndex].dataset.shortcut)
    }
  }
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault()
    send().catch(error)
  }
}
function describeStep(data, failed) {
  const paths = data.changes?.map((change) => short(change.path)).join(', ')
  let [glyph, label] = {
    mcpToolCall: [data.desktop ? 'monitor' : 'code', data.label],
    commandExecution: ['terminal', data.done ? 'Команда выполнена' : 'Выполняю команду'],
    fileChange: ['new', (data.done ? 'Изменены файлы' : 'Изменяю файлы') + (paths ? ' · ' + paths : '')],
    webSearch: ['search', data.label],
    imageView: ['photo', data.done ? 'Просмотрено изображение' : 'Просматриваю изображение'],
    plan: ['file', 'План работы'],
    contextCompaction: ['layers', data.done ? 'Контекст сжат' : 'Сжимаю контекст'],
  }[data.kind] || ['code', data.label]
  const action = data.action
  if (action?.type === 'read') {
    glyph = 'file'
    label = (data.done ? 'Прочитан файл · ' : 'Читаю файл · ') + action.name
  } else if (action?.type === 'search') {
    glyph = 'search'
    label = 'Поиск в файлах' + (action.query ? ' · ' + action.query : '')
  } else if (action?.type === 'listFiles') {
    glyph = 'folder'
    label = 'Просмотр папки' + (action.path ? ' · ' + short(action.path) : '')
  }
  const pics = data.pictures || []
  if (pics.length) {
    glyph = 'photo'
    const forms = { one: 'изображение', few: 'изображения', many: 'изображений' }
    label = 'Просмотрено ' + pics.length + ' ' + forms[new Intl.PluralRules('ru').select(pics.length)]
  }
  if (failed) label = 'Ошибка · ' + (data.kind === 'commandExecution' ? 'Команда не выполнена' : data.label)
  return { glyph, label, pics }
}
function startTimeline(mine = null, compacting = false) {
  const live = document.createElement('div')
  live.className = 'timeline'
  live.innerHTML = '<div class="liveTrace" role="status"></div>'
  const steps = new Map()
  const messageBodies = new Map()
  let streamBody = null
  const job = {
    key: id,
    runId: crypto.randomUUID(),
    starting: true,
    turn: null,
    compacting,
    live,
    mine,
    model,
    effort,
    fast,
    mode,
    usage: usageInfo,
    items,
    tokens,
    receive,
    addLive,
    flushText,
  }
  let deltaBuffer = '',
    deltaFrame = 0
  function flushText() {
    cancelAnimationFrame(deltaFrame)
    deltaFrame = 0
    if (!deltaBuffer) return
    const visible = running === job && live.isConnected
    const pin = visible && chatFeed.scrollHeight - chatFeed.scrollTop - chatFeed.clientHeight < 80
    const body = streamBody
    if (!body) return
    body.stream.append(deltaBuffer, visible && !reduceMotion.matches)
    deltaBuffer = ''
    if (pin) bottom()
  }

  running = job
  updateProgress()
  return job

  function updateProgress() {
    const busyTool = [...steps.values()].some((step) => !step.done)
    const status = live.querySelector('.liveTrace')
    status.textContent = job.desktopSlow
      ? 'Долго нет ответа. Нажми красный монитор, чтобы остановить задачу.'
      : job.compacting ? 'Сжимаем контекст…' : busyTool || streamBody ? '' : 'Думаю…'
  }
  function endDesktop() {
    clearTimeout(job.desktopTimer)
    job.desktopSlow = false
    job.usingDesktop = false
    updateComputer()
    updateProgress()
  }
  function addLive(node) {
    const visible = running === job && live.isConnected
    const pin = visible && followBottom
    live.lastElementChild.before(node)
    if (visible && !reduceMotion.matches && node.matches('details')) reveal(node, 0, 'translateY(3px)')
    if (pin) bottom()
  }
  function messageBody(key) {
    if (!messageBodies.has(key)) {
      const body = document.createElement('div')
      body.className = 'reply incoming'
      body.stream = markdownStream(body)
      messageBodies.set(key, body)
      addLive(body)
    }
    return messageBodies.get(key)
  }
  function receive(type, data) {
    const visible = running === job
    if (type === 'turnReady') {
      job.turn = data
      if (visible) updateSend()
    } else if (type === 'usage') {
      job.usage = { ...data, model: job.model, live: true }
      if (visible && !job.starting) showUsage(job.usage)
    } else if (type === 'desktopEnd') endDesktop()
    else if (type === 'step') renderStep(data)
    else if (type === 'commandOutput') {
      const step = steps.get(data.id)
      if (step && !step.done && step.output.length < 20000) {
        step.output += data.text.slice(0, 20000 - step.output.length)
        const pre = step.row.querySelector('pre')
        if (pre) pre.textContent = step.label + '\n\n' + step.output
      }
    } else if (type === 'compaction') {
      job.compacting = data
      updateProgress()
      if (visible) {
        updateSend()
        usage()
        if (!data) toast('Контекст сжат')
      }
    } else if (type === 'delta') {
      const body = messageBody(data.id)
      if (data.pictures) Object.assign(body.stream.pictures, data.pictures)
      if (streamBody !== body) {
        flushText()
        streamBody = body
        updateProgress()
      }
      deltaBuffer += data.text
      if (!deltaFrame) deltaFrame = requestAnimationFrame(flushText)
    } else if (type === 'messageEnd') {
      flushText()
      const completed = /^::browser-complete\{.*\}$/.test(data.text?.trim())
      if (job.usingDesktop && (data.phase === 'final_answer' || completed)) endDesktop()
      if (completed) {
        messageBodies.get(data.id)?.remove()
        streamBody = null
        return updateProgress()
      }
      if (data.text) {
        const body = messageBody(data.id)
        body.stream.finish(data.text, data.pictures)
      }
      streamBody = null
      updateProgress()
    } else if (type === 'done') {
      flushText()
      if (job.usingDesktop) endDesktop()
      job.turn = null
      job.done = true
      job.interrupted = data.interrupted
      job.error = data.error
      if (!job.starting) return finishTask(job)
    }
  }
  function renderStep(data) {
    flushText()
    const prior = steps.get(data.id)
    const row = prior?.row || document.createElement('details')
    row.className = 'liveStep'
    row.classList.toggle('pending', !data.done)
    const failed = ['failed', 'declined'].includes(data.status)
    row.classList.toggle('failed', failed)
    const { glyph, label, pics } = describeStep(data, failed)
    const output = data.output || prior?.output || ''
    const command = data.kind === 'commandExecution' ? data.label : ''
    const detail = [command, output].filter(Boolean).join('\n\n')
    const expandable = detail || pics.length
    row.innerHTML =
      '<summary>' +
      I(glyph) +
      '<span class="clip">' +
      esc(label) +
      '</span>' +
      (expandable ? I('chev') : '') +
      '</summary>' +
      (detail ? '<pre>' + esc(detail) + '</pre>' : '') +
      (pics.length
        ? '<div class="stepPictures">' +
          pics.map((src) => picture(src, 'Изображение', 'thumbnail')).join('') +
          '</div>'
        : '')
    if (pics.length && !prior?.pictures?.length) row.open = true
    steps.set(data.id, { ...data, row, output })
    if (data.desktop) {
      job.usingDesktop = true
      if (data.done && data.needsInput && !prior?.done)
        toast('Управление прервалось. Проверь последнее действие на экране.')
      if (![...steps.values()].some((step) => step.desktop && !step.done)) {
        clearTimeout(job.desktopTimer)
        job.desktopTimer = null
        job.desktopSlow = false
      } else if (!job.desktopTimer) {
        job.desktopTimer = setTimeout(() => {
          if (job.done || job.stopping || !job.usingDesktop) return
          job.desktopSlow = true
          updateProgress()
          toast('Управление компьютером затянулось. Красный монитор остановит задачу.')
        }, 30000)
      }
      updateComputer()
    }
    if (!prior) addLive(row)
    updateProgress()
  }
}
async function stopTask(task) {
  if (!task?.turn || task.stopping || task.starting || task.done) return
  task.stopping = true
  updateSend()
  try {
    await call('stop', { threadId: task.key, expectedTurnId: task.turn })
  } catch (e) {
    task.stopping = false
    updateSend()
    if (!task.done) throw e
  }
}
function updateSend() {
  updateComputer()
  const sendButton = $('#send')
  if (!sendButton) return
  const hasDraft = !!text.value.trim() || files.length > 0
  sendButton.hidden = running && !hasDraft
  sendButton.disabled =
    loading ||
    inactive ||
    attaching ||
    !!running?.steering ||
    (running && (!running.turn || running.compacting || running.starting || running.stopping))
  const stop = $('#stop')
  if (stop) stop.disabled = !running?.turn || running.starting || running.stopping
  text.placeholder = running && !running.compacting ? 'Уточни задачу…' : 'Напиши сообщение…'
}
async function steer() {
  const value = text.value.trim()
  const job = running
  if (
    !job?.turn ||
    job.compacting ||
    job.starting ||
    job.steering ||
    job.stopping ||
    (!value && !files.length)
  )
    return
  const selected = files
  files = []
  text.value = ''
  text.oninput()
  fileList()
  job.steering = call('steer', {
    threadId: id,
    expectedTurnId: job.turn,
    text: value,
    files: selected.map((f) => f.id),
  })
  sync()
  try {
    await job.steering
    job.flushText()
    const bubble = document.createElement('div')
    bubble.className = 'outgoing'
    bubble.innerHTML = userMessageHTML(value, selected)
    job.addLive(bubble)
    bottom()
  } catch (e) {
    text.value = [value, text.value].filter(Boolean).join('\n')
    files = [...selected, ...files]
    text.oninput()
    fileList()
    error(e)
  } finally {
    job.steering = null
    sync()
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
  const badge = button.querySelector('.quota')
  const list = windows(Date.now(), quota.get(x.id) ?? null)
  paintRing(badge, list)
  if (!list.length) {
    badge.querySelector('span').textContent = status === 'login' ? '!' : status ? '—' : '…'
    badge.title = status === 'login' ? 'Нужен вход' : status ? 'Нет данных' : 'Проверяю…'
    badge.setAttribute('aria-label', badge.title)
  }
  button.title = [x.email, x.plan, badge.title].filter(Boolean).join('\n')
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
      '<span class="avatar"></span><span class="account-name"><b class="clip"></b><span class="quota-status"></span></span><span class="quota">' +
      ringFace +
      '</span>' +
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
const switchView = $('#account-switch')
const switchStatus = $('#switch-status')
switchView.oncancel = (event) => event.preventDefault()
switchView.querySelector('.switch-done').innerHTML = I('check')
function showSwitchTarget(x) {
  const name = x.name || x.email?.split('@')[0] || 'Codex CLI'
  $('#switch-name').textContent = name
  const avatar = switchView.querySelector('.avatar')
  avatar.dataset.initials = initialsFor(name)
  renderAvatar(x, avatar)
}
async function selectAccount(x) {
  if (switchView.open || (x.id === active && !inactive)) return
  if (jobs.size || running || loading) throw Error('Сначала дождись завершения задач во всех чатах')
  showSwitchTarget(x)
  switchStatus.textContent = 'Переключаем аккаунт…'
  switchView.className = ''
  switchView.showModal()
  let reconnect = false
  let switched = false
  try {
    const data = await call('switch', x.id)
    switched = true
    const next = data.profiles.find((p) => p.id === data.active)
    if (next && (next.name !== x.name || next.avatar !== x.avatar || next.email !== x.email))
      showSwitchTarget(next)
    switchStatus.textContent = 'Загружаем чаты…'
    await enter(data)
    if (inactive) return
    if (!reduceMotion.matches) {
      switchStatus.textContent = 'Аккаунт выбран'
      switchView.classList.add('complete')
      await waitForMotion(switchView.querySelector('.switch-done').getAnimations(), 260)
    }
  } catch (e) {
    if (!switched && x.id !== 'system' && e.message.includes('повторный')) reconnect = true
    else throw e
  } finally {
    if (!reduceMotion.matches) {
      switchView.classList.add('leaving')
      await waitForMotion(switchView.getAnimations(), 220)
    }
    switchView.close()
    if (switched && !inactive) text.focus()
  }
  if (reconnect) return login(x.id)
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
    if (x.needsProtection) {
      const protect = managerAction(head.querySelector('.who'), 'Защитить вход', () => login(x.id), 'protect-login')
      protect.title = 'Войди повторно, чтобы перенести авторизацию в защищённое хранилище Windows'
    }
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
          !(await ask(
            selected ? 'Выйти из аккаунта?' : 'Удалить аккаунт из Vesta?',
            x.email +
              (x.id === 'system'
                ? ' · Вход в системный Codex CLI сохранится.'
                : ' · Сеанс этого профиля завершится.') +
              ' История чатов сохранится.' +
              (unsaved ? ' Черновики будут потеряны.' : ''),
            selected ? 'Выйти' : 'Удалить',
            true,
          ))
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
  if (systemAvailable) managerAction(actions, 'Аккаунт Codex CLI', () => selectAccount({ id: 'system' }))
  if (!manager.open) manager.showModal()
  checkAccounts(cards, checks)
}

let systemAvailable = false
async function enter(data) {
  const switching = switchView.open && !inactive
  closeManager()
  $('#auth').close()
  profiles = data.profiles
  if (active !== data.active) closeDrawer()
  if (active !== data.active) finished.clear()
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
  if (!switching) {
    tools()
    nav()
    header()
  }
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
      if (!running) restoreSelection()
      tools()
    })
    .catch(() => {})
  try {
    await refresh(false)
  } finally {
    loading = false
    tools()
  }
  const next = currentChat()
  if (switching && !id) {
    restoreSelection()
    nav()
    header()
    tools()
    return
  }
  await openChat(next ? id : null, true, true)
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
      sidebar: $('#orbit').hidden ? !$('aside').hidden : !$('#orbit').classList.contains('o-folded'),
      canBack: !$('#back').disabled,
      canForward: !$('#forward').disabled,
      ready: !$('#orbit').hidden || !$('#create').disabled,
      hasChat: $('#orbit').hidden ? !!id && !running : !$('#orbit').classList.contains('o-empty'),
    })
  }
}
document.addEventListener('keydown', (e) => {
  if (!$('#orbit').hidden) return
  if (
    $('#rename-chat').open ||
    viewer.open ||
    switchView.open ||
    e.shiftKey ||
    e.repeat ||
    $('#tools').hidden ||
    manager.open ||
    $('#auth').open
  )
    return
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
  label.textContent = key ? 'Входим…' : 'Открываем приватное окно…'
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
const copyLogin = $('#copy-login')
const copyLabel = copyLogin.querySelector('span')
const loginHint = $('#auth p')
const defaultHint = loginHint.textContent
let copyTimer
copyLogin.onclick = async () => {
  clearTimeout(copyTimer)
  try {
    copyLabel.textContent = (await call('copyLoginLink')) ? 'Скопировано' : 'Ссылка устарела'
  } catch {
    copyLabel.textContent = 'Не удалось скопировать'
  }
  copyTimer = setTimeout(() => {
    copyLabel.textContent = 'Скопировать ссылку'
  }, 2000)
}
async function login(key) {
  closeManager()
  clearTimeout(copyTimer)
  copyLogin.disabled = true
  copyLabel.textContent = 'Скопировать ссылку'
  const saved = profiles.find((x) => x.id === key)
  loginHint.textContent = saved?.needsProtection
    ? 'Войди как ' + saved.email + ' в приватном окне. Codex сохранит вход в защищённом хранилище Windows.'
    : defaultHint
  $('#auth').showModal()
  let opened
  try {
    opened = await call('add', key)
  } catch (e) {
    $('#auth').close()
    throw e
  }
  if (!$('#auth').open) return
  copyLogin.disabled = false
  if (!opened)
    loginHint.textContent =
      'Не удалось открыть приватное окно. Скопируй ссылку и открой её в приватном окне на этом компьютере.'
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

async function send() {
  if (attaching || loading || inactive) return
  if (running) return steer()
  const value = text.value.trim()
  if (/^\/[a-z]*$/i.test(value)) {
    const command = shortcuts.find(([key]) => '/' + key === value.toLowerCase())
    if (command) return runShortcut(command[0])
    return toast('Введи / для списка команд')
  }
  if (loading || inactive || (!value && !files.length)) return
  if (!models.length) return toast('Список моделей пока недоступен')
  const selectedModel = models.find((m) => m.model === model)
  if (!selectedModel) return toast('Модель этого чата недоступна. Выбери другую модель.')
  hide()
  if (usageInfo) usageInfo.live = false
  const prior = id
  const windowChoice = choice(selectedModel)
  const draftKey = contextKey()
  const selected = files
  text.value = ''
  text.oninput()
  files = []
  fileList()
  $('.empty')?.remove()
  const mine = document.createElement('div')
  mine.className = 'outgoing'
  mine.innerHTML = userMessageHTML(value, selected)
  const job = startTimeline(mine)
  tools()
  $('#content').append(mine, job.live)
  if (!reduceMotion.matches) {
    reveal(job.live, 55, 'translateY(4px)')
  }
  bottom()
  try {
    const next = await call('send', {
      runId: job.runId,
      id,
      text: value,
      computer,
      extended: windowChoice.enabled,
      autoCompact,
      fast,
      model,
      effort,
      mode,
      files: selected.map((f) => f.id),
      folder: !!folder,
    })
    if (next === null) {
      restoreDraft()
      return
    }
    const original = currentChat()
    id = next.id
    if (prior && prior !== id) {
      drafts.delete(prior)
      trail.splice(++at, Infinity, id)
      if (windowChoice.enabled) setWindowChoice(windowChoice)
      chats.unshift({ ...original, id, title: 'Ветка · ' + (original?.title || 'Чат') })
      if (chatFolders.key(original) || Object.hasOwn(chatFolders.assignments, prior))
        chatFolders.assign(id, chatFolders.key(original))
      nav()
      header()
      toast('Сообщение отправлено в новую ветку')
    }
    if (!prior) {
      trail[at] = id
      if (chatFolders.draft) {
        chatFolders.assign(id, chatFolders.draft)
        if (folded.delete(chatFolders.name(chatFolders.draft))) pref('folded', [...folded])
        chatFolders.draft = ''
      }
      drafts.delete(null)
      if (draftWindows.has(draftKey)) setWindowChoice(draftWindows.get(draftKey))
      draftWindows.clear()
      chats.unshift({
        id,
        title: next.title,
        model,
        cwd: folder,
      })
    }
    taskStarted(job, id)
  } catch (e) {
    restoreDraft()
    error(e)
  }
  function restoreDraft() {
    mine.remove()
    job.live.remove()
    text.value = value + (text.value ? '\n' + text.value : '')
    files = [...selected, ...files]
    running = null
    text.oninput()
    display()
    text.focus()
  }
}
const updateButton = $('#update')
function showUpdate({ phase, version, percent }) {
  updateButton.hidden = phase === 'idle'
  updateButton.disabled = phase !== 'ready'
  updateButton.querySelector('span').textContent =
    {
      checking: 'Проверка обновлений…',
      downloading: 'Обновление · ' + percent + '%',
      ready: 'Обновить Vesta',
      installing: 'Перезапуск…',
    }[phase] || ''
  updateButton.title = phase === 'ready' ? 'Vesta ' + version + ' установится при выходе' : ''
  updateButton.onclick = () => installUpdate(version)
}
async function installUpdate(version) {
  if (running || jobs.size || loading)
    return toast('Обновление установится при выходе. Дождись завершения задач для перезапуска.')
  const unsent =
    text.value.trim() ||
    files.length ||
    [...drafts].some(([key, draft]) => key !== id && (draft.text.trim() || draft.files.length))
  const detail = unsent
    ? 'В чатах есть неотправленные сообщения. При перезапуске черновики пропадут.'
    : 'Можно продолжить работу. Обновление установится автоматически при выходе.'
  if (await ask('Перезапустить Vesta и установить ' + version + '?', detail, 'Перезапустить', !!unsent))
    await call('installUpdate')
}
client.on(async (type, data) => {
  if (type === 'chatTitle') {
    const chat = chats.find(c => c.id === data.id)
    if (chat) {
      chat.title = data.title
      nav()
      if (id === data.id) header()
    }
    return
  }
  if (type === 'confirmClose') {
    const detail =
      data === 1
        ? 'В одном чате ещё идёт работа. При выходе задача прервётся.'
        : 'Активных задач в чатах — ' + data + '. При выходе они прервутся.'
    if (await ask('Закрыть Vesta?', detail, 'Выйти', true)) await call('closeWithTasks')
    return
  }
  if (type === 'update') return showUpdate(data)
  if (type === 'updateNotice') return toast(data)
  if (type === 'installPrompt') return installUpdate(data)
  if (type === 'about') return ask('Vesta ' + data, 'Клиент для Codex CLI')
  if (type === 'writerConflict') {
    writer.dataset.token = data.token
    writer.returnValue = 'cancel'
    $('#fork-note').hidden = writer.querySelector('[value="fork"]').hidden = !data.allowFork
    writer.querySelector('p').textContent = data.allowFork
      ? 'Закрой приложение, в котором открыт этот чат, и повтори отправку.'
      : 'Закрой приложение, в котором открыт этот чат, и повтори сжатие.'
    writer.showModal()
    return
  }
  if (type === 'command') return command(data)
  if (type === 'menuClosed')
    document.querySelectorAll('[data-menu]').forEach((b) => b.setAttribute('aria-expanded', 'false'))
  if (type === 'stage') stage(data)
  if (type === 'install') {
    const unpacking = data === 'unpack'
    const stage = 1 + (unpacking ? 1 : data / 100)
    $('#check [role=status]').textContent = unpacking
      ? 'Распаковка Codex CLI…'
      : 'Загрузка Codex CLI · ' + data + '%'
    $('.track').setAttribute('aria-valuenow', stage)
    $('.track span').style.width = (stage * 100) / 3 + '%'
  }
  if (type === 'ratings') {
    ratings = data
    if (pop.querySelector('.model-menu')) renderComparisons()
  }
  if (type === 'log') $('pre').textContent += data + '\n'
  if (type === 'signed') {
    const account = data.profiles.find((x) => x.id === data.active)
    await enter(data)
    if (account?.needsProtection) error('Вход выполнен, но Codex оставил файл авторизации. Проверь настройки хранилища.')
    else if (account?.keyring) toast('Вход сохранён в защищённом хранилище')
  }
  if (type === 'failure') {
    $('#auth').close()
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
  if (type === 'thread') {
    const job = running?.runId === data.runId ? running : jobs.get(data.threadId)
    if (job?.runId === data.runId) await job.receive(data.type, data.data)
  }
})
function showUsage(data) {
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
function taskStarted(job, key) {
  job.starting = false
  job.key = key
  jobs.set(key, job)
  const index = chats.findIndex((chat) => chat.id === key)
  if (index > 0) chats.unshift(...chats.splice(index, 1))
  if (job.model && !job.compacting) {
    const selection = { model: job.model, effort: job.effort }
    if (index >= 0) Object.assign(chats[0], selection)
    pref('selection.' + key, selection)
  }
  if (job.usage?.live) showUsage(job.usage)
  nav()
  header()
  tools()
  if (job.done) void finishTask(job)
}

async function finishTask(job) {
  if (job.steering) await job.steering.catch(() => {})
  if (jobs.get(job.key) !== job) return
  jobs.delete(job.key)
  job.usingDesktop = false
  updateComputer()
  job.live.querySelector('.liveTrace').textContent =
    job.error || job.interrupted ? 'Остановлено' : 'Завершено'
  if (job !== running || opening) {
    if (job === running) running = null
    if (!job.interrupted)
      finished.set(job.key, {
        error: job.error,
        usage: job.usage?.live ? job.usage : null,
      })
    nav()
    if (opening) highlightChat(opening.key)
    return
  }
  running = null
  const request = { key: job.key }
  opening = request
  historyToken = null
  loading = true
  nav()
  tools()
  try {
    const [feed, list] = await Promise.allSettled([
      call(followBottom ? 'recent' : 'read', job.key),
      call('list'),
    ])
    if (opening !== request) return
    if (list.status === 'fulfilled') {
      chats = list.value
      nav()
    }
    if (feed.status === 'rejected') throw feed.reason
    const data = feed.value
    if (data?.items.length) {
      const savedScroll = followBottom ? null : chatFeed.scrollTop
      const visibleCount = Math.max(historyPageSize, renderedCount + data.items.length - items.length)
      items = data.items
      tokens = data.tokens || {}
      usageInfo = job.usage?.live ? job.usage : data.usage ? { ...data.usage, model: job.model } : job.usage
      display(false, savedScroll === null ? historyPageSize : visibleCount)
      if (savedScroll !== null) {
        followBottom = false
        chatFeed.scrollTop = savedScroll
      }
      historyToken = data.earlier
      if (historyToken) void prependHistory(historyToken)
    }
    if (list.status === 'rejected') error(list.reason)
  } catch (e) {
    if (opening === request) error(e)
  } finally {
    if (opening === request) {
      opening = null
      loading = false
      tools()
      if (job.error) error(job.error)
    }
  }
}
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
call('updateState').then(showUpdate)
startOrbit()
