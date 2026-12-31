// 本物のサーバーを空いているポートで起動し、socket.io-client と fetch で確かめる。

import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, afterEach, before, test } from 'node:test'
import { io, type Socket } from 'socket.io-client'
import { createApp } from '../server/app.ts'
import { RoomStore } from '../server/game/roomStore.ts'

const MAX_ROOMS = 20
const distDir = mkdtempSync(join(tmpdir(), 'oogiri-live-test-'))
let app: ReturnType<typeof createApp>
let url: string
let sockets: Client[] = []

interface Client {
  socket: Socket
  /** 届いたイベントを順番にすべて記録する */
  received: { event: string; data: any }[]
}

before(async () => {
  mkdirSync(join(distDir, 'assets'))
  writeFileSync(join(distDir, 'index.html'), '<p>画面</p>')
  writeFileSync(join(distDir, 'assets/app-abc.js'), '1')
  app = createApp({ distDir, store: new RoomStore(MAX_ROOMS) })
  await new Promise<void>((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
  url = `http://127.0.0.1:${(app.httpServer.address() as AddressInfo).port}`
})
afterEach(() => {
  for (const { socket } of sockets) socket.close()
  sockets = []
})
after(async () => {
  await app.close()
  rmSync(distDir, { recursive: true })
})

function connect(): Client {
  const socket = io(url, { transports: ['websocket'], reconnection: false, forceNew: true })
  const client: Client = { socket, received: [] }
  socket.onAny((event, data) => client.received.push({ event, data }))
  sockets.push(client)
  return client
}
const send = (client: Client, event: string, ...args: unknown[]): Promise<any> =>
  client.socket.timeout(2000).emitWithAck(event, ...args)

async function until(condition: () => unknown, message: string) {
  const deadline = Date.now() + 3000
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`時間内に起きませんでした: ${message}`)
    await new Promise((resolve) => setTimeout(resolve, 10))
  }
}
const latest = (client: Client, event: string) => client.received.findLast((r) => r.event === event)?.data
const endReason = (client: Client) => latest(client, 'session:end')

async function openRoom() {
  const created = await send(connect(), 'room:create', {})
  assert.equal(created.ok, true)
  const host = connect()
  assert.deepEqual(await send(host, 'room:join', { code: created.code, role: 'host', token: created.token }), { ok: true })
  return { code: created.code as string, hostToken: created.token as string, host }
}
async function enter(code: string, name: string) {
  const client = connect()
  const result = await send(client, 'room:join', { code, role: 'participant', name })
  return { ...client, result }
}

test('作成して参加すると、司会と大画面に名前が届く', async () => {
  const { code, host } = await openRoom()
  assert.match(code, /^[ACDEFGHJKMNPQRTUVWXY34679]{4}$/)
  const screen = connect()
  assert.deepEqual(await send(screen, 'room:join', { code, role: 'screen' }), { ok: true })
  const player = await enter(code.toLowerCase(), '  たろう ')
  assert.equal(player.result.ok, true)
  await until(() => latest(host, 'host:state')?.participants.length === 1, '司会への配信')
  await until(() => latest(screen, 'room:state')?.participants.length === 1, '大画面への配信')
  await until(() => latest(player, 'room:state')?.participantCount === 1, '参加者への配信')
  assert.equal(latest(host, 'host:state').participants[0].name, 'たろう')
  assert.equal(latest(screen, 'room:state').participants[0].name, 'たろう')
  assert.equal(latest(player, 'self:state').name, 'たろう')
  assert.equal(latest(player, 'room:state').participants, undefined)
  assert.equal(latest(player, 'host:state'), undefined)
})

test('50人が同時に入れて51人目は拒否され、配信はまとめられる', async () => {
  const { code, host } = await openRoom()
  const players = await Promise.all(Array.from({ length: 50 }, (_, i) => enter(code, `参加者${i}`)))
  assert.ok(players.every((p) => p.result.ok))
  assert.deepEqual((await enter(code, '51人目')).result, { ok: false, error: 'room_full' })
  await until(() => latest(host, 'host:state')?.participants.length === 50, '50人分の配信')
  assert.ok(host.received.filter((r) => r.event === 'host:state').length < 25, '1人ごとには配信しない')
})

test('名前を聞く前に、部屋があるかを確かめられる', async () => {
  const { code } = await openRoom()
  assert.deepEqual(await send(connect(), 'room:check', { code: ` ${code.toLowerCase()} ` }), { ok: true })
  for (const wrong of ['AAAA', '', null, {}]) {
    assert.deepEqual(await send(connect(), 'room:check', { code: wrong }), { ok: false, error: 'room_not_found' })
  }
})

test('同じトークンで復帰でき、古い接続は切り離される', async () => {
  const { code, host } = await openRoom()
  const first = await enter(code, 'たろう')
  const { token } = first.result
  await until(() => latest(first, 'self:state'), '自分の情報')

  const second = connect()
  assert.deepEqual(await send(second, 'room:join', { code, role: 'participant', token }), { ok: true, token })
  await until(() => endReason(first) === 'replaced' && first.socket.disconnected, '古い接続の切り離し')
  await until(() => latest(second, 'self:state'), '復帰後の自分の情報')
  assert.equal(latest(second, 'self:state').id, latest(first, 'self:state').id)
  await until(() => latest(host, 'host:state')?.participants.length === 1, '配信')
  assert.equal(latest(host, 'host:state').participants[0].connected, true)

  second.socket.close()
  await until(() => latest(host, 'host:state').participants[0]?.connected === false, '切断中の表示（枠は残る）')
  const third = connect()
  assert.equal((await send(third, 'room:join', { code, role: 'participant', token })).ok, true)
  await until(() => latest(host, 'host:state').participants[0]?.connected === true, '復帰の表示')
  assert.equal(latest(host, 'host:state').participants.length, 1)
})

test('司会も同じトークンで復帰でき、違うトークンは拒否される', async () => {
  const { code, hostToken, host } = await openRoom()
  for (const token of ['wrong', undefined]) {
    assert.deepEqual(await send(connect(), 'room:join', { code, role: 'host', token }), {
      ok: false,
      error: 'invalid_token',
    })
  }
  const player = await enter(code, 'たろう')
  assert.deepEqual(await send(connect(), 'room:join', { code, role: 'host', token: player.result.token }), {
    ok: false,
    error: 'invalid_token',
  })
  assert.equal(endReason(host), undefined)
  assert.equal((await send(connect(), 'room:join', { code, role: 'host', token: hostToken })).ok, true)
  await until(() => endReason(host) === 'replaced', '古い司会の切り離し')
})

test('退出させられた人は切断され、同じトークンでは戻れない', async () => {
  const { code, host } = await openRoom()
  const player = await enter(code, 'たろう')
  const other = await enter(code, 'じろう')
  await until(() => latest(host, 'host:state')?.participants.length === 2, '参加')
  await until(() => latest(player, 'self:state'), '自分の情報')
  const participantId = latest(player, 'self:state').id

  assert.deepEqual(await send(other, 'host:kick', { participantId }), { ok: false, error: 'forbidden' })
  assert.deepEqual(await send(host, 'host:kick', { participantId }), { ok: true })
  await until(() => endReason(player) === 'kicked' && player.socket.disconnected, '退出の知らせ')
  await until(() => latest(host, 'host:state').participants.length === 1, '一覧から消える')
  assert.deepEqual(
    await send(connect(), 'room:join', { code, role: 'participant', token: player.result.token }),
    { ok: false, error: 'kicked' },
  )
  assert.deepEqual(await send(host, 'host:kick', { participantId }), { ok: false, error: 'participant_not_found' })
})

test('不正な値を拒否し、サーバーは動き続ける', async () => {
  const { code, host } = await openRoom()
  const client = connect()
  const bad = { ok: false, error: 'invalid_request' }
  for (const payload of [null, 1, 'x', [], {}, { code }, { code, role: 'admin' }, { code: {}, role: 'screen' }]) {
    assert.deepEqual(await send(client, 'room:join', payload), bad, JSON.stringify(payload))
  }
  for (const token of [1, {}, null, 'x'.repeat(101)]) {
    assert.deepEqual(await send(client, 'room:join', { code, role: 'participant', name: 'a', token }), bad)
  }
  for (const name of [undefined, 1, {}, ' ', 'あ'.repeat(21)]) {
    assert.deepEqual(await send(client, 'room:join', { code, role: 'participant', name }), {
      ok: false,
      error: 'invalid_name',
    })
  }
  assert.deepEqual(await send(client, 'room:join', { code: 'AAAA', role: 'screen' }), {
    ok: false,
    error: 'room_not_found',
  })
  for (const participantId of [undefined, {}, 1]) assert.deepEqual(await send(host, 'host:kick', { participantId }), bad)
  // 引数や返事の受け口がなくても落ちない
  client.socket.emit('room:join')
  client.socket.emit('host:kick', 'x')
  client.socket.emit('room:create', null)
  client.socket.emit('unknown', {})
  // 大きすぎる値は接続ごと切られる
  client.socket.emit('room:join', { code, role: 'participant', name: 'x'.repeat(100_000) })
  await until(() => client.socket.disconnected, '大きすぎる値での切断')
  assert.equal((await enter(code, 'たろう')).result.ok, true)
})

test('他人のトークンは誰にも配信されない', async () => {
  const { code, hostToken, host } = await openRoom()
  const screen = connect()
  await send(screen, 'room:join', { code, role: 'screen' })
  const a = await enter(code, 'A')
  const b = await enter(code, 'B')
  await until(() => latest(host, 'host:state')?.participants.length === 2, '司会への配信')
  await until(() => latest(screen, 'room:state')?.participants.length === 2, '大画面への配信')
  await until(() => latest(b, 'room:state')?.participantCount === 2, '参加者への配信')
  for (const client of [host, screen, a, b]) {
    const text = JSON.stringify(client.received)
    for (const secret of [hostToken, a.result.token, b.result.token]) assert.ok(!text.includes(secret))
  }
})

test('部屋を作り直した知らせは、司会の画面が残っていない部屋にだけ届く', async () => {
  const { code, hostToken, host } = await openRoom()
  const player = await enter(code, 'はなこ')
  let moved = 0
  player.socket.on('room:moved', () => moved++)
  const next = connect()
  assert.equal((await send(next, 'room:move', { code, token: 'x' })).error, 'invalid_token')
  assert.deepEqual(await send(next, 'room:move', { code, token: hostToken }), { ok: true })
  await send(player, 'question:post', { text: '届いたか' })
  assert.equal(moved, 0)
  host.socket.disconnect()
  for (let i = 0; i < 50 && moved === 0; i++) {
    await send(next, 'room:move', { code, token: hostToken })
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.ok(moved > 0)
})

test('効果音は司会だけが変えられ、大画面と司会に届く', async () => {
  const { code, host } = await openRoom()
  const screen = connect()
  await send(screen, 'room:join', { code, role: 'screen' })
  const player = await enter(code, 'はなこ')
  assert.equal((await send(player, 'host:set-sound', { volume: 0 })).error, 'forbidden')
  assert.equal((await send(screen, 'host:set-sound', { volume: 0 })).error, 'forbidden')
  assert.equal((await send(player, 'screen:sound', { enabled: true })).error, 'forbidden')
  assert.deepEqual(await send(screen, 'screen:sound', { enabled: true }), { ok: true })
  assert.deepEqual(await send(host, 'host:set-sound', { muted: true, volume: 40 }), { ok: true })
  await until(() => latest(screen, 'room:state')?.sound.volume === 40, '大画面への反映')
  await until(() => latest(host, 'host:state')?.sound.audible === 1, '司会への反映')
  assert.deepEqual(latest(host, 'host:state').sound, { muted: true, volume: 40, screens: 1, audible: 1 })
  assert.equal(latest(host, 'room:state').step, 0)
  assert.ok(player.received.every((r) => r.data.sound === undefined))
})

test('1つの接続で作れる部屋は1つで、全体にも上限がある', async () => {
  const client = connect()
  assert.equal((await send(client, 'room:create', {})).ok, true)
  assert.equal((await send(client, 'room:create', {})).error, 'invalid_request')
  let result
  for (let i = 0; i < MAX_ROOMS; i++) {
    result = await send(connect(), 'room:create', {})
    if (!result.ok) break
  }
  assert.deepEqual(result, { ok: false, error: 'too_many_rooms' })
})

test('/healthz と画面の URL に直接アクセスできる', async () => {
  const health = await fetch(`${url}/healthz`)
  assert.equal(health.status, 200)
  assert.equal(await health.text(), 'ok')
  for (const path of ['/', '/admin?room=ACDE', '/projector?room=ACDE', '/player', '/player?room=ACDE']) {
    const res = await fetch(url + path)
    assert.equal(res.status, 200, path)
    assert.match(await res.text(), /画面/)
    assert.equal(res.headers.get('cache-control'), 'no-cache')
  }
  assert.match((await fetch(`${url}/assets/app-abc.js`)).headers.get('cache-control')!, /immutable/)
  assert.equal((await fetch(`${url}/assets/none.js`)).status, 404)
  assert.equal((await fetch(`${url}/%`)).status < 500, true)
  assert.equal((await fetch(url, { method: 'POST' })).status, 405)
})

test('動かしたまま再ビルドしても、新しい画面を開ける', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'oogiri-live-rebuild-'))
  const other = createApp({ distDir: join(dir, 'dist') })
  await new Promise<void>((resolve) => other.httpServer.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(other.httpServer.address() as AddressInfo).port}`
  const build = (name: string) => {
    rmSync(join(dir, 'dist'), { recursive: true, force: true })
    mkdirSync(join(dir, 'dist/assets'), { recursive: true })
    writeFileSync(join(dir, 'dist/index.html'), name)
    writeFileSync(join(dir, `dist/assets/${name}.js`), name)
  }
  try {
    assert.equal((await fetch(base)).status, 503)
    for (const name of ['first', 'second']) {
      build(name)
      assert.equal(await (await fetch(`${base}/player?room=ACDE`)).text(), name)
      const asset = await fetch(`${base}/assets/${name}.js`)
      assert.equal(await asset.text(), name)
      assert.match(asset.headers.get('cache-control')!, /immutable/)
    }
    assert.equal((await fetch(`${base}/assets/first.js`)).status, 404)
    assert.equal((await fetch(`${base}/..%2f..%2fetc/passwd.txt`)).status, 404)
  } finally {
    await other.close()
    rmSync(dir, { recursive: true })
  }
})
