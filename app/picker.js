const $ = (s) => document.querySelector(s)
const selected = new Set()
let state
function update() {
  $('#status').textContent = selected.size
    ? 'Выбрано · ' + selected.size
    : state.folder
      ? 'Текущая папка'
      : ''
  $('#accept').disabled = !state.folder && !selected.size
}
function button(parent, label, click) {
  const node = document.createElement('button')
  node.textContent = label
  node.onclick = click
  parent.append(node)
  return node
}
async function browse(target) {
  $('#accept').disabled = true
  $('#list').inert = true
  try {
    const next = await picker.browse(target)
    if (!next) return
    state = next
    $('strong').textContent = state.title
    $('input').value = state.dir
    $('#accept').textContent = state.folder ? 'Выбрать папку' : state.multiple ? 'Прикрепить' : 'Выбрать'
    if (!$('nav').childElementCount) {
      for (const [name, path] of Object.entries(state.shortcuts)) button($('nav'), name, () => browse(path))
    }
    selected.clear()
    const list = $('#list')
    list.replaceChildren()
    list.scrollTop = 0
    list.inert = false
    if (!state.entries.length)
      list.textContent = state.folder ? 'Нет вложенных папок' : 'Нет подходящих файлов'
    state.entries.forEach((f, i) => {
      const row = button(list, f.name, () => {
        if (f.folder) return browse(f.name)
        if (!state.multiple) {
          selected.clear()
          list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
        }
        if (selected.has(i)) selected.delete(i)
        else selected.add(i)
        row.setAttribute('aria-pressed', String(selected.has(i)))
        update()
      })
      if (f.folder) row.className = 'folder'
      else row.ondblclick = () => picker.choose(state.seq, [i])
    })
    update()
  } catch {
    $('#status').textContent = 'Папка недоступна. Введи другой путь.'
  }
}
$('header button').onclick = $('footer button').onclick = () => window.close()
document.onkeydown = (e) => {
  if (e.key === 'Escape') window.close()
}
$('form button').onclick = () => browse('..')
$('form').onsubmit = (e) => {
  e.preventDefault()
  browse($('input').value)
}
$('#accept').onclick = () => picker.choose(state.seq, [...selected])
browse()
