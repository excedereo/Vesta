;(() => {
  const status = document.querySelector('#check [role=status]')
  const retry = document.querySelector('#retry')
  let started = false
  function failed() {
    status.textContent = 'Не удалось загрузить интерфейс'
    retry.hidden = false
    retry.onclick = () => window.client?.call('reload')
  }
  function start() {
    if (started) return
    started = true
    if (!window.client) return failed()
    const script = document.createElement('script')
    script.src = 'ui.js'
    script.onerror = failed
    window.addEventListener('error', failed)
    script.onload = () => window.removeEventListener('error', failed)
    document.body.append(script)
  }
  requestAnimationFrame(() => requestAnimationFrame(start))
  setTimeout(start, 350)
})()
