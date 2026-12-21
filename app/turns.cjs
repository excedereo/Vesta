// A thread may have one writer. The server multiplexes independent threads
// and may deliver notifications before the turn/start response.
class Turns {
  #running = new Map()

  constructor(emit) {
    this.emit = emit
  }

  get size() {
    return this.#running.size
  }

  has(threadId) {
    return this.#running.has(threadId)
  }

  ownedBy(owner) {
    return [...this.#running.values()].filter(job => job.owner === owner)
  }

  start(threadId, runId, owner) {
    if (this.has(threadId)) throw Error('В этом чате уже выполняется задача')
    if (!threadId || !runId) throw Error('Не указан идентификатор задачи')
    const job = {
      owner,
      threadId,
      runId,
      turnId: null,
      replyReady: false,
      send: (type, data) => {
        if (this.#running.get(threadId) === job) (owner?.emit ?? this.emit)('thread', { threadId, runId, type, data })
      },
    }
    this.#running.set(threadId, job)
    return job
  }

  ready(job, turnId) {
    if (this.#running.get(job.threadId) !== job || job.turnId || !turnId) return
    job.turnId = turnId
    job.send('turnReady', turnId)
  }

  event(params) {
    const job = this.#running.get(params?.threadId)
    if (!job) return
    const turnId = params.turnId ?? params.turn?.id
    if (job.turnId && turnId && job.turnId !== turnId) return
    return job
  }

  target({ threadId, expectedTurnId }) {
    const job = this.#running.get(threadId)
    if (!expectedTurnId || job?.turnId !== expectedTurnId)
      throw Error('Задача уже завершена. Отправь сообщение ещё раз.')
    return { threadId, turnId: expectedTurnId }
  }

  end(job) {
    job.stopDesktop?.()
    if (this.#running.get(job.threadId) === job) this.#running.delete(job.threadId)
  }

  disconnect() {
    for (const job of this.#running.values()) {
      job.send('done', {
        error: 'Связь с Codex CLI прервалась. Проверь результат перед повторной отправкой.',
      })
      this.end(job)
    }
  }
}

module.exports = { Turns }
