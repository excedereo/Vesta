const actions = new Map([
  ['сделай', 'Сделать'], ['создай', 'Создать'], ['добавь', 'Добавить'],
  ['исправь', 'Исправить'], ['пофикси', 'Исправить'], ['почини', 'Исправить'],
  ['проверь', 'Проверить'], ['обнови', 'Обновить'], ['переделай', 'Переделать'],
  ['напиши', 'Написать'], ['объясни', 'Объяснить'], ['помоги', 'Помочь'],
  ['найди', 'Найти'], ['подбери', 'Подобрать'], ['сравни', 'Сравнить'],
  ['нарисуй', 'Нарисовать'], ['сгенерируй', 'Создать'], ['собери', 'Собрать'],
  ['подготовь', 'Подготовить'], ['разбери', 'Разобрать'], ['придумай', 'Придумать'],
  ['переведи', 'Перевести'], ['реализуй', 'Реализовать'], ['настрой', 'Настроить'],
  ['сделаем', 'Сделать'], ['создадим', 'Создать'], ['добавим', 'Добавить'],
  ['проверим', 'Проверить'], ['обновим', 'Обновить'], ['поправь', 'Исправить'],
])

function linkName(url) {
  try {
    const { hostname, pathname } = new URL(url)
    if (hostname === 'github.com') return pathname.split('/')[2] || hostname
    return hostname.replace(/^www\./, '')
  } catch { return '' }
}

const greetings = /^(?:(?:привет(?:ик)?|ку|здарова|здорова|здорово|хай|йо|салют|здравствуй(?:те)?|добрый (?:день|вечер)|доброе утро|hi|hello|hey)(?=$|[\s\p{P}\p{S}])[\s\p{P}\p{S}]*)+/iu

function isGreeting(text) {
  const prompt = text?.trim()
  return !!prompt && !prompt.replace(greetings, '')
}

// Prefer a short topic from the answer when the question only refers to an example.
function subjectFromReply(topic, reply) {
  const excerpt = reply.slice(0, 1000)
  const phrase = excerpt.match(/(?:^#{1,4} +|\*\*)([\p{L}\d][\p{L}\d .+#/–-]{2,44})(?:\*\*|$)/mu)?.[1]?.trim()
  if (!phrase || /^(да|нет|важно|конечно|итог|ответ|шаг \d+|вариант \d+)$/i.test(phrase)) return
  if (/^(?:шаришь|как называется|что это|что за|какой это|что на фото)/i.test(topic))
    return /стил/i.test(topic) ? 'Стиль · ' + phrase : phrase
  const words = topic.toLowerCase().split(/[^\p{L}\d]+/u)
  if (topic.length > 48 && phrase.split(' ').some(w => w.length >= 5 && words.includes(w.toLowerCase())))
    return phrase
}

function topicLabel(topic, reply) {
  if (/^(?:переведи|перевести|перевод)\s+/i.test(topic) && /(?:песн[ияю]|припев|куплет)/i.test(reply))
    return 'Перевод песни'
  const cost = /^(?:сколько|скок|во сколько) (?:будет стоить|стоит|обойдётся|обойдется)\s+(.+)/i.exec(topic)
  if (cost) {
    const model = reply.match(/\b(?:Claude|GPT|Gemini|Llama|DeepSeek)[ -](?:[a-z]+[ -])?\d+(?:\.\d+)*/i)
    if (model) return 'Стоимость запроса · ' + model[0]
    return 'Стоимость · ' + cost[1]
  }
  const compare = /^(?:как понять,? |как узнать,? )?(.+?) ли (?:у меня|это) или (.+)$/i.exec(topic)
  if (compare) return compare[1] + ' или ' + compare[2]
  const label = subjectFromReply(topic, reply)
  if (label) return label
  return topic
    .replace(/^(?:шаришь за|знаешь про|расскажи (?:мне )?про)\s+(?:вот такой |такой )?/i, '')
    .replace(/^(озвучк|настройк|проверк|разработк|установк|подготовк|доработк)у\s+/i, '$1а ')
    .replace(/^как (?:мне )?(?:можно )?(?=\S+ть\s)/i, '')
    .replace(/^переведи текст(?=,|$)/i, 'Перевод текста')
}

function chatTitle(preview = '', reply = '') {
  const prompt = (preview || '').split(/^## My request(?: for Codex)?:/im).pop().slice(0, 4096)
  if (isGreeting(prompt)) return 'Приветствие'
  const attachment = preview?.match(/^## (.+\.\w{1,12}):[ \t]*$/m)?.[1]
  const lines = prompt.split(/\r?\n/).map(line => line.trim().replace(/^[#>*\s-]+/, ''))
    .filter(line => line && !/^(?:ты|я|user|assistant|привет|здравствуй(?:те)?)[!.,: ]*$/i.test(line))
  const first = (lines.length > 1 && lines.find(line => actions.has(line.split(/\s/, 1)[0].toLowerCase()))) ||
    lines.find(line => !/^(?:["']?[a-z]:[\\/]|https?:\/\/|!\[|\x60{3})/i.test(line))
  const clean = (first || lines[0] || attachment || prompt.trim() || 'Новый чат')
    .replace(/!?\[([^\]]*)\]\([^\n)]*\)/g, '$1')
    .replace(/https?:\/\/[^\s)>\]]+/gi, linkName)
    .replace(/^["']?[a-z]:[\\/](?:.*[\\/])?([^\\/]+?)["']?$/i, '$1')
    .replace(/\*\*|~~|\x60|&#x20;|&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ').trim()
  const topic = clean.replace(greetings, '')
    .replace(/^(?:(?:слушай|кстати|короче|теперь|пожалуйста|давай|можешь|сможешь|можно ли|мне нужно|мне надо|нужно|надо|я хочу|хочу|помоги мне|please|can you|could you)[,!: ]+)+/i, '')
  const subject = topicLabel(topic, reply.slice(0, 1000))
    .replace(/^(?:мне|нам)\s+(?:нуж(?:ен|на|но|ны)\s+)?/i, '')
    .replace(/^помоги\s+(?:мне\s+)?(?=\S+ть\s)/i, '')
    .replace(/,?\s+пожалуйста(?=[, ]|$),?/i, '')
    .split(/(?:[.!?]\s+|,?\s+(?:важно|чтобы|потому что|а ещё|котор(?:ый|ая|ые|ое)|но)\s+)/i)[0]
    .replace(/[.,!?:;…]+$/, '').trim()
  const words = (subject || clean || attachment || 'Новый чат').split(' ')
  words[0] = actions.get(words[0].toLowerCase()) || words[0].replace(/^./u, c => c.toUpperCase())
  const short = words.slice(0, 8)
  while (short.length > 1 && short.join(' ').length > 48) short.pop()
  let title = short.join(' ')
  if (short.length < words.length)
    title = title.replace(/(?:\s+(?:и|или|с|из|на|для|в|к|у|по|от|а|что|как|the|of|to|a|for|and|[-—·]))+$/i, '')
  return title.length > 48 ? Array.from(title).slice(0, 47).join('') + '…' : title
}

function checkedTitle(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 120 || /[\x00-\x1f]/.test(value))
    throw Error('Введи название от 1 до 120 символов')
  return value.trim()
}

module.exports = { chatTitle, checkedTitle, isGreeting }
