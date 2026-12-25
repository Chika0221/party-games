import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addParticipant,
  attachHost,
  createRoom,
  detach,
  kickParticipant,
  resumeParticipant,
} from '../server/game/room.ts'
import { EMPTY_ROOM_TTL_MS, IDLE_ROOM_TTL_MS, RoomStore } from '../server/game/roomStore.ts'
import { toHostState, toRoomState, toScreenState } from '../server/game/views.ts'
import { MAX_PARTICIPANTS, normalizeName, normalizeRoomCode } from '../shared/rules.ts'

const newRoom = () => createRoom({ code: 'ACDEFG', hostToken: 'host-secret', now: 0 })
const add = (room: ReturnType<typeof newRoom>, n: number | string, name: unknown = `参加者${n}`) =>
  addParticipant(room, { id: `id-${n}`, token: `secret-${n}`, name, connectionId: `conn-${n}` })

test('名前は前後の空白を除き、1〜20文字だけを受け付ける', () => {
  assert.equal(normalizeName('  たろう　'), 'たろう')
  assert.equal(normalizeName('a\n\tb'), 'a b')
  assert.equal(normalizeName('あ'.repeat(20)), 'あ'.repeat(20))
  assert.equal(normalizeName('😀'.repeat(20)), '😀'.repeat(20))
  assert.equal(normalizeName('\u202eabc'), 'abc')
  for (const bad of ['', '  　', '\u200b', 'あ'.repeat(21), 'a'.repeat(9999), 1, null, undefined, {}, []]) {
    assert.equal(normalizeName(bad), null)
  }
})

test('ルームコードは小文字と全角も受け付け、使わない文字は拒否する', () => {
  assert.equal(normalizeRoomCode(' acdefg '), 'ACDEFG')
  assert.equal(normalizeRoomCode('ＡＣＤＥＦＧ'), 'ACDEFG')
  for (const bad of ['ACDEF', 'ACDEFGH', 'ACDEF0', 'ACDEFO', 'ACDEF1', 'ACDEFI', 'ACDEFL', 123456, null]) {
    assert.equal(normalizeRoomCode(bad), null)
  }
})

test('51人目は参加できず、誰かが退出すると枠が空く', () => {
  const room = newRoom()
  for (let i = 1; i <= MAX_PARTICIPANTS; i++) assert.ok(add(room, i).ok)
  assert.deepEqual(add(room, 51), { ok: false, error: 'room_full' })
  detach(room, 'conn-1')
  assert.deepEqual(add(room, 51), { ok: false, error: 'room_full' }, '切断中も枠は残る')
  kickParticipant(room, 'id-1')
  assert.ok(add(room, 51).ok)
})

test('使えない名前では参加できない', () => {
  const room = newRoom()
  assert.deepEqual(add(room, 1, ' '), { ok: false, error: 'invalid_name' })
  assert.equal(room.participants.size, 0)
})

test('同じトークンで元の参加者に戻り、古い接続の切断は影響しない', () => {
  const room = newRoom()
  add(room, 1)
  const resumed = resumeParticipant(room, 'secret-1', 'conn-new')
  assert.ok(resumed.ok)
  assert.equal(resumed.previous, 'conn-1')
  assert.equal(resumed.participant.id, 'id-1')
  assert.equal(room.participants.size, 1)
  assert.equal(detach(room, 'conn-1'), false)
  assert.equal(toHostState(room).participants[0]?.connected, true)
  assert.equal(detach(room, 'conn-new'), true)
  assert.equal(toHostState(room).participants[0]?.connected, false)
  assert.deepEqual(resumeParticipant(room, 'unknown', 'c'), { ok: false, error: 'invalid_token' })
})

test('退出させられた人は同じトークンで戻れない', () => {
  const room = newRoom()
  add(room, 1)
  assert.equal(kickParticipant(room, 'id-1')?.connectionId, 'conn-1')
  assert.equal(kickParticipant(room, 'id-1'), null)
  assert.deepEqual(resumeParticipant(room, 'secret-1', 'c'), { ok: false, error: 'kicked' })
})

test('司会はトークンが一致したときだけ入れる', () => {
  const room = newRoom()
  assert.deepEqual(attachHost(room, 'wrong', 'c1'), { ok: false, error: 'invalid_token' })
  assert.deepEqual(attachHost(room, undefined, 'c1'), { ok: false, error: 'invalid_token' })
  assert.deepEqual(attachHost(room, 'host-secret', 'c1'), { ok: true, previous: null })
  assert.deepEqual(attachHost(room, 'host-secret', 'c2'), { ok: true, previous: 'c1' })
})

test('配信する内容に秘密の値と接続 ID が入らない', () => {
  const room = newRoom()
  add(room, 1)
  const sent = JSON.stringify([toRoomState(room, 0), toScreenState(room, 0), toHostState(room)])
  assert.doesNotMatch(sent, /secret|conn-/)
  assert.equal(toRoomState(room, 0).participants, undefined)
})

test('ルーム数に上限があり、コードが重なったら作り直す', () => {
  const store = new RoomStore(2)
  const codes = ['ACDEFG', 'ACDEFG', 'HJKMNP', 'QRTUVW']
  const create = () => store.create({ newCode: () => codes.shift()!, hostToken: 'h', now: 0 })
  assert.equal(create()?.code, 'ACDEFG')
  assert.equal(create()?.code, 'HJKMNP')
  assert.equal(create(), null)
})

test('放置されたルームだけを片付ける', () => {
  const store = new RoomStore()
  const codes = ['ACDEFG', 'HJKMNP']
  const create = () => store.create({ newCode: () => codes.shift()!, hostToken: 'h', now: 0 })!
  const empty = create()
  const connected = create()
  attachHost(connected, 'h', 'c1')
  assert.deepEqual(store.sweep(EMPTY_ROOM_TTL_MS - 1), [])
  assert.deepEqual(store.sweep(EMPTY_ROOM_TTL_MS), [empty])
  assert.equal(store.get(connected.code), connected)
  assert.deepEqual(store.sweep(IDLE_ROOM_TTL_MS), [connected])
  assert.equal(store.size, 0)
})
