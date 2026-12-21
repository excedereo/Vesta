const { contextBridge, ipcRenderer, webUtils } = require('electron')
contextBridge.exposeInMainWorld('client', {
  initialMode: process.argv.find(arg => arg.startsWith('--vesta-mode='))?.split('=')[1],
  call: (op, arg) => ipcRenderer.invoke('action', op, arg),
  attachFile: async (file) => {
    const path = webUtils.getPathForFile(file)
    if (path) return ipcRenderer.invoke('attach-file', { path })
    if (file.size > 20 * 1024 * 1024) throw Error('Для файлов больше 20 МБ выбери оригинал через «+»')
    return ipcRenderer.invoke('attach-file', {
      name: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    })
  },
  on: (fn) => ipcRenderer.on('event', (_, type, data) => fn(type, data)),
})
