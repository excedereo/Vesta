const { app, BrowserWindow, ipcMain, shell, screen, dialog, Menu, nativeImage } = require('electron')
if (process.platform === 'win32' && !app.commandLine.hasSwitch('vesta-gpu')) app.disableHardwareAcceleration()
const fs = require('node:fs'),
  p = require('node:path'),
  os = require('node:os'),
  crypto = require('node:crypto')
const { findCli } = require('./cli.cjs')
const { metadata } = require('./preview.cjs')
const { catalog, prepareWindow } = require('./context.cjs')
const { Server, history } = require('./server.cjs')
const root = app.getPath('userData'),
  file = p.join(root, 'profiles.json'),
  system = process.env.CODEX_HOME || p.join(os.homedir(), '.codex')
let state = { profiles: [] },
  exe,
  win,
  current,
  pending,
  index = new Map(),
  busy = false,
  thread,
  turn
const emit = (type, data) => {
  if (win && !win.isDestroyed()) win.webContents.send('event', type, data)
}
const save = () => {
  fs.writeFileSync(file + '.tmp', JSON.stringify(state))
  fs.renameSync(file + '.tmp', file)
}
const profile = (id) => state.profiles.find((x) => x.id === id)
const info = () => ({
  profiles: state.profiles,
  active: state.active,
  systemAvailable: state.shared === p.join(system, 'sessions') && !profile('system'),
})
function managed(id) {
  const dir = p.join(root, 'profiles', id),
    link = p.join(dir, 'sessions')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(state.shared, { recursive: true })
  if (!fs.existsSync(link)) fs.symlinkSync(state.shared, link, 'junction')
  if (fs.realpathSync(link) !== fs.realpathSync(state.shared)) throw Error('Путь к истории изменился')
  return dir
}
async function init() {
  require('./ratings.cjs')
    .refresh(root, emit)
    .catch(() => emit('log', 'Рейтинги моделей недоступны'))
  if (fs.existsSync(file)) state = JSON.parse(fs.readFileSync(file))
  emit('log', 'Windows ' + os.release() + ' · ' + process.arch + ' · Electron ' + process.versions.electron)
  emit('stage', 1)
  const cli = await findCli(root, exe, emit)
  exe = cli.bin
  emit('log', cli.version + ' · ' + exe)
  emit('stage', 2)
  if (state.active) return activate(state.active)
  const saved = state.profiles.filter((x) => x.id !== 'system')
  if (state.shared && state.shared !== p.join(system, 'sessions')) return { welcome: true, saved }
  const test = new Server(exe, system)
  try {
    await test.ready
    emit('log', 'Соединение с App Server установлено')
    const { account } = await test.call('account/read')
    return { welcome: true, saved, existing: account?.type === 'chatgpt' ? account.email || 'ChatGPT' : null }
  } finally {
    test.close()
  }
}
function connect(dir) {
  let s = new Server(exe, dir, (method, v) => {
    if (method === 'account/login/completed' && pending?.s === s) {
      const login = pending
      pending = null
      if (!v.success) {
        s.close()
        emit('failure', 'Вход отменён или не завершён')
        return
      }
      commit(s, login.id)
        .then((result) => emit('signed', result))
        .catch((e) => {
          s.close()
          emit('failure', e.message)
        })
    }
    if (s !== current) return
    if (
      method === 'account/rateLimits/updated' &&
      (!v.rateLimits.limitId || v.rateLimits.limitId === 'codex')
    )
      emit('limits', { profile: state.active, value: v.rateLimits })
    if (v?.threadId && v.threadId !== thread) return
    if (method === 'thread/tokenUsage/updated')
      emit('usage', {
        id: v.threadId,
        used: v.tokenUsage.last.totalTokens,
        window: v.tokenUsage.modelContextWindow,
      })
    if (method === 'item/started' || method === 'item/completed') {
      const step = activity(v.item)
      if (step) emit('step', { ...step, id: v.item.id, done: method === 'item/completed' })
    }
    if (method === 'item/agentMessage/delta') emit('delta', v.delta)
    if (method === 'turn/completed') {
      busy = false
      turn = null
      emit('done', v.turn.error?.message)
    }
  })
  return s
}
async function displayName(home, account) {
  if (account.name?.trim()) return account.name.trim()
  try {
    // Display only. Keep the token in the main process and match the active account.
    const auth = JSON.parse(await fs.promises.readFile(p.join(home, 'auth.json'), 'utf8'))
    const payload = auth.tokens?.id_token?.split('.')[1]
    if (!payload) return null
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    if (account.email && claims.email === account.email && typeof claims.name === 'string') {
      return claims.name.trim() || null
    }
  } catch {
    // File-based credentials are optional.
  }
  return null
}
async function commit(s, id) {
  const { account } = await s.call('account/read')
  if (account?.type !== 'chatgpt') throw Error('Требуется повторный вход в ChatGPT')
  const record = { id, email: account.email || 'ChatGPT', plan: account.planType }
  const name = await displayName(s.home, account)
  record.name = name
  if (profile(id) && profile(id).email !== record.email) delete profile(id).avatar
  if (profile(id)) Object.assign(profile(id), record)
  else state.profiles.push(record)
  state.active = id
  save()
  current?.close()
  current = s
  thread = null
  index.clear()
  refreshLimits(s, id)
  return { ...info(), name }
}
function refreshLimits(s, id) {
  return s
    .call('account/rateLimits/read')
    .then((r) => {
      if (current === s) emit('limits', { profile: id, value: r.rateLimits })
    })
    .catch(() => {})
}
const probes = new Map()
async function profileLimits(id) {
  const saved = profile(id)
  if (!saved) return { status: 'unavailable' }
  if (probes.has(id)) return probes.get(id)
  const request = (async () => {
    const active = id === state.active
    const home = id === 'system' ? system : p.join(root, 'profiles', id)
    if (!active && !fs.existsSync(home)) return { status: 'login' }
    const server = active ? current : new Server(exe, home)
    if (!server) return { status: 'login' }
    try {
      await server.ready
      const { account } = await server.call('account/read')
      if (account?.type !== 'chatgpt' || !account.email || account.email !== saved.email)
        return { status: 'login' }
      const { rateLimits } = await server.call('account/rateLimits/read')
      return { value: rateLimits, name: saved.name || (await displayName(home, account)) }
    } finally {
      if (!active) server.close()
    }
  })()
  probes.set(id, request)
  try {
    return await request
  } finally {
    probes.delete(id)
  }
}
async function changeAvatar(remove, id = state.active) {
  const me = profile(id)
  if (!me || !current) throw Error('Сначала войдите в аккаунт')
  let avatar = null
  if (!remove) {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Выбрать фото профиля',
      properties: ['openFile'],
      filters: [{ name: 'Изображения', extensions: ['png', 'jpg', 'jpeg'] }],
    })
    if (canceled || !filePaths.length) return me.avatar ?? null
    const path = filePaths[0]
    if ((await fs.promises.stat(path)).size > 12 * 1024 * 1024) throw Error('Выберите фото до 12 МБ')
    const image = nativeImage.createFromBuffer(await fs.promises.readFile(path))
    if (image.isEmpty()) throw Error('Не удалось открыть фото. Выберите PNG или JPEG')
    const { width, height } = image.getSize()
    const side = Math.min(width, height)
    avatar = image
      .crop({
        x: Math.floor((width - side) / 2),
        y: Math.floor((height - side) / 2),
        width: side,
        height: side,
      })
      .resize({ width: 128, height: 128, quality: 'best' })
      .toDataURL()
  }
  const previous = me.avatar
  me.avatar = avatar
  try {
    save()
  } catch (e) {
    me.avatar = previous
    throw e
  }
  return avatar
}
async function logout(id = state.active) {
  if (!profile(id)) throw Error('Неизвестный профиль')
  const selected = id === state.active
  if (id !== 'system') {
    const s = (selected && current) || new Server(exe, managed(id))
    try {
      await s.ready
      await s.call('account/logout')
    } finally {
      if (s !== current) s.close()
    }
  }
  const previous = state
  state = {
    ...state,
    active: selected ? null : state.active,
    profiles: state.profiles.filter((x) => x.id !== id),
  }
  try {
    save()
  } catch (e) {
    state = previous
    throw e
  }
  if (!selected) return
  current?.close()
  current = null
  thread = null
  turn = null
  index.clear()
}
async function activate(id) {
  if (!profile(id) && !(id === 'system' && (!state.shared || state.shared === p.join(system, 'sessions'))))
    throw Error('Неизвестный профиль')
  if (id === 'system' && !state.shared) state.shared = p.join(system, 'sessions')
  const s = connect(id === 'system' ? system : managed(id))
  try {
    await s.ready
    return await commit(s, id)
  } catch (e) {
    s.close()
    if (!current && state.active && profile(state.active))
      return { ...info(), inactive: true, problem: e.message }
    throw e
  }
}
async function add(id) {
  if (!state.shared) state.shared = p.join(root, 'shared', 'sessions')
  if (!id) id = crypto.randomUUID()
  else if (!profile(id) || id === 'system') throw Error('Войдите через системный Codex CLI')
  const s = connect(managed(id))
  try {
    await s.ready
    const login = await s.call('account/login/start', { type: 'chatgpt' })
    const url = new URL(login.authUrl)
    if (
      url.protocol !== 'https:' ||
      !['auth.openai.com', 'chatgpt.com', 'auth0.openai.com'].includes(url.hostname)
    )
      throw Error('Неизвестный адрес входа')
    pending = { s, id, loginId: login.loginId }
    await shell.openExternal(url.href)
  } catch (e) {
    pending = null
    s.close()
    throw e
  }
}
let selectedFolder = null
const attachments = new Map()
async function chooseFolder() {
  const { filePaths } = await dialog.showOpenDialog(win, {
    title: 'Рабочая папка нового чата',
    properties: ['openDirectory'],
  })
  if (filePaths[0]) selectedFolder = filePaths[0]
  return selectedFolder
}
async function attach() {
  const { filePaths } = await dialog.showOpenDialog(win, {
    properties: ['openFile', 'multiSelections'],
    filters: [
      {
        name: 'Изображения, текст и код',
        extensions: [
          'png',
          'jpg',
          'jpeg',
          'webp',
          'txt',
          'md',
          'json',
          'js',
          'ts',
          'css',
          'html',
          'java',
          'py',
          'log',
          'csv',
          'xml',
          'yaml',
          'yml',
          'toml',
          'rs',
          'c',
          'cpp',
          'cs',
          'kt',
          'tsx',
          'jsx',
          'cjs',
          'sh',
          'ps1',
        ],
      },
    ],
  })
  return filePaths.map((path) => {
    const id = crypto.randomUUID()
    attachments.set(id, path)
    return { id, name: p.basename(path) }
  })
}
async function userInput(text, files) {
  const parts = []
  let size = 0
  for (const file of files) {
    const path = attachments.get(file)
    if (!path) throw Error('Прикрепи файл ещё раз')
    const stat = await fs.promises.stat(path)
    if (!stat.isFile()) throw Error('Выбери обычный файл')
    if (/\.(png|jpe?g|webp)$/i.test(path)) {
      if (stat.size > 20 * 1024 * 1024) throw Error('Максимальный размер изображения — 20 МБ')
      parts.push({ type: 'localImage', path })
    } else {
      size += stat.size
      if (size > 256 * 1024) throw Error('Суммарный размер текстовых вложений больше 256 КБ')
      const body = await fs.promises.readFile(path, 'utf8')
      if (body.includes('\0')) throw Error('Поддерживается текст в UTF-8')
      parts.push({ type: 'text', text: '[Файл ' + p.basename(path) + ']\n' + body, text_elements: [] })
    }
  }
  if (text.trim()) parts.push({ type: 'text', text, text_elements: [] })
  return parts
}
async function list() {
  const result = await history([current])
  if (result.errors.length) throw Error(result.errors[0])
  index = result.index
  return [...index.values()]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(({ id, title, updatedAt, cwd, section, model }) => {
      const folder =
        cwd && cwd !== p.join(root, 'workspace') && !/[\\/]Codex[\\/]\d{4}-\d\d-\d\d[\\/]/i.test(cwd)
          ? p.basename(cwd)
          : ''
      return {
        id,
        title,
        updatedAt,
        cwd,
        model,
        project: section || folder,
        home: cwd === p.join(root, 'workspace'),
      }
    })
}
function activity(i) {
  switch (i.type) {
    case 'commandExecution':
      return { label: i.command || 'Команда', status: i.status, output: i.aggregatedOutput?.slice(0, 20000) }
    case 'fileChange':
      return { label: 'Изменение файлов', status: i.status, changes: i.changes }
    case 'webSearch':
      return { label: 'Поиск · ' + (i.query || 'Интернет') }
    case 'mcpToolCall':
    case 'dynamicToolCall':
      return { label: [i.server, i.tool].filter(Boolean).join(' · '), status: i.status }
    case 'collabAgentToolCall':
      return { label: 'Агент · ' + i.tool, status: i.status }
    case 'contextCompaction':
      return { label: 'Сжатие контекста' }
    case 'plan':
      return { label: 'План работы', output: i.text }
    case 'imageView':
      return { label: 'Просмотр изображения' }
  }
}
async function read(id) {
  const entry = index.get(id)
  if (!entry) throw Error('Чат не найден')
  let cursor = null,
    items = []
  do {
    const page = await current.call('thread/turns/list', {
      threadId: id,
      itemsView: 'full',
      sortDirection: 'asc',
      cursor,
      limit: 40,
    })
    for (const t of page.data) {
      const steps = [],
        replies = []
      for (const i of t.items) {
        if (i.type === 'userMessage')
          items.push({
            user: true,
            text: i.content.map((c) => c.text || '[Вложение]').join('\n'),
            time: t.startedAt,
          })
        else if (i.type === 'agentMessage') replies.push(i.text)
        else {
          const step = activity(i)
          if (step) steps.push(step)
        }
      }
      if (replies.length || steps.length || t.error)
        items.push({
          text: replies.join('\n\n') || t.error?.message || '',
          steps,
          duration: t.durationMs,
          turnId: t.id,
        })
    }
    cursor = page.nextCursor
  } while (cursor)
  const roll = await metadata(entry.path, state.shared, !items.length)
  return { items: items.length ? items : roll.items, usage: roll.usage, tokens: roll.tokens }
}
async function send({ id, text, model, effort, mode, files = [], folder, extended = false, fast = false }) {
  if ((!text.trim() && !files.length) || (id && !index.has(id))) throw Error('Проверь сообщение и чат')
  let policy = { type: 'readOnly', networkAccess: false }
  let sandbox = 'read-only'
  if (mode === 'workspace') {
    sandbox = 'workspace-write'
    policy = {
      type: 'workspaceWrite',
      networkAccess: false,
      writableRoots: [],
      excludeTmpdirEnvVar: true,
      excludeSlashTmp: true,
    }
  } else if (mode === 'full') {
    sandbox = 'danger-full-access'
    if (
      dialog.showMessageBoxSync(win, {
        type: 'warning',
        title: 'Vesta',
        message: 'Разрешить полный доступ для этого сообщения?',
        detail:
          'Codex сможет выполнять команды, обращаться к сети и менять файлы за пределами проекта без дополнительных подтверждений.',
        buttons: ['Отмена', 'Разрешить'],
        defaultId: 0,
        cancelId: 0,
      }) !== 1
    )
      throw Error('Полный доступ отменён')
    policy = { type: 'dangerFullAccess' }
  }
  const input = await userInput(text, files)
  busy = true
  try {
    const fastTier = current.contextModels?.get(model)?.fastTier
    if (fast && !fastTier) throw Error('Для этой модели Fast недоступен')
    const requested = await prepareWindow(current, id, model, extended)
    if (!id || thread !== id || !current.threadWindows.has(id)) {
      const params = { sandbox, approvalPolicy: 'never' }
      // Omitting config on resume preserves the previous override. Send {} to reset it.
      params.config = requested ? { model_context_window: requested } : {}
      if (id) params.threadId = id
      else {
        params.cwd = folder && selectedFolder ? selectedFolder : p.join(root, 'workspace')
        if (!folder) fs.mkdirSync(params.cwd, { recursive: true })
      }
      if (model) params.model = model
      thread = (await current.call(id ? 'thread/resume' : 'thread/start', params)).thread.id
      current.threadWindows.set(thread, requested)
    }
    const result = await current.call('turn/start', {
      threadId: thread,
      input,
      sandboxPolicy: policy,
      approvalPolicy: 'never',
      model: model || undefined,
      effort: effort || undefined,
      serviceTierForTurn: fast ? fastTier : 'default',
    })
    if (busy) turn = result.turn.id
    for (const f of files) attachments.delete(f)
    return thread
  } catch (e) {
    busy = false
    throw e
  }
}
let lock = false
function popupMenu({ name, x, y, canBack, canForward, sidebar, ready }) {
  const action = (label, key, accelerator, enabled = true) => ({
    label,
    accelerator,
    enabled,
    click: () => emit('command', key),
  })
  const sep = { type: 'separator' }
  const menus = {
    file: [
      action('Новый чат', 'new', 'Ctrl+N', ready && !busy),
      action('Найти чат', 'search', 'Ctrl+K'),
      sep,
      { role: 'close', label: 'Закрыть окно' },
    ],
    edit: [
      { role: 'undo', label: 'Отменить' },
      { role: 'redo', label: 'Повторить' },
      sep,
      { role: 'cut', label: 'Вырезать' },
      { role: 'copy', label: 'Копировать' },
      { role: 'paste', label: 'Вставить' },
      sep,
      { role: 'selectAll', label: 'Выделить всё' },
    ],
    view: [
      action(sidebar ? 'Скрыть боковую панель' : 'Показать боковую панель', 'panel', 'Ctrl+B'),
      action('Назад', 'back', 'Alt+Left', canBack),
      action('Вперёд', 'forward', 'Alt+Right', canForward),
      sep,
      { role: 'zoomIn', label: 'Увеличить масштаб' },
      { role: 'zoomOut', label: 'Уменьшить масштаб' },
      { role: 'resetZoom', label: 'Исходный масштаб' },
    ],
    help: [
      {
        label: 'О Vesta',
        click: () =>
          dialog.showMessageBox(win, {
            title: 'О Vesta',
            message: 'Vesta ' + app.getVersion(),
            detail: 'Клиент для Codex CLI',
            buttons: ['Закрыть'],
          }),
      },
    ],
  }
  if (!Object.hasOwn(menus, name)) return
  const menu = Menu.buildFromTemplate(menus[name])
  menu.popup({ window: win, x: Math.round(x), y: Math.round(y), callback: () => emit('menuClosed', name) })
}

ipcMain.handle('action', async (event, op, arg) => {
  if (event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame)
    throw Error('Доступ запрещён')
  if (op === 'menu') return popupMenu(arg)
  if (op === 'benchmark') return shell.openExternal('https://github.com/phuryn/bug-hunt-bench')
  if (op === 'profileLimits') return profileLimits(arg)
  if (op === 'manageUsage') return shell.openExternal('https://chatgpt.com/codex/settings/usage')
  if (op === 'refreshLimits' && current) return refreshLimits(current, state.active)
  if (op === 'models' && current) return catalog(current)
  if (op === 'stop' && busy && turn) return current.call('turn/interrupt', { threadId: thread, turnId: turn })
  if (op === 'cancel' && pending) {
    const x = pending
    pending = null
    x.s.close()
    return
  }
  if (busy || lock || pending) throw Error('Дождитесь завершения операции')
  lock = true
  try {
    switch (op) {
      case 'reload':
        win.webContents.reload()
        return
      case 'init':
        return await init()
      case 'avatar':
        return await changeAvatar(arg.action === 'remove', arg.id)
      case 'removeProfile':
        if (!arg || arg === state.active) throw Error('Для активного аккаунта используйте выход')
        await logout(arg)
        return info()
      case 'logout':
        await logout()
        win.webContents.reload()
        return
      case 'switch':
        return await activate(arg)
      case 'add':
        return await add(arg)
      case 'folder':
        return await chooseFolder()
      case 'attach':
        return await attach()
      case 'list':
        return await list()
      case 'read':
        return await read(arg)
      case 'send':
        return await send(arg)
    }
  } finally {
    lock = false
  }
})
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    win?.restore()
    win?.focus()
  })
  app.whenReady().then(() => {
    const { width: w, height: h } = screen.getPrimaryDisplay().workAreaSize
    const width = Math.min(1430, w - 32),
      height = Math.min(925, h - 32)
    win = new BrowserWindow({
      show: false,
      titleBarStyle: 'hidden',
      titleBarOverlay: { height: 36, color: '#181818', symbolColor: '#e7e7e7' },
      width,
      height,
      minWidth: Math.min(770, width),
      minHeight: Math.min(540, height),
      center: true,
      backgroundColor: '#181818',
      autoHideMenuBar: true,
      webPreferences: {
        preload: p.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    win.removeMenu()
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    let settled = false
    function failed() {
      if (settled || win.isDestroyed()) return
      settled = true
      clearTimeout(deadline)
      const retry = dialog.showMessageBoxSync({
        type: 'error',
        title: 'Vesta',
        message: 'Окно не смогло отобразить экран запуска.',
        buttons: ['Перезапустить', 'Закрыть'],
        cancelId: 1,
      })
      if (retry === 0) app.relaunch()
      app.quit()
    }
    const deadline = setTimeout(failed, 12000)
    win.once('ready-to-show', () => {
      if (settled) return
      settled = true
      clearTimeout(deadline)
      win.show()
    })
    win.loadFile(p.join(__dirname, 'index.html')).catch(failed)
  })
  app.on('window-all-closed', () => {
    current?.close()
    pending?.s.close()
    app.quit()
  })
}
