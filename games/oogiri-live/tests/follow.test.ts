import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ASK_MS, createFollower, decide, GIVE_UP_MS, SLOW_ASK_MS, type Answer, type Place } from '../client/src/lib/follow.ts'

const at = { game: 'beta', room: 'AAAA' }
const answer = (more: Partial<Answer> = {}): Answer => ({ known: true, ended: false, next: null, ...more })
const online = { online: true, gone: false, moved: false }

test('一時的に切れただけなら移らず、終わったか部屋がなくなったら移る', () => {
  const offline = { ...online, online: false }
  assert.deepEqual(decide(offline, answer({ next: at })), { go: null, waiting: false, askAfter: ASK_MS })
  assert.deepEqual(decide(offline, answer({ ended: true })), { go: null, waiting: true, askAfter: ASK_MS })
  assert.deepEqual(decide(offline, answer({ ended: true, next: at })).go, at)
  assert.deepEqual(decide({ ...online, gone: true }, answer({ next: at })).go, at)
  assert.deepEqual(decide({ ...online, gone: true }, answer()), { go: null, waiting: true, askAfter: ASK_MS })
  assert.deepEqual(decide({ ...online, moved: true }, answer({ next: at })).go, at)
})

test('つなぎ直したあとは、ゲームが終わっていたときだけ、間を空けて聞く', () => {
  assert.equal(decide(online, answer()).askAfter, null)
  assert.deepEqual(decide(online, answer({ ended: true })), { go: null, waiting: false, askAfter: SLOW_ASK_MS })
  assert.deepEqual(decide(online, answer({ ended: true, next: at })).go, at)
})

test('知らない部屋では聞くのをやめ、おかしな移り先には移らない', () => {
  assert.deepEqual(decide({ ...online, gone: true }, answer({ known: false })), { go: null, waiting: false, askAfter: null })
  for (const next of [{ game: '/evil.example', room: 'AAAA' }, { game: 'beta', room: 'A&b=' }, { game: 'beta' }, 'beta', {}]) {
    assert.equal(decide({ ...online, gone: true }, answer({ next: next as Place })).go, null)
  }
})

test('つながっている間は聞かず、切れたら聞き、見つかったら1回だけ移る', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  const settle = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); }
  let hidden = false
  let reply: Answer | null = answer({ ended: true })
  let asked = 0
  const went: Place[] = []
  const shown: boolean[] = []
  const follower = createFollower({
    ask: async () => { asked++; if (!reply) throw new Error('offline'); return reply; },
    go: (place) => went.push(place), onWaiting: (waiting) => shown.push(waiting), isHidden: () => hidden,
  })
  follower.online()
  follower.wake()
  await settle()
  assert.equal(asked, 0)
  follower.offline()
  follower.offline()
  await settle()
  assert.deepEqual([asked, shown.at(-1)], [1, true])
  // 通信できない間も、聞き続ける。
  reply = null
  t.mock.timers.tick(ASK_MS)
  await settle()
  assert.equal(asked, 2)
  // 裏にある間は聞かず、戻ったらすぐ聞く。
  hidden = true
  t.mock.timers.tick(ASK_MS * 5)
  await settle()
  assert.equal(asked, 2)
  hidden = false
  reply = answer({ ended: true, next: at })
  follower.wake()
  await settle()
  assert.deepEqual([asked, went], [3, [at]])
  follower.wake()
  t.mock.timers.tick(ASK_MS)
  await settle()
  assert.deepEqual([asked, went.length], [3, 1])
})

test('いつまでも聞き続けない', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  let asked = 0
  let waiting: boolean | null = null
  const follower = createFollower({
    ask: async () => { asked++; return answer({ ended: true }); },
    go: () => {}, onWaiting: (value) => { waiting = value; }, isHidden: () => false,
  })
  follower.gone()
  const run = async (ms: number) => {
    for (let passed = 0; passed < ms; passed += ASK_MS) {
      for (let i = 0; i < 10; i++) await Promise.resolve()
      t.mock.timers.tick(ASK_MS)
    }
  }
  await run(GIVE_UP_MS + ASK_MS)
  const total = asked
  assert.equal(waiting, false)
  await run(ASK_MS * 10)
  assert.equal(asked, total)
})
