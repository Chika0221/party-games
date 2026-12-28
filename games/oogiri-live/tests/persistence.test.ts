import assert from 'node:assert/strict'
import { chmod, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, test } from 'node:test'
import { io, type Socket } from 'socket.io-client'
import type { HostAction, HostState, RoomState, SelfState } from '../shared/protocol.ts'
import { createApp } from '../server/app.ts'
import { addParticipant, createRoom, kickParticipant, resumeParticipant, type Room } from '../server/game/room.ts'
import { ROOM_TTL_MS, RoomStore } from '../server/game/roomStore.ts'
import {
  advanceByClock,
  advanceByHost,
  DEFAULT_TIMINGS,
  nextClockAt,
  resumeClock,
  setLikes,
  setSide,
  startRound,
  submitAnswer,
  type Timings,
} from '../server/game/round.ts'
import { createFileStore, dataDirOf, parseRooms, serializeRooms } from '../server/persistence.ts'

let dir: string
let logs: string[]
const openStore = () => createFileStore({ dir, delayMs: 5, log: (message) => logs.push(message) })

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'oogiri-live-data-'))
  logs = []
})
afterEach(() => rm(dir, { recursive: true, force: true }))

/** 保存されるのと同じ形。接続に関する値だけを空にする */
function offline(room: Room): Room {
  return {
    ...room,
    participants: new Map([...room.participants].map(([id, p]) => [id, { ...p, connectionId: null }])),
    hostConnectionId: null,
    screenConnectionIds: new Set(),
    audibleScreenIds: new Set(),
  }
}

const restore = (room: Room) => parseRooms(serializeRooms([room]))[0]!

function makeRoom(count = 4): Room {
  const room = createRoom({ code: 'ACDE', hostToken: 'SECRET-host', now: 0 })
  room.hostConnectionId = 'conn-host'
  room.screenConnectionIds.add('conn-screen')
  room.audibleScreenIds.add('conn-screen')
  for (let i = 0; i < count; i++) {
    addParticipant(room, { id: `p${i}`, token: `SECRET-${i}`, name: `参加者${i}`, connectionId: `conn-${i}` })
  }
  return room
}

/** 質問を出し、10秒たって回答が始まったところまで進める */
function startAnswering(room: Room) {
  startRound(room, { step: room.step, text: '質問', now: 0 }, DEFAULT_TIMINGS)
  advanceByClock(room, 10_000, DEFAULT_TIMINGS)
  assert.equal(room.phase, 'answering')
}
const answer = (room: Room, player: number, now: number) =>
  submitAnswer(room, room.participants.get(`p${player}`)!, { id: `a${player}`, round: 1, text: `SECRET回答${player}`, now })
const host = (room: Room, action: HostAction, now: number) =>
  assert.deepEqual(advanceByHost(room, { step: room.step, action, now, random: () => 0 }, DEFAULT_TIMINGS), { ok: true })

test('どの段階でも、保存して戻すと、接続のほかは元と同じ', () => {
  const room = makeRoom()
  kickParticipant(room, 'p3')
  addParticipant(room, { id: 'p4', token: 'SECRET-4', name: 'あとから', connectionId: 'conn-4' })
  const same = (phase: string) => {
    assert.equal(room.phase, phase)
    const text = serializeRooms([room])
    assert.doesNotMatch(text, /conn-/)
    assert.deepEqual(parseRooms(text), [offline(room)])
  }
  same('lobby')
  assert.deepEqual(resumeParticipant(restore(room), 'SECRET-3', 'c'), { ok: false, error: 'kicked' })
  startRound(room, { step: 0, text: '質問', now: 0 }, DEFAULT_TIMINGS)
  same('question')
  advanceByClock(room, 10_000, DEFAULT_TIMINGS)
  answer(room, 0, 11_000)
  setSide(room, room.participants.get('p2')!, { round: 1, side: 'human' })
  same('answering')
  answer(room, 1, 12_000)
  same('checking')
  host(room, 'present', 20_000)
  setLikes(room, room.participants.get('p2')!, { answerId: room.round!.presented[0]!.id, count: 3, now: 21_000 })
  same('presenting')
  host(room, 'next', 30_000)
  host(room, 'result', 40_000)
  same('presenting')
  advanceByClock(room, 41_000, DEFAULT_TIMINGS)
  same('result')
  host(room, 'skip', 42_000)
  host(room, 'end', 43_000)
  same('final')
})

test('復元したあとの「いいね」も集計に入る', () => {
  const before = makeRoom()
  startAnswering(before)
  answer(before, 0, 11_000)
  host(before, 'close', 12_000)
  host(before, 'present', 13_000)
  const room = restore(before)
  assert.deepEqual(setLikes(room, room.participants.get('p2')!, { answerId: 'a0', count: 5, now: 14_000 }), { ok: true })
  host(room, 'result', 15_000)
  advanceByClock(room, 16_000, DEFAULT_TIMINGS)
  assert.equal(room.round?.score?.answers[0]?.likes, 5)
  assert.equal(room.participants.get('p0')?.score, 3)
})

test('回答中に止まって締め切りを過ぎても、つなぎ直す時間をおいてから締め切る', () => {
  const before = makeRoom()
  startAnswering(before)
  const room = restore(before)
  resumeClock(room, 100_000, DEFAULT_TIMINGS)
  assert.equal(nextClockAt(room), 105_000)
  assert.deepEqual(answer(room, 0, 104_000), { ok: true, outcome: 'accepted' })
  assert.equal(advanceByClock(room, 105_000, DEFAULT_TIMINGS), true)
  assert.equal(room.phase, 'checking')

  const early = restore(before)
  resumeClock(early, 20_000, DEFAULT_TIMINGS)
  assert.equal(early.endsAt, 70_000, '残っている時間は変えない')
})

test('質問の表示中に止まっても、戻ってくる人数で枠を決める', () => {
  const before = makeRoom(6)
  startRound(before, { step: 0, text: '質問', now: 0 }, DEFAULT_TIMINGS)
  const room = restore(before)
  resumeClock(room, 60_000, DEFAULT_TIMINGS)
  advanceByClock(room, 60_000, DEFAULT_TIMINGS)
  assert.equal(room.phase, 'question', '演出だけが終わる')
  advanceByClock(room, 65_000, DEFAULT_TIMINGS)
  assert.equal(room.phase, 'answering')
  assert.equal(room.round?.slots, 3)
  assert.equal(room.endsAt, 125_000)
})

test('保存先は、ハブから動かすときだけゲーム名で分ける', () => {
  assert.equal(dataDirOf({}, '/game/data'), '/game/data')
  assert.equal(dataDirOf({ DATA_DIR: '', BASE_PATH: '/oogiri-live' }, '/game/data'), '/game/data')
  assert.equal(dataDirOf({ DATA_DIR: '/var/data' }, '/game/data'), '/var/data')
  assert.equal(dataDirOf({ DATA_DIR: '/var/data', BASE_PATH: '/oogiri-live' }, '/game/data'), '/var/data/oogiri-live')
})

test('続けて保存しても最新が残り、本人だけが読める', async () => {
  const store = openStore()
  assert.deepEqual(await store.load(), [])
  const room = makeRoom()
  await writeFile(join(dir, 'rooms.json.tmp'), '書きかけ', { mode: 0o644 })
  for (let i = 1; i <= 20; i++) {
    room.participants.get('p0')!.score = i
    store.save(() => [room])
    if (i % 5 === 0) await new Promise((resolve) => setTimeout(resolve, 4))
  }
  await store.flush()
  assert.equal((await openStore().load())[0]?.participants.get('p0')?.score, 20)
  assert.equal((await stat(join(dir, 'rooms.json'))).mode & 0o777, 0o600)
  assert.deepEqual(await readdir(dir), ['rooms.json'])

  const nested = createFileStore({ dir: join(dir, 'new'), log: (message) => logs.push(message) })
  nested.save(() => [room])
  await nested.flush()
  assert.equal((await stat(join(dir, 'new'))).mode & 0o777, 0o700)
  assert.deepEqual(logs, [])
})

test('壊れたファイルは別名で残し、空で始める。中身はログに出さない', async () => {
  const good = JSON.parse(serializeRooms([makeRoom()]))
  const [room] = good.rooms
  const broken = [
    'SECRET{',
    'null',
    JSON.stringify({ ...good, version: 99 }),
    JSON.stringify({ ...good, rooms: [{ ...room, phase: 'answering' }] }),
    JSON.stringify({ ...good, rooms: [{ ...room, participants: [null] }] }),
    JSON.stringify({ ...good, rooms: [{ ...room, sound: { muted: false, volume: 101 } }] }),
  ]
  for (const text of broken) {
    await writeFile(join(dir, 'rooms.json'), text)
    assert.deepEqual(await openStore().load(), [])
    const [kept, ...rest] = await readdir(dir)
    assert.match(kept!, /^rooms\.broken-\d+\.json$/)
    assert.deepEqual(rest, [])
    assert.equal(await readFile(join(dir, kept!), 'utf8'), text)
    await rm(join(dir, kept!))
  }
  assert.equal(logs.length, broken.length)
  assert.doesNotMatch(logs.join(), /SECRET/)
})

test('書き込めなくても例外を出さず、直ったら保存する', { skip: process.getuid?.() === 0 }, async () => {
  const store = openStore()
  const room = makeRoom()
  await chmod(dir, 0o500)
  store.save(() => [room])
  await store.flush()
  assert.equal(logs.length, 1)
  assert.doesNotMatch(logs[0]!, /SECRET/)
  await chmod(dir, 0o700)
  await store.flush()
  assert.equal((await openStore().load()).length, 1)
})

// 本物のサーバーを止めて、起動し直す

interface Client {
  socket: Socket
  room?: RoomState
  self?: SelfState
  host?: HostState
}

async function boot(timings: Partial<Timings>) {
  const files = openStore()
  const app = createApp({
    distDir: dir,
    timings,
    store: new RoomStore(undefined, await files.load()),
    onChange: files.save,
  })
  await new Promise<void>((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(app.httpServer.address() as AddressInfo).port}`
  const clients: Client[] = []
  return {
    connect(): Client {
      const client: Client = { socket: io(url, { transports: ['websocket'], reconnection: false, forceNew: true }) }
      client.socket.on('room:state', (state) => (client.room = state))
      client.socket.on('self:state', (state) => (client.self = state))
      client.socket.on('host:state', (state) => (client.host = state))
      clients.push(client)
      return client
    },
    async stop() {
      await app.close()
      await files.flush()
      for (const { socket } of clients) socket.close()
    },
  }
}
const send = (client: Client, event: string, payload: object): Promise<any> =>
  client.socket.timeout(2000).emitWithAck(event, payload)

async function until(condition: () => unknown, message: string) {
  const deadline = Date.now() + 3000
  while (!condition()) {
    if (Date.now() > deadline) assert.fail(`時間内に起きませんでした: ${message}`)
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

test('回答中と演出中に再起動しても、同じトークンで続きから遊べる', async () => {
  const timings = { questionMs: 20, answeringMs: 500, likeGraceMs: 10, resumeGraceMs: 400 }
  let server = await boot({ ...timings, answeringMs: 60_000 })
  const { code, token } = await send(server.connect(), 'room:create', {})
  let host = server.connect()
  let a = server.connect()
  let b = server.connect()
  await send(host, 'room:join', { code, role: 'host', token })
  const { token: tokenA } = await send(a, 'room:join', { code, role: 'participant', name: 'A' })
  const { token: tokenB } = await send(b, 'room:join', { code, role: 'participant', name: 'B' })
  const rejoin = async () => {
    host = server.connect()
    a = server.connect()
    b = server.connect()
    assert.equal((await send(host, 'room:join', { code, role: 'host', token: tokenA })).error, 'invalid_token')
    assert.equal((await send(host, 'room:join', { code, role: 'host', token })).ok, true)
    assert.equal((await send(a, 'room:join', { code, role: 'participant', token: tokenA })).ok, true)
    assert.equal((await send(b, 'room:join', { code, role: 'participant', token: tokenB })).ok, true)
    await until(() => host.host && a.self && b.self && a.room, '復帰後の配信')
  }

  assert.equal((await send(host, 'host:start-round', { step: 0, text: '質問' })).ok, true)
  await until(() => a.room?.phase === 'answering', '回答の開始')
  await server.stop()

  server = await boot(timings)
  await rejoin()
  assert.equal(a.room?.phase, 'answering')
  assert.deepEqual(await send(a, 'answer:submit', { round: 1, text: '回答' }), { ok: true, outcome: 'accepted' })
  await until(() => host.room?.phase === 'checking', '締め切り')
  assert.equal((await send(host, 'host:advance', { step: host.room!.step, action: 'present' })).ok, true)
  await until(() => b.room?.presenting, '発表')
  const { answerId } = b.room!.presenting!
  assert.equal(b.room!.presenting!.text, undefined)
  assert.equal((await send(b, 'like:set', { answerId, count: 4 })).ok, true)
  await server.stop()

  // 発表の演出の途中で止まった
  server = await boot(timings)
  await rejoin()
  assert.equal(b.self?.round?.likes?.count, 4)
  await until(() => b.room?.presenting?.text === '回答', '演出が終わると本文が届く')
  assert.equal((await send(host, 'host:advance', { step: host.room!.step, action: 'result' })).ok, true)
  await until(() => host.room?.phase === 'result', '結果')
  await server.stop()

  // 結果発表の演出の途中で止まった
  server = await boot(timings)
  await rejoin()
  assert.equal(host.room?.phase, 'result')
  await send(host, 'host:advance', { step: host.room!.step, action: 'skip' })
  await until(() => a.self?.score === 3 && b.self?.score === 1, '得点')
  await server.stop()

  // 止まっている間に期限が切れた部屋は戻らず、ファイルからも消える
  const file = join(dir, 'rooms.json')
  const saved = JSON.parse(await readFile(file, 'utf8'))
  saved.rooms[0].lastActiveAt = Date.now() - ROOM_TTL_MS
  await writeFile(file, JSON.stringify(saved))
  server = await boot(timings)
  assert.equal((await send(server.connect(), 'room:check', { code })).error, 'room_not_found')
  await server.stop()
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).rooms, [])
  assert.deepEqual(logs, [])
})
