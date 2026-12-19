const { spawn } = require('node:child_process')
const fs = require('node:fs'),
  readline = require('node:readline')
class Server {
  constructor(exe, home, notify = () => {}) {
    this.home = home
    fs.mkdirSync(home, { recursive: true })
    const env = { ...process.env, CODEX_HOME: home }
    for (const key of [
      'OPENAI_API_KEY',
      'CODEX_API_KEY',
      'CODEX_ACCESS_TOKEN',
      'OPENAI_BASE_URL',
      'ELECTRON_RUN_AS_NODE',
    ])
      delete env[key]
    this.proc = spawn(exe, ['app-server'], {
      env,
      cwd: home,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    this.pending = new Map()
    this.seq = 0
    const stop = () => {
      this.dead = true
      for (const p of this.pending.values()) p.reject(Error('Codex CLI остановлен'))
      this.pending.clear()
    }
    this.proc.once('error', stop)
    this.proc.once('exit', stop)
    this.proc.stdin.on('error', stop)
    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      let m
      try {
        m = JSON.parse(line)
      } catch {
        return
      }
      if (m.method) {
        if (m.id != null) this.send({ id: m.id, error: { code: -32601, message: 'Unsupported request' } })
        else notify(m.method, m.params)
        return
      }
      const p = this.pending.get(m.id)
      if (p) {
        this.pending.delete(m.id)
        m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result)
      }
    })
    this.ready = this.call('initialize', {
      capabilities: { experimentalApi: true },
      clientInfo: { name: 'vesta', version: require('./package.json').version },
    }).then(() => this.send({ method: 'initialized' }))
  }
  send(m) {
    this.proc.stdin.write(JSON.stringify(m) + '\n')
  }
  call(method, params = {}) {
    return new Promise((resolve, reject) => {
      if (this.dead) return reject(Error('Нет связи с Codex'))
      const id = ++this.seq
      const timeout = setTimeout(() => {
        this.pending.delete(id)
        reject(Error('Нет ответа от ' + method))
      }, 30000)
      this.pending.set(id, {
        resolve: (v) => {
          clearTimeout(timeout)
          resolve(v)
        },
        reject: (e) => {
          clearTimeout(timeout)
          reject(e)
        },
      })
      this.send({ method, id, params })
    })
  }
  close() {
    this.proc.stdin.end()
    setTimeout(() => {
      if (!this.dead) this.proc.kill()
    }, 1500).unref()
  }
}
async function history(servers) {
  const index = new Map()
  const results = await Promise.allSettled(
    servers.map(async (server) => {
      await server.ready
      let cursor = null
      do {
        const page = await server.call('thread/list', {
          limit: 100,
          cursor,
          currentAccountOnly: false,
          modelProviders: [],
        })
        for (const t of page.data) {
          if (!index.has(t.id) || index.get(t.id).updatedAt < t.updatedAt)
            index.set(t.id, {
              id: t.id,
              title: t.name || t.preview || 'Новый чат',
              updatedAt: t.updatedAt,
              server,
              path: t.path,
              cwd: t.cwd,
              section: t.section?.name,
              model: t.model,
            })
        }
        cursor = page.nextCursor
      } while (cursor)
    }),
  )
  return { index, errors: results.filter((x) => x.status === 'rejected').map((x) => x.reason.message) }
}
module.exports = { Server, history }
