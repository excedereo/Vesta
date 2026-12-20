const { ipcRenderer } = require('electron')
window.addEventListener('DOMContentLoaded', () => {
  const key = new URLSearchParams(location.search).get('key')
  document.querySelector('kbd').textContent = key === 'Escape' ? 'Esc' : key
  document.querySelector('button').onclick = () => ipcRenderer.send('desktop-stop')
})
