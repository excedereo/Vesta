const { spawn } = require('node:child_process')
const path = require('node:path')
const fs = require('node:fs'),
  readline = require('node:readline')
class Server {
  constructor(exe, home, notify = () => {}, keyring = false) {
    this.home = home
    this.keyring = keyring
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
    const args = ['app-server']
    if (keyring) args.push('-c', 'cli_auth_credentials_store="keyring"')
    this.proc = spawn(exe, args, {
      env,
      cwd: home,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    })
    this.pending = new Map()
    this.seq = 0
    const stop = () => {
      if (this.dead) return
      this.dead = true
      for (const p of this.pending.values()) p.reject(Error('Codex CLI остановлен'))
      this.pending.clear()
      this.onDisconnect?.()
    }
    this.proc.once('error', stop)
    this.proc.once('exit', stop)
    this.proc.stdin.on('error', stop)
    this.proc.stdout.on('error', stop)
    this.proc.stdout.once('end', stop)
    const reader = readline.createInterface({ input: this.proc.stdout })
    reader.on('error', stop)
    reader.on('line', (line) => {
      if (this.dead) return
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
function previewTitle(preview = '') {
  const request = (preview || '').split(/## My request(?: for Codex)?:/i).pop()
  return request.trim().replace(/^>\s*/, '').split(/\r?\n/)[0].slice(0, 180) || 'Новый чат'
}

// Shared session files do not include Codex's profile-local titles and sections.
async function sharedLabels(home) {
  const labels = new Map()
  let db
  try {
    const files = await fs.promises.readdir(home)
    const file = files
      .filter((name) => /^state_\d+\.sqlite$/.test(name))
      .sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))[0]
    if (!file) return labels
    const { DatabaseSync } = require('node:sqlite')
    db = new DatabaseSync(path.join(home, file), { readOnly: true })
    const rows = db.prepare(
      'SELECT t.id, t.name AS title, s.name AS section FROM threads t ' +
        'LEFT JOIN thread_sections s ON s.id = t.thread_section_id ' +
        'WHERE t.archived = 0 AND (t.name IS NOT NULL OR s.name IS NOT NULL)',
    )
    for (const row of rows.iterate()) labels.set(row.id, row)
  } catch {
    // Missing or incompatible state databases must not block opening chats.
  } finally {
    db?.close()
  }
  return labels
}

async function history(servers, previousLabels, sharedHome) {
  const index = new Map()
  const labels = sharedHome ? await sharedLabels(sharedHome) : null
  const results = await Promise.allSettled(
    servers.map(async (server) => {
      await server.ready
      let cursor = null
      let sortKey = 'recency_at'
      do {
        const params = {
          limit: 100,
          sortKey,
          cursor,
          currentAccountOnly: false,
          modelProviders: [],
        }
        let page
        try {
          page = await server.call('thread/list', params)
        } catch (error) {
          if (cursor || !/recency_at|invalid params|unknown variant/i.test(error.message)) throw error
          sortKey = 'updated_at'
          page = await server.call('thread/list', { ...params, sortKey })
        }
        for (const t of page.data) {
          const prior = previousLabels?.get(t.id)
          const shared = labels?.get(t.id)
          if (!index.has(t.id) || index.get(t.id).updatedAt < t.updatedAt)
            index.set(t.id, {
              id: t.id,
              parent: t.forkedFromId || prior?.parent,
              title: t.name || shared?.title || prior?.title || previewTitle(t.preview),
              updatedAt: t.updatedAt,
              recencyAt: t.recencyAt ?? t.updatedAt,
              server,
              path: t.path,
              cwd: t.cwd,
              section: t.section?.name || shared?.section || prior?.section,
              model: t.model,
              effort: t.reasoningEffort,
            })
        }
        cursor = page.nextCursor
      } while (cursor)
    }),
  )
  const ordered = new Map([...index].sort((a, b) => b[1].recencyAt - a[1].recencyAt))
  return {
    index: ordered,
    errors: results.filter((x) => x.status === 'rejected').map((x) => x.reason.message),
  }
}
module.exports = { Server, history }
