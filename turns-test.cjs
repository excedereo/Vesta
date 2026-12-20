const { test } = require('node:test')
const assert = require('node:assert/strict')
const { Turns } = require('./app/turns.cjs')

test('interleaved turns route to independent streams before and after the start response', () => {
  const events = []
  const turns = new Turns((channel, message) => events.push([channel, message]))
  const first = turns.start('a', 'one')
  const second = turns.start('b', 'two')
  const early = turns.event({ threadId: 'b', turn: { id: 'B' } })
  turns.ready(early, 'B')
  turns.ready(second, 'B')
  turns.event({ threadId: 'a', turnId: 'A' }).send('delta', 'hello')
  turns.ready(first, 'A')
  assert.equal(turns.event({ threadId: 'other', turnId: 'A' }), undefined)
  assert.equal(turns.event({ threadId: 'b', turnId: 'A' }), undefined)
  assert.equal(turns.event({ threadId: 'a', turn: { id: 'B' } }), undefined)
  assert.deepEqual(events, [
    ['thread', { threadId: 'b', runId: 'two', type: 'turnReady', data: 'B' }],
    ['thread', { threadId: 'a', runId: 'one', type: 'delta', data: 'hello' }],
    ['thread', { threadId: 'a', runId: 'one', type: 'turnReady', data: 'A' }],
  ])
  assert.equal(turns.size, 2)
  assert.throws(() => turns.start('a', 'another'))
  assert.throws(() => turns.target({ threadId: 'a', expectedTurnId: 'B' }))
  assert.deepEqual(turns.target({ threadId: 'a', expectedTurnId: 'A' }), { threadId: 'a', turnId: 'A' })
})

test('old completions and stop requests cannot end a newer turn in the same chat', () => {
  const events = []
  const turns = new Turns((_, event) => events.push(event))
  const old = turns.start('a', 'first')
  turns.ready(old, 'before')
  turns.end(old)
  const next = turns.start('a', 'second')
  turns.ready(next, 'after')
  turns.end(old)
  old.send('done')
  assert.equal(events.length, 2)
  assert.equal(turns.event({ threadId: 'a', turn: { id: 'before' } }), undefined)
  assert.throws(() => turns.target({ threadId: 'a', expectedTurnId: 'before' }))
  assert.ok(turns.has('a'))
})

test('a disconnect finishes all pending turns exactly once', () => {
  const failures = []
  const turns = new Turns((_, event) => failures.push(event))
  const starting = turns.start('a', '1')
  turns.start('b', '2')
  turns.disconnect()
  turns.disconnect()
  turns.ready(starting, 'late')
  assert.equal(turns.size, 0)
  assert.deepEqual(
    failures.map((e) => [e.threadId, e.type]),
    [
      ['a', 'done'],
      ['b', 'done'],
    ],
  )
  assert.ok(failures.every((e) => e.data.error))
})
