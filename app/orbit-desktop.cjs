const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { computerConfig, listen } = require('./desktop.cjs')

// Only the bundled Windows MCP server is exposed to Orbit.
async function desktop(controller, status) {
  const { signal } = controller
  signal.throwIfAborted()
  const config = computerConfig(true).mcp_servers.vesta_windows
  const stop = listen({ send: () => status('') }, config.env.VESTA_PIPE, () => controller.abort())
  const child = spawn(config.command, config.args, {
    env: { ...process.env, ...config.env }, windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  })
  let seq = 0, pending, closed = false
  function close() {
    if (closed) return
    closed = true
    signal.removeEventListener('abort', close)
    stop()
    child.kill()
    pending?.reject(Error('Управление компьютером прервано'))
  }
  signal.addEventListener('abort', close, { once: true })
  child.once('error', close)
  child.once('exit', close)
  child.stdin.on('error', close)
  createInterface({ input: child.stdout }).on('line', line => {
    try {
      const frame = JSON.parse(line)
      if (!pending || frame.id !== seq) return
      if (frame.error) pending.reject(Error('Ошибка MCP'))
      else pending.resolve(frame.result)
    } catch { close() }
  })
  async function rpc(method, params, notify = false) {
    if (closed) throw Error('Сервер MCP недоступен')
    const id = notify ? undefined : ++seq
    if (!notify) pending = Promise.withResolvers()
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
    if (notify) return
    const timeout = setTimeout(close, 25000)
    try { return await pending.promise } finally { clearTimeout(timeout); pending = null }
  }
  try {
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'Vesta Orbit', version: '1' } })
    await rpc('notifications/initialized', {}, true)
    const { tools } = await rpc('tools/list', {})
    const tool = tools.find(t => t.name === 'desktop')
    return {
      spec: { name: tool.name, description: tool.description, parameters: tool.inputSchema },
      async execute(args) {
        if (!tool.inputSchema.properties.action.enum.includes(args?.action))
          throw Error('Неизвестное действие с компьютером')
        const result = await rpc('tools/call', { name: tool.name, arguments: args })
        if (result.isError) throw Error('Действие с компьютером не выполнено')
        return result.content
      },
      close,
    }
  } catch (e) { close(); throw e }
}

module.exports = { desktop }
