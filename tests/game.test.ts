// 本物のサーバーに参加者・司会・大画面をつなぎ、ラウンドを通して確かめる。

import assert from 'node:assert/strict'
import type { AddressInfo } from 'node:net'
import { after, afterEach, before, test } from 'node:test'
import { io, type Socket } from 'socket.io-client'
import { createApp } from '../server/app.ts'
import type { HostState, RoomState, SelfState } from '../shared/protocol.ts'

// 演出の待ち時間は tests/show.test.ts で確かめる
const timings = { questionMs: 150, answeringMs: 1_500, likeGraceMs: 300, showScale: 0 }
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
  received: { event: string; data: any }[] = []
  token = ''
  constructor() {
    this.socket.onAny((event, data) => this.received.push({ event, data }))
    clients.push(this)
  }
  send(event: string, payload: unknown): Promise<any> {
    return this.socket.timeout(2000).emitWithAck(event, payload)
  }
  #latest(event: string) {
    return this.received.findLast((r) => r.event === event)?.data
  }
  get room(): RoomState {
    return this.#latest('room:state')
  }
  get self(): SelfState {
    return this.#latest('self:state')
  }
  get host(): HostState {
    return this.#latest('host:state')
  }
  get likes() {
    return this.#latest('like:total')
  }
  advance(action: string, step = this.room.step) {
    return this.send('host:advance', { step, action })
  }
}

async function until(condition: () => unknown, message: string) {
  const deadline = Date.now() + 4000
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`時間内に起きませんでした: ${message}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
const phase = (all: Client[], name: string) =>
  until(() => all.every((c) => c.room?.phase === name), `全員が ${name} になる`)

async function setup(count: number) {
  const created = await new Client().send('room:create', {})
  const host = new Client()
  const screen = new Client()
  host.token = created.token
  await host.send('room:join', { code: created.code, role: 'host', token: created.token })
  await screen.send('room:join', { code: created.code, role: 'screen' })
  const players: Client[] = []
  for (let i = 0; i < count; i++) {
    const player = new Client()
    player.token = (await player.send('room:join', { code: created.code, role: 'participant', name: `ひと${i}` })).token
    players.push(player)
  }
  const all = [host, screen, ...players]
  await until(() => all.every((c) => c.room?.participantCount === count) && players.every((p) => p.self), '参加の配信')
  await until(() => host.host?.participants.length === count, '司会への配信')
  return { code: created.code as string, host, screen, players, all }
}
const OK = { ok: true }

test('1ラウンドから総合結果、次のゲームまで通して遊べる', async () => {
  const { host, screen, players, all } = await setup(6)
  assert.deepEqual(await players[0]!.send('question:post', { text: '採用される質問' }), OK)
  assert.deepEqual(await players[1]!.send('question:post', { text: '採用されない質問' }), OK)
  await until(() => host.host.questions.filter((q) => !q.preset).length === 2, '投稿が司会に届く')
  const question = host.host.questions.find((q) => q.text === '採用される質問')!
  assert.equal(question.author, 'ひと0')
  assert.deepEqual(await host.send('host:start-round', { step: host.room.step, questionId: question.id }), OK)
  await phase(all, 'question')
  assert.ok(host.room.remainingMs! <= timings.questionMs)
  await phase(all, 'answering')
  const round = host.room.round!.id
  assert.deepEqual(host.room.slots, { total: 3, left: 3 })

  // 3枠に6人が同時に送る
  const outcomes = await Promise.all(players.map((p, i) => p.send('answer:submit', { round, text: `答え${i}` })))
  assert.equal(outcomes.filter((o) => o.outcome === 'accepted').length, 3)
  assert.equal(outcomes.filter((o) => o.outcome === 'full').length, 3)
  await phase(all, 'checking')
  await until(() => host.host.answers?.length === 3, '司会に回答が届く')
  const ai = players.filter((_, i) => outcomes[i].outcome === 'accepted')
  const humans = players.filter((_, i) => outcomes[i].outcome === 'full')
  assert.deepEqual(ai.map((p) => p.self.round?.side), ['ai', 'ai', 'ai'])
  assert.deepEqual(humans.map((p) => p.self.round?.side), ['human', 'human', 'human'])
  for (const c of [screen, ...humans]) assert.doesNotMatch(JSON.stringify(c.received), /答え/)

  const excluded = host.host.answers![0]!
  assert.deepEqual(await host.send('host:exclude', { answerId: excluded.id, excluded: true }), OK)
  assert.deepEqual(await host.advance('present'), OK)
  await phase(all, 'presenting')

  // 押してすぐ次へ進んでも、届きかけの分が数えられる
  const first = screen.room.presenting!.answerId
  for (const count of [3, 8]) assert.deepEqual(await humans[0]!.send('like:set', { answerId: first, count }), OK)
  await until(() => screen.likes?.total === 8 && humans[1]!.likes?.total === 8, '合計の配信')
  assert.deepEqual(await host.advance('next'), OK)
  assert.deepEqual(await humans[0]!.send('like:set', { answerId: first, count: 10 }), OK)
  await until(() => all.every((c) => c.room.presenting?.position === 2), '次の回答の配信')
  const second = screen.room.presenting!.answerId
  await humans[1]!.send('like:set', { answerId: second, count: 2 })

  // 結果が出るまで、書いた人が分かる情報はどこにも届いていない
  const ids = new Map(players.map((p) => [p, p.self.id]))
  for (const c of [host, screen]) {
    for (const { event, data } of c.received) {
      if (event === 'room:state' && data.phase !== 'lobby') assert.doesNotMatch(JSON.stringify(data), /ひと/)
      if (event === 'host:state') assert.doesNotMatch(JSON.stringify(data.answers ?? []), /ひと|author/)
    }
  }
  for (const c of players) {
    const others = players.filter((p) => p !== c)
    const text = JSON.stringify(c.received)
    for (const o of others) assert.ok(!text.includes(ids.get(o)!) && !text.includes(o.self.name))
  }

  assert.deepEqual(await host.advance('result'), OK)
  await phase(all, 'result')
  const result = screen.room.result!
  assert.deepEqual(result.map((r) => [r.likes, r.rank, r.points]), [
    [10, 1, 3],
    [2, 2, 2],
  ])
  assert.ok(result.every((r) => r.author))
  assert.ok(result.every((r) => r.id !== excluded.id))
  await until(() => host.host.answers?.every((a) => a.author), '結果では司会に名前が届く')
  const winner = players.find((p) => p.self.round?.answer?.id === result[0]!.id)!
  assert.equal(winner.self.score, 3)
  assert.equal(humans[0]!.self.round?.points, 1)
  assert.equal(humans[1]!.self.round?.points, 0)

  assert.deepEqual(await host.advance('end'), OK)
  await phase(all, 'final')
  await until(() => winner.self.rank === 1, '自分の順位')
  assert.equal(screen.room.ranking![0]!.name, winner.self.name)
  assert.deepEqual(await host.advance('restart'), OK)
  await phase(all, 'lobby')
  await until(() => players.every((p) => p.self.score === 0 && p.self.round === null), '得点のリセット')

  const secrets = [host.token, ...players.map((p) => p.token)]
  for (const c of all) {
    const text = JSON.stringify(c.received)
    for (const secret of secrets) assert.ok(!text.includes(secret), 'トークンは誰にも配信しない')
    if (c !== host) assert.doesNotMatch(text, /採用されない質問/)
  }
})

test('時間が切れると締め切られ、回答がなければ空の結果になる', async () => {
  const { host, players, all } = await setup(3)
  await host.send('host:start-round', { step: host.room.step, text: '自分で入力した質問' })
  await phase(all, 'answering')
  const round = host.room.round!.id
  await phase(all, 'checking')
  assert.deepEqual(await players[0]!.send('answer:submit', { round, text: '遅刻' }), { ok: true, outcome: 'closed' })
  assert.deepEqual(await host.advance('present'), OK)
  await phase(all, 'result')
  assert.deepEqual(host.room.result, [])
})

test('司会以外の進行と、同時に2回届いた進行を拒否する', async () => {
  const { host, screen, players, all } = await setup(4)
  const { step } = host.room
  const forbidden = { ok: false, error: 'forbidden' }
  for (const c of [screen, players[0]!, new Client()]) {
    assert.deepEqual(await c.send('host:start-round', { step, questionId: 'preset-1' }), forbidden)
    assert.deepEqual(await c.send('host:advance', { step, action: 'close' }), forbidden)
    assert.deepEqual(await c.send('host:exclude', { answerId: 'x', excluded: true }), forbidden)
    assert.deepEqual(await c.send('host:remove-question', { questionId: 'preset-1' }), forbidden)
  }
  for (const [event, payload] of [
    ['question:post', { text: 'a' }],
    ['answer:submit', { round: 1, text: 'a' }],
    ['like:set', { answerId: 'a', count: 1 }],
    ['side:set', { round: 1, side: 'human' }],
  ] as const) {
    for (const c of [host, screen]) assert.deepEqual(await c.send(event, payload), forbidden)
  }

  const start = () => host.send('host:start-round', { step, questionId: 'preset-1' })
  assert.deepEqual(await Promise.all([start(), start()]), [OK, { ok: false, error: 'stale' }])
  await phase(all, 'answering')
  const round = host.room.round!.id
  await Promise.all(players.slice(0, 2).map((p) => p.send('answer:submit', { round, text: 'a' })))
  await phase(all, 'checking')
  const present = host.room.step
  assert.deepEqual(await Promise.all([host.advance('present', present), host.advance('present', present)]), [
    OK,
    { ok: false, error: 'stale' },
  ])
  await phase(all, 'presenting')
  const next = host.room.step
  await Promise.all([host.advance('next', next), host.advance('next', next)])
  await until(() => host.room.presenting?.position === 2, '1つだけ進む')
})

test('発表中に再接続すると、押した数と自分の側が戻る', async () => {
  const { code, host, players, all } = await setup(4)
  await host.send('host:start-round', { step: host.room.step, questionId: 'preset-2' })
  await phase(all, 'answering')
  const round = host.room.round!.id
  await players[0]!.send('answer:submit', { round, text: 'わたしの答え' })
  await host.advance('close')
  await phase(all, 'checking')
  await host.advance('present')
  await phase(all, 'presenting')
  const { answerId } = host.room.presenting!
  await players[1]!.send('like:set', { answerId, count: 7 })

  const rejoin = async (player: Client) => {
    player.socket.close()
    const again = new Client()
    assert.equal((await again.send('room:join', { code, role: 'participant', token: player.token })).ok, true)
    await until(() => again.self && again.room, '復帰後の状態')
    return again
  }
  const human = await rejoin(players[1]!)
  assert.deepEqual(human.self.round?.likes, { answerId, count: 7 })
  assert.equal(human.room.presenting?.likes, 7)
  const ai = await rejoin(players[0]!)
  assert.deepEqual(ai.self.round?.answer, { id: answerId, text: 'わたしの答え', turn: 'now' })

  // 発表中に書いた本人を退出させても、最後まで進める
  assert.deepEqual(await host.send('host:kick', { participantId: ai.self.id }), OK)
  await host.advance('result')
  await phase([host, human], 'result')
  assert.deepEqual(host.room.result?.map((r) => [r.author, r.likes]), [[null, 7]])
})

test('同じ名前の参加と、ゲームの操作への不正な値を拒否する', async () => {
  const { code, host, players } = await setup(3)
  const same = await new Client().send('room:join', { code, role: 'participant', name: 'ひと０' })
  assert.deepEqual(same, { ok: false, error: 'name_taken' })
  const garbage = [null, 1, 'x', [], {}, { round: {}, text: [], step: {}, action: {}, answerId: {}, count: {}, side: 1 }]
  for (const payload of garbage) {
    for (const event of ['question:post', 'side:set', 'answer:submit', 'like:set']) {
      assert.equal((await players[0]!.send(event, payload)).ok, false, `${event} ${JSON.stringify(payload)}`)
    }
    for (const event of ['host:start-round', 'host:advance', 'host:exclude', 'host:remove-question']) {
      assert.equal((await host.send(event, payload)).ok, false, `${event} ${JSON.stringify(payload)}`)
    }
  }
  assert.equal(host.room.phase, 'lobby')
})
