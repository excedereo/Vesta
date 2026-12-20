const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('picker', {
  browse: (target) => ipcRenderer.invoke('browse', target),
  choose: (seq, indices) => ipcRenderer.send('choose', seq, indices),
})
