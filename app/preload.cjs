const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('client', {
  call: (op, arg) => ipcRenderer.invoke('action', op, arg),
  on: (fn) => ipcRenderer.on('event', (_, type, data) => fn(type, data)),
})
