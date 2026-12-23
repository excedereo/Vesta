const fileView = (() => {
  const tabs = []
  let selected, owner, session
  const types = [
    [/^pptx?$/, 'Презентация', 'slides'],
    [/^(xlsx?|csv|ods)$/, 'Таблица', 'grid'],
    [/^(docx?|odt|rtf)$/, 'Документ', 'file'],
    [/^pdf$/, 'Документ', 'file'],
    [/^(png|jpg|jpeg|webp|gif|avif|bmp|svg)$/, 'Изображение', 'photo'],
    [/^(zip|rar|tar|gz|7z)$/, 'Архив', 'archive'],
    [/^(js|ts|jsx|tsx|py|html|css|json|cjs|java|cpp|kt|xml|sh)$/, 'Код', 'code'],
    [/^(txt|md|log)$/, 'Текст', 'file'],
    [/^(glb|gltf|blend|fbx|obj)$/, '3D-модель', 'layers'],
  ]
  function describe(name) {
    const ext = name.match(/\.([a-z0-9]{1,12})$/i)?.[1].toLowerCase()
    const [, label, symbol] = types.find(([re]) => re.test(ext)) || [null, 'Файл', 'file']
    return {
      icon: I(symbol),
      label: label + (ext ? ' · ' + ext.toUpperCase() : ''),
      tile: '<span class="file-tile ' + (ext === 'pdf' ? 'pdf' : symbol) + '">' + I(symbol) + '</span>',
    }
  }
  function filename(url) {
    try { url = decodeURIComponent(url) } catch {}
    return url.split(/[\\/]/).filter(Boolean).pop() || url
  }
  function linkTarget(target) {
    return target.trim().replace(/^<(.+)>$/, '$1').replace(/^\/(?=[a-z]:[\\/])/i, '')
  }
  function card(line) {
    const link = /^\s*(?:[-*•]\s+)?(?:\*\*)?\[([^\]\n]+)\]\(((?:[^()\n]|\([^()\n]*\))+)\)(?:\*\*)?\.?\s*$/.exec(line)
    if (!link) return ''
    const url = linkTarget(link[2])
    if (!/^(?:file:\/\/\/|[a-z]:[\\/])/i.test(url)) return ''
    const name = filename(url)
    const type = describe(name)
    const label = link[1].replaceAll('**', '').trim()
    const action = document.body.classList.contains('in-orbit') ? 'В Проводнике' : 'Открыть'
    return '<button type="button" class="file-card" data-url="' + esc(url) + '" title="' + esc(name) + '">' +
      type.tile + '<span class="file-description"><b class="clip">' +
      esc(/^(скачать|открыть|файл|download)$/i.test(label) ? name : label) +
      '</b><small>' + type.label + '</small></span><span class="file-cta">' + action + '</span></button>'
  }

  function close() {
    if (!selected) return
    session.abort()
    tabs.length = 0
    selected = null
    drawer.classList.remove('file-panel', 'expanded', 'review')
    drawer.replaceChildren()
  }
  function open(url, src, alt) {
    const key = url || src
    let tab = tabs.find(item => item.key === key)
    if (!tab) {
      tab = { key, url, src, name: url ? filename(url) : alt }
      tabs.push(tab)
    }
    owner = id
    show(tab)
  }
  function control(label, symbol, fn, caption = '') {
    const button = document.createElement('button')
    button.type = 'button'
    button.title = label
    button.setAttribute('aria-label', label)
    button.innerHTML = I(symbol) + esc(caption)
    button.onclick = fn
    return button
  }
  function renderTabs() {
    const strip = drawer.querySelector('.file-tabs')
    strip.replaceChildren()
    for (const tab of tabs) {
      const row = document.createElement('div')
      row.className = 'file-tab' + (tab === selected ? ' selected' : '')
      const title = document.createElement('button')
      title.title = tab.name
      title.innerHTML = describe(tab.name).icon + '<span class="clip">' + esc(tab.name) + '</span>'
      title.onclick = () => show(tab)
      const remove = () => {
        const index = tabs.indexOf(tab)
        tabs.splice(index, 1)
        if (!tabs.length) closeDrawer()
        else if (tab === selected) show(tabs[index] || tabs.at(-1))
        else renderTabs()
      }
      row.append(title, control('Закрыть вкладку', 'close', remove))
      row.onauxclick = e => { if (e.button === 1) remove() }
      strip.append(row)
    }
    strip.querySelector('.selected').scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  function size(bytes) {
    if (bytes < 1024) return bytes + ' Б'
    return bytes < 1048576 ? Math.ceil(bytes / 1024) + ' КБ' : (bytes / 1048576).toFixed(1) + ' МБ'
  }
  function notice(body, name, message, bytes) {
    body.innerHTML = '<div class="file-notice">' + describe(name).tile + '<b>' + esc(name) + '</b><span>' +
      (bytes == null ? '' : size(bytes) + ' · ') + esc(message) + '</span></div>'
  }
  async function show(tab) {
    session?.abort()
    session = new AbortController()
    const { signal } = session
    selected = tab
    drawer.hidden = false
    drawer.classList.add('review', 'file-panel')
    drawer.innerHTML = '<div class="splitter"></div><header><div class="file-tabs"></div></header>' +
      '<div class="file-toolbar"></div><div class="file-body">Загрузка…</div>'
    wireSplitter()
    renderTabs()
    const strip = drawer.querySelector('.file-tabs')
    strip.onwheel = e => {
      if (!e.deltaX && strip.scrollWidth > strip.clientWidth) {
        e.preventDefault()
        strip.scrollLeft += e.deltaY
      }
    }
    const header = drawer.querySelector('header')
    const expand = control('Развернуть', 'expand', () => {
      drawer.classList.toggle('expanded')
      updateTitle()
    })
    function updateTitle() {
      expand.title = drawer.classList.contains('expanded') ? 'Вернуть к чату' : 'Развернуть'
      expand.setAttribute('aria-label', expand.title)
    }
    updateTitle()
    header.append(expand, control('Закрыть просмотр', 'close', closeDrawer))
    const body = drawer.querySelector('.file-body')
    const bar = drawer.querySelector('.file-toolbar')
    const path = document.createElement('span')
    path.className = 'file-path clip'
    path.textContent = tab.name
    bar.append(path)
    try {
      const file = tab.url ? await call('previewFile', tab.url) : { kind: 'image' }
      if (signal.aborted) return
      if (file.file) {
        path.title = file.file
        path.innerHTML = esc(file.file.split('\\').slice(-3, -1).join(' / ')) +
          ' / <b>' + esc(tab.name) + '</b>'
        bar.append(control('Копировать путь', 'copy', async () => {
          await navigator.clipboard.writeText(file.file)
          toast('Путь скопирован')
        }))
        if (file.canOpen) bar.append(control('Открыть в приложении', 'external',
          () => call('openFile', tab.url).catch(error), 'Открыть'))
        bar.append(control('Показать в папке', 'folder', () => call('link', tab.url).catch(error)))
      }
      body.replaceChildren()
      if (file.kind === 'image') {
        const img = new Image()
        const src = file.data ? URL.createObjectURL(new Blob([file.data])) : tab.src
        if (file.data) signal.addEventListener('abort', () => URL.revokeObjectURL(src))
        img.alt = tab.name
        img.onerror = () => notice(body, tab.name, 'Изображение недоступно')
        img.src = src
        const zoom = document.createElement('button')
        zoom.className = 'file-image'
        zoom.title = 'Увеличить'
        zoom.onclick = () => enlargeImage(img)
        zoom.append(img)
        body.append(zoom)
      } else if (file.kind === 'list') {
        list(body, file)
      } else if (file.kind === 'pdf') {
        await pdf(body, file.data, signal)
      } else if (file.kind === 'office' || file.kind === 'text') {
        const content = file.kind === 'office' ? officeContent(file) : file.text
        if (content instanceof HTMLElement) body.append('Первый лист', content)
        else {
          if (!content) return notice(body, tab.name, 'Нет текста для просмотра', file.size)
          if (file.kind === 'office') body.append('Текст документа')
          const pre = document.createElement('pre')
          pre.textContent = content
          body.append(pre)
        }
      } else notice(body, tab.name, file.message || 'Предпросмотр недоступен', file.size)
      if (file.truncated) body.append('Показано начало файла')
    } catch {
      if (!signal.aborted) notice(body, tab.name, 'Не удалось открыть предпросмотр')
    }
  }
  function list(body, file) {
    const filter = document.createElement('input')
    filter.type = 'search'
    filter.placeholder = 'Фильтр файлов'
    filter.setAttribute('aria-label', filter.placeholder)
    const rows = document.createElement('div')
    const entries = file.entries.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name))
    filter.oninput = () => {
      const search = filter.value.toLowerCase()
      rows.replaceChildren()
      for (const item of entries) {
        if (!item.name.toLowerCase().includes(search)) continue
        const row = document.createElement(file.folder ? 'button' : 'div')
        row.className = 'file-entry'
        row.title = item.name
        row.innerHTML = (item.folder ? I('folder') : describe(item.name).icon) +
          '<span class="clip">' + esc(item.name) + '</span>' +
          (item.size != null && !item.folder ? '<small>' + size(item.size) + '</small>' : '')
        if (file.folder) row.onclick = () => open(encodeURI(file.file + '\\' + item.name))
        rows.append(row)
      }
      if (!rows.childElementCount) rows.textContent = search ? 'Ничего не найдено' : 'Нет файлов'
    }
    body.append(filter, rows)
    filter.oninput()
  }
  function sheetGrid(rows) {
    const wrap = document.createElement('div')
    wrap.className = 'table-scroll sheet-grid'
    wrap.tabIndex = 0
    const table = document.createElement('table')
    wrap.append(table)
    const header = table.createTHead().insertRow()
    const width = Math.max(...rows.map(row => row.values.length))
    for (let i = 0; i <= width; i++) {
      const th = document.createElement('th')
      if (i) th.textContent = (i > 26 ? String.fromCharCode(64 + Math.floor((i - 1) / 26)) : '') +
        String.fromCharCode(65 + (i - 1) % 26)
      header.append(th)
    }
    const body = table.createTBody()
    for (const { number, values } of rows) {
      const tr = body.insertRow()
      const th = document.createElement('th')
      th.textContent = number
      tr.append(th)
      for (let i = 0; i < width; i++) tr.insertCell().textContent = values[i] || ''
    }
    return wrap
  }
  function officeContent(file) {
    const nodes = (root, tag) => Array.from(root.getElementsByTagNameNS('*', tag))
    const content = node => nodes(node, 't').map(t => t.textContent).join('')
    const strings = []
    let text = ''
    const limit = 512 * 1024
    for (const { name, xml } of file.entries.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) {
      if (/<!DOCTYPE/i.test(xml)) continue
      const doc = new DOMParser().parseFromString(xml, 'application/xml')
      if (doc.querySelector('parsererror')) continue
      if (name.endsWith('sharedStrings.xml')) {
        for (const cell of nodes(doc, 'si')) strings.push(content(cell))
      } else if (file.ext === 'xlsx') {
        const rows = []
        let length = 0
        for (const r of nodes(doc, 'row')) {
          if (rows.length >= 500 || length >= limit) {
            file.truncated = true
            break
          }
          const values = []
          for (const cell of nodes(r, 'c')) {
            const ref = cell.getAttribute('r')?.match(/^[A-Z]{1,3}(?=\d)/)?.[0]
            const col = ref ? [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1 : values.length
            if (col >= 52 || length >= limit) {
              file.truncated = true
              break
            }
            const value = nodes(cell, 'v')[0]?.textContent
            const field = cell.getAttribute('t') === 's' ? strings[Number(value)] : value ?? content(cell)
            values[col] = field || ''
            length += values[col].length
          }
          rows.push({ number: r.getAttribute('r') || rows.length + 1, values })
        }
        return rows.length ? sheetGrid(rows) : ''
      } else {
        const lines = nodes(doc, 'p').map(content).filter(Boolean)
        if (file.ext === 'pptx' && lines.length) text += '\nСлайд ' + name.match(/\d+/)[0] + '\n'
        text += lines.join('\n') + '\n'
      }
      if (text.length >= limit) {
        file.truncated = true
        break
      }
    }
    return text.slice(0, limit).trim()
  }

  async function pdf(body, data, signal) {
    body.textContent = 'Загрузка PDF…'
    const library = await import('./node_modules/pdfjs-dist/build/pdf.mjs')
    if (signal.aborted) return
    const port = new Worker('./node_modules/pdfjs-dist/build/pdf.worker.mjs', { type: 'module' })
    const worker = new library.PDFWorker({ port })
    const task = library.getDocument({ data: new Uint8Array(data), worker, useSystemFonts: true, isEvalSupported: false })
    signal.addEventListener('abort', () => {
      task.destroy().catch(() => {})
      worker.destroy()
      port.terminate()
    })
    const doc = await task.promise
    if (signal.aborted) return
    let index = 1
    const menu = document.createElement('div')
    menu.className = 'pdf-controls'
    const label = document.createElement('span')
    const previous = control('Предыдущая страница', 'back', () => render(index - 1))
    const next = control('Следующая страница', 'chev', () => render(index + 1))
    menu.append(previous, label, next)
    const canvas = document.createElement('canvas')
    async function render(number) {
      previous.disabled = next.disabled = true
      try {
        const page = await doc.getPage(number)
        if (signal.aborted) return
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: Math.min(1600 / base.width, 2400 / base.height) })
        canvas.width = viewport.width
        canvas.height = viewport.height
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise
        index = number
        label.textContent = index + ' / ' + doc.numPages
        body.replaceChildren(menu, canvas)
        body.scrollTop = 0
        page.cleanup()
      } catch {
        if (!signal.aborted) body.textContent = 'Не удалось отобразить страницу'
      }
      previous.disabled = index === 1
      next.disabled = index === doc.numPages
    }
    await render(1)
  }

  return { card, linkTarget, describe, open, close, current: () => selected && owner === id }
})()
