const interval = 6 * 60 * 60 * 1000

class Updates {
  constructor(load, emit, busy) {
    this.load = load
    this.emit = emit
    this.busy = busy
    this.state = { phase: 'idle' }
  }

  schedule() {
    if (!this.load) return
    setTimeout(() => this.check(), 5000).unref()
    setInterval(() => this.check(), interval).unref()
  }

  set(phase, version, percent) {
    this.state = { phase, version, percent }
    this.emit('update', this.state)
  }

  connect() {
    const updater = this.load()
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.autoDownload = true
    updater.disableWebInstaller = true
    updater.autoInstallOnAppQuit = true
    updater.on('update-available', ({ version }) => this.set('downloading', version, 0))
    updater.on('download-progress', ({ percent }) => {
      const progress = Math.max(0, Math.min(100, Math.floor(percent)))
      if (this.state.phase === 'downloading' && progress !== this.state.percent)
        this.set('downloading', this.state.version, progress)
    })
    updater.on('update-downloaded', ({ version }) => this.set('ready', version))
    updater.on('error', () => {
      // Check and download failures also reject their promises. Installation only emits an event.
      if (this.state.phase === 'installing') {
        this.set('idle')
        this.emit('updateNotice', 'Не удалось установить обновление. Проверь обновления ещё раз.')
      }
    })
    return updater
  }

  async check(manual = false) {
    if (!this.load) {
      if (manual) this.emit('updateNotice', 'Автообновление доступно в установленной версии Vesta')
      return
    }
    if (this.state.phase === 'ready') {
      if (manual) this.emit('installPrompt', this.state.version)
      return
    }
    if (this.state.phase !== 'idle') {
      if (manual) {
        this.manual = true
        this.emit('update', this.state)
      }
      return
    }
    this.manual = manual
    if (manual) this.set('checking')
    else this.state = { phase: 'checking' }
    try {
      this.updater ??= this.connect()
      const result = await this.updater.checkForUpdates()
      if (!result) throw Error('Updater unavailable')
      if (result.downloadPromise) await result.downloadPromise
      if (this.state.phase === 'ready') return
      if (result.isUpdateAvailable) throw Error('Missing update download')
      if (this.manual) this.emit('updateNotice', 'Установлена последняя версия Vesta')
    } catch (e) {
      const noRelease = [
        'ERR_UPDATER_NO_PUBLISHED_VERSIONS',
        'ERR_UPDATER_LATEST_VERSION_NOT_FOUND',
      ].includes(e.code)
      if (!noRelease) console.warn('Update failed:', e.message)
      if (this.manual)
        this.emit(
          'updateNotice',
          noRelease
            ? 'Стабильный выпуск Vesta пока недоступен'
            : 'Не удалось обновить Vesta. Проверь соединение и повтори позже.',
        )
    }
    this.set('idle')
  }

  install() {
    if (this.state.phase !== 'ready') throw Error('Обновление ещё не готово')
    if (this.busy()) throw Error('Сначала дождись завершения задач во всех чатах')
    this.set('installing', this.state.version)
    try {
      this.updater.quitAndInstall(true, true)
    } catch (e) {
      this.set('idle')
      throw e
    }
  }
}

module.exports = { Updates }
