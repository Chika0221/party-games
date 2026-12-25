// 大画面の演出が終わるまで、参加者と司会に答えを送らないことを、本物のサーバーで確かめる。

import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, afterEach, before, test } from 'node:test'
import { io, type Socket } from 'socket.io-client'
import { createApp } from '../server/app.ts'
import type { HostState, RoomState, SelfState } from '../shared/protocol.ts'
import { answerTimeline, revealTimeline } from '../shared/timeline.ts'

/** 演出の長さ。配信をまとめる間隔（0.1秒）より十分長く、待てる程度に短くする */
const showScale = 0.25
const timings = { questionMs: 100, answeringMs: 5_000, likeGraceMs: 100, showScale }
let app: ReturnType<typeof createApp>
let url: string
let clients: Client[] = []

before(async () => {
  app = createApp({ distDir: '/none', timings })
  await new Promise<void>((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(app.httpServer.address() as AddressInfo).port}`
})
afterEach(() => {
  for (const { socket } of clients) socket.close()
  clients = []
})
after(() => app.close())

class Client {
  socket: Socket = io(url, { transports: ['websocket'], reconnection: false, forceNew: true })
  received: { event: string; data: any; at: number }[] = []
  token = ''
  constructor() {
    this.socket.onAny((event, data) => this.received.push({ event, data, at: performance.now() }))
    clients.push(this)
  }
  send(event: string, payload: unknown): Promise<any> {
    return this.socket.timeout(2000).emitWithAck(event, payload)
  }
  latest(event: string) {
    return this.received.findLast((r) => r.event === event)?.data
  }
  get room(): RoomState {
    return this.latest('room:state')
  }
  get self(): SelfState {
    return this.latest('self:state')
  }
  get host(): HostState {
    return this.latest('host:state')
  }
  advance(action: string, step = this.room.step) {
    return this.send('host:advance', { step, action })
  }
  everything() {
    return JSON.stringify(this.received.map((r) => r.data))
  }
}

async function until(condition: () => unknown, message: string) {
  const deadline = Date.now() + 8000
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`時間内に起きませんでした: ${message}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
const OK = { ok: true }
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** 4人（AI側2人、人間側2人）で、1件目の発表が始まったところまで進める */
async function presenting(texts = ['ひみつの答えはいち', 'ひみつの答えはに']) {
  const { code, token } = await new Client().send('room:create', {})
  const host = new Client()
  const screen = new Client()
  await host.send('room:join', { code, role: 'host', token })
  await screen.send('room:join', { code, role: 'screen' })
  const players: Client[] = []
  for (let i = 0; i < 4; i++) {
    const player = new Client()
    player.token = (await player.send('room:join', { code, role: 'participant', name: `ひと${i}` })).token
    players.push(player)
  }
  await until(() => host.room?.participantCount === 4, '参加')
  assert.deepEqual(await host.send('host:start-round', { step: host.room.step, text: '質問' }), OK)
  await until(() => players.every((p) => p.room.phase === 'answering'), '回答の開始')
  const round = host.room.round!.id
  for (const [i, text] of texts.entries()) await players[i]!.send('answer:submit', { round, text })
  if (texts.length < 2) await host.advance('close')
  await until(() => host.room.phase === 'checking', '確認')
  assert.deepEqual(await host.advance('present'), OK)
  await until(() => [host, screen, ...players].every((c) => c.room.presenting), '発表の開始')
  return { code: code as string, host, screen, ai: players.slice(0, texts.length), humans: players.slice(texts.length), players }
}
const textsOf = (client: Client) =>
  client.received.filter((r) => r.event === 'room:state' && r.data.presenting?.text).map((r) => r.data.presenting.text as string)

test('大画面で出し終わるまで参加者に本文は届かず、終わると届く。「いいね」は途中でも押せる', async () => {
  const { host, screen, ai, humans, players } = await presenting()
  const { answerId, text } = screen.room.presenting!
  assert.equal(host.room.presenting!.text, text, '司会には最初から見せる')
  const startedAt = screen.received.find((r) => r.data.presenting)!.at
  for (const p of players) assert.deepEqual([p.room.presenting!.text, p.room.presenting!.answerId], [undefined, answerId])
  assert.ok(ai.some((p) => p.self.round?.answer?.text === text), '自分の回答は本人には見える')

  assert.deepEqual(await humans[0]!.send('like:set', { answerId, count: 3 }), OK)
  await until(() => humans[1]!.latest('like:total')?.total === 3, '途中の「いいね」の合計')
  assert.doesNotMatch(humans.map((p) => p.everything()).join(), /ひみつ/)

  await until(() => players.every((p) => p.room.presenting!.text), '出し終わって本文が届く')
  const arrivedAt = Math.min(...players.map((p) => p.received.find((r) => r.data.presenting?.text)!.at))
  assert.ok(arrivedAt - startedAt >= answerTimeline(text!).endMs * showScale - 30, '時間割より早く届かない')
  for (const p of humans) assert.deepEqual(new Set(textsOf(p)), new Set([text]), '次の回答は届いていない')
  assert.equal(screen.room.showElapsedMs, undefined)
  assert.equal(screen.room.step, host.room.step, '出し終わっても、司会の操作の番号は変わらない')
})

test('途中で次へ進むと、とばした回答の本文は後からも届かない', async () => {
  const { host, screen, humans } = await presenting()
  const first = screen.room.presenting!.text!
  assert.deepEqual(await host.advance('next'), OK)
  await until(() => screen.room.presenting!.position === 2, '次の回答')
  const second = screen.room.presenting!.text!
  await until(() => humans.every((p) => p.room.presenting!.text), '2件目の本文')
  // 1件目の時間割が終わる時刻を過ぎても、届くのは2件目だけ
  await sleep(answerTimeline(first).endMs * showScale)
  for (const p of humans) {
    assert.deepEqual(new Set(textsOf(p)), new Set([second]))
    assert.ok(!p.everything().includes(`"text":"${first}"`))
  }
})

test('途中で開いた画面には経過時間が届き、参加者が入り直しても本文は届かない', async () => {
  const { code, host, screen, humans } = await presenting(['長い回答です。'.repeat(14)])
  await sleep(300)
  const lateScreen = new Client()
  await lateScreen.send('room:join', { code, role: 'screen' })
  humans[0]!.socket.close()
  const again = new Client()
  await again.send('room:join', { code, role: 'participant', token: humans[0]!.token })
  const newcomer = new Client()
  await newcomer.send('room:join', { code, role: 'participant', name: '途中' })
  await until(() => [lateScreen, again, newcomer].every((c) => c.room), '途中参加の配信')
  assert.ok(lateScreen.room.showElapsedMs! >= 300)
  assert.equal(lateScreen.room.presenting!.text, screen.room.presenting!.text)
  assert.doesNotMatch(again.everything() + newcomer.everything(), /長い回答/)
  assert.equal(typeof again.room.showElapsedMs, 'number')

  // 出している途中に書いた本人を退出させても、残りの人には時間どおりに届く
  const author = host.host.participants.find((p) => p.name === 'ひと0')!
  assert.deepEqual(await host.send('host:kick', { participantId: author.id }), OK)
  await until(() => [again, newcomer].every((c) => c.room.presenting!.text), '出し終わりの配信')
  const afterEnd = new Client()
  await afterEnd.send('room:join', { code, role: 'screen' })
  await until(() => afterEnd.room, '終わったあとの接続')
  assert.equal(afterEnd.room.showElapsedMs, undefined)
  assert.ok(afterEnd.room.presenting!.text)
})

/** 1件目に「いいね」を入れて、結果発表が始まったところまで進める */
async function revealing() {
  const game = await presenting()
  const { host, screen, humans } = game
  const winner = screen.room.presenting!.answerId
  await humans[0]!.send('like:set', { answerId: winner, count: 5 })
  await host.advance('next')
  await until(() => host.room.presenting!.position === 2, '2件目')
  assert.deepEqual(await host.advance('result'), OK)
  await until(() => [host, screen, ...game.players].every((c) => c.room.phase === 'result'), '結果発表の開始')
  await until(() => host.host.answers === undefined, '司会への配信')
  return { ...game, winner }
}

test('結果は大画面にだけ先に届き、発表が終わると全員に届く', async () => {
  const { host, screen, humans, players, winner } = await revealing()
  assert.equal(screen.room.result![0]!.id, winner)
  const startedAt = performance.now()
  assert.equal(host.room.result, undefined)
  assert.deepEqual(host.host.participants.map((p) => p.score), [0, 0, 0, 0], '司会の一覧の合計点からも分からない')
  for (const p of players) {
    assert.equal(p.room.result, undefined)
    assert.deepEqual([p.self.score, p.self.round?.points], [0, null])
  }
  // 発表の途中では、次のラウンドにも総合結果にも進めない
  const wrong = { ok: false, error: 'wrong_phase' }
  assert.deepEqual(await host.advance('end'), wrong)
  assert.deepEqual(await host.send('host:start-round', { step: host.room.step, questionId: 'preset-1' }), wrong)

  await until(() => [host, ...players].every((c) => c.room.result), '発表の終わり')
  assert.ok(performance.now() - startedAt >= revealTimeline([1, null]).endMs * showScale - 250)
  await until(() => humans[0]!.self.round?.points === 1 && humans[0]!.self.score === 1, '自分の得点')
  await until(() => host.host.answers?.length === 2 && host.host.participants.some((p) => p.score === 3), '司会の得点と名前')
})

test('演出をとばすと、すぐに結果が届いて先へ進める。総合結果も同じ', async () => {
  const { host, screen, players } = await revealing()
  assert.deepEqual(await players[0]!.advance('skip'), { ok: false, error: 'forbidden' })
  const everyone = [host, screen, ...players]
  let from = performance.now()
  assert.deepEqual(await host.advance('skip'), OK)
  await until(() => everyone.every((c) => c.room.result && c.room.showElapsedMs === undefined), 'とばした結果')
  assert.ok(performance.now() - from < 500)
  assert.deepEqual(await host.advance('skip'), OK, '終わったあとに届いても失敗にしない')

  assert.deepEqual(await host.advance('end'), OK)
  await until(() => everyone.every((c) => c.room.phase === 'final'), '総合結果')
  assert.equal(screen.room.ranking!.length, 2)
  for (const c of [host, ...players]) assert.equal(c.room.ranking, undefined)
  await until(() => players.every((p) => p.self.rank === null), '順位はまだ届かない')
  assert.deepEqual(await host.advance('restart'), { ok: false, error: 'wrong_phase' })
  from = performance.now()
  assert.deepEqual(await host.advance('skip'), OK)
  await until(() => [host, ...players].every((c) => c.room.ranking) && players.every((p) => p.self.rank !== null), 'とばした総合結果')
  assert.ok(performance.now() - from < 500)
  assert.deepEqual(await host.advance('restart'), OK)
  await until(() => everyone.every((c) => c.room.phase === 'lobby'), '新しいゲーム')
})

test('発表の途中で「演出をとばす」は使えない', async () => {
  const { host } = await presenting()
  assert.deepEqual(await host.advance('skip'), { ok: false, error: 'wrong_phase' })
})

test('演出の途中でサーバーを止めると、演出のタイマーも止まる', async () => {
  const running = new Set<unknown>()
  const original = { setTimeout, clearTimeout }
  // 倍率を大きくした演出のタイマーだけが、100秒を超える
  globalThis.setTimeout = ((handler: () => void, ms?: number, ...args: []) => {
    const timer = original.setTimeout(handler, ms, ...args)
    if (ms !== undefined && ms > 100_000) running.add(timer)
    return timer
  }) as typeof setTimeout
  globalThis.clearTimeout = ((timer) => {
    running.delete(timer)
    original.clearTimeout(timer)
  }) as typeof clearTimeout
  const own = createApp({ distDir: '/none', timings: { ...timings, showScale: 100 } })
  const previous = url
  try {
    await new Promise<void>((resolve) => own.httpServer.listen(0, '127.0.0.1', resolve))
    url = `http://127.0.0.1:${(own.httpServer.address() as AddressInfo).port}`
    const { host } = await presenting()
    assert.equal(running.size, 1)
    await host.advance('next')
    assert.equal(running.size, 1, '前の回答のタイマーは残らない')
  } finally {
    url = previous
    await own.close()
    Object.assign(globalThis, original)
  }
  assert.equal(running.size, 0)
})
