const { stat } = require('node:fs/promises')

class SessionCache {
  #entries = new Map()
  #revision = 0

  invalidate(id) {
    this.#entries.delete(id)
  }

  clear() {
    this.#revision++
    this.#entries.clear()
  }

  async read(entry, load) {
    const revision = ++this.#revision
    const stale = () => revision !== this.#revision
    if (!entry) return
    const { id, path, updatedAt } = entry
    const info = path && (await stat(path).catch(() => null))
    if (stale()) return
    const key = info && JSON.stringify([path, updatedAt, info.size, info.mtimeMs])
    const cached = this.#entries.get(id)
    this.#entries.delete(id)
    if (key && cached?.key === key) {
      this.#entries.set(id, cached)
      return cached.data
    }
    const data = await load(stale)
    if (stale()) return
    if (key && info.size <= 32 * 1024 * 1024 && data.items.length) {
      this.#entries.set(id, { key, data })
      if (this.#entries.size > 5) this.#entries.delete(this.#entries.keys().next().value)
    }
    return data
  }
}
module.exports = { SessionCache }
