// Imported groups keep their original identity even when renamed locally.
class ChatFolders {
  constructor({ names = {}, assignments = {} } = {}) {
    this.names = names
    this.assignments = assignments
    this.draft = ''
  }
  name(key) {
    if (Object.hasOwn(this.names, key)) return this.names[key]
    return key.startsWith('source:') ? key.slice(7) : ''
  }
  key(chat) {
    if (!chat) return ''
    return this.assignments[chat.id] ?? (chat.project ? 'source:' + chat.project : '')
  }
  list(chats) {
    const folders = new Map()
    const add = key => {
      const name = this.name(key)
      if (name) folders.set(key, name)
    }
    for (const key of Object.keys(this.names)) add(key)
    for (const chat of chats) if (chat.project) add('source:' + chat.project)
    return folders
  }
  save() {
    pref('chatFolders', { names: this.names, assignments: this.assignments })
  }
  assign(chatId, key) {
    if (key) this.names[key] = this.name(key)
    this.assignments[chatId] = key
    this.save()
  }
  remove(key) {
    // An empty override keeps the imported group hidden after a history refresh.
    if (key.startsWith('source:')) this.names[key] = ''
    else delete this.names[key]
    for (const [chatId, folder] of Object.entries(this.assignments)) {
      if (folder === key) this.assignments[chatId] = ''
    }
    if (this.draft === key) this.draft = ''
    this.save()
  }
}
