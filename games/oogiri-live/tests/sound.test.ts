// 効果音の予定、予約と停止、司会の設定。実際の音は、ここでは確かめない。

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { soundPlan, type SoundPlan } from '../client/src/pages/screen/soundPlan.ts'
import { SoundPlayer } from '../client/src/pages/screen/soundPlayer.ts'
import { createRoom, detach, setScreenAudible, setSound } from '../server/game/room.ts'
import { toHostState, toRoomState, toScreenState } from '../server/game/views.ts'
import type { RoomState } from '../shared/protocol.ts'
import { answerTimeline, questionTimeline, revealTimeline } from '../shared/timeline.ts'

const base = { code: 'ACDE', step: 1, participantCount: 3, maxParticipants: 50 }
const round = { id: 1, number: 1, question: '桃太郎を3行で要約して' }
const show = { key: 'k', startedAt: 1_000, doneAt: null }
const presenting = (text: string): RoomState => ({
  ...base,
  phase: 'presenting',
  round,
  presenting: { answerId: 'a', text, position: 1, count: 1, likes: 0, closing: false },
})
const result = (ranks: (number | null)[]): RoomState => ({
  ...base,
  phase: 'result',
  round,
  result: ranks.map((rank, i) => ({ id: `${i}`, text: 'あ', author: 'な', likes: 1, rank, points: 0 })),
})
const cuesOf = (room: RoomState, reduced = false) => soundPlan(room, show, null, reduced)?.cues ?? []

test('文字の音は表示と同じ時刻に鳴り、空白と改行では鳴らない', () => {
  const text = 'はい。\nいい え'
  const { chars, at } = answerTimeline(text)
  assert.deepEqual(
    cuesOf(presenting(text)).map((c) => c.at),
    at.filter((_, i) => chars[i]!.trim() !== ''),
  )
  assert.equal(cuesOf({ ...base, phase: 'question', round })[0]!.at, questionTimeline(round.question).at[0])
})

test('文字が速く出るときは音を間引く', () => {
  const cues = cuesOf({ ...base, phase: 'question', round: { ...round, question: 'あ'.repeat(100) } })
  assert.ok(cues.length > 20 && cues.length < 100)
  cues.slice(1).forEach((c, i) => assert.ok(c.at - cues[i]!.at >= 60))
})

test('動きを控える設定では、まとまりごとに1回鳴らす', () => {
  assert.equal(cuesOf(presenting('はい。いいえ。'), true).length, answerTimeline('はい。いいえ。').breaks.length)
})

test('結果発表は、題字、下の順位、ドラムロール、1位、拍手の順に鳴る', () => {
  const ranks = [1, 2, 3]
  const { at, drumAt, topAt, nameAt } = revealTimeline(ranks)
  assert.deepEqual(cuesOf(result(ranks)), [
    { sound: 'title', at: 0 },
    { sound: 'row', at: at[2] },
    { sound: 'row', at: at[1] },
    { sound: 'drumroll', at: drumAt, until: topAt },
    { sound: 'first', at: topAt },
    { sound: 'applause', at: nameAt },
  ])
  assert.deepEqual(cuesOf(result([1, 1])).filter((c) => c.sound === 'first').length, 1)
  assert.equal(cuesOf(result([null, null])).at(-1)!.sound, 'noWinner')
  assert.deepEqual(cuesOf(result([])), [])
})

test('演出がとばされたら予定はなくなり、最後まで出たときは残る', () => {
  const { endMs } = revealTimeline([1])
  assert.equal(soundPlan(result([1]), { ...show, doneAt: 1_000 + endMs / 2 }, null, false), null)
  assert.notEqual(soundPlan(result([1]), { ...show, doneAt: 1_000 + endMs + 50 }, null, false), null)
})

test('秒読みは残り5秒から1秒ごとに鳴る', () => {
  const plan = soundPlan({ ...base, phase: 'answering', round }, show, 60_000, false)!
  assert.deepEqual(plan.cues.map((c) => plan.origin + c.at), [55_000, 56_000, 57_000, 58_000, 59_000])
  assert.equal(soundPlan({ ...base, phase: 'checking', round }, show, null, false), null)
})

/** 予約と停止の時刻だけを記録する、見せかけの Web Audio */
class FakeAudio {
  ms = 0
  state = 'suspended'
  sources: { startAt: number; stopAt: number; gain: any }[] = []
  destination = {}
  onstate = () => {}
  get currentTime() {
    return this.ms / 1000
  }
  resume = async () => {
    this.state = 'running'
  }
  close = async () => {}
  addEventListener = (_: string, listener: () => void) => (this.onstate = listener)
  createGain() {
    const gain = {
      value: 1,
      setTargetAtTime: (value: number) => (gain.value = value),
      setValueAtTime() {},
      linearRampToValueAtTime() {},
      cancelScheduledValues() {},
    }
    return { gain, connect: (next: unknown) => next, disconnect() {} }
  }
  createBufferSource() {
    const record = { startAt: NaN, stopAt: Infinity, gain: null as any }
    this.sources.push(record)
    return {
      playbackRate: { value: 1 },
      connect: (next: unknown) => (record.gain = next),
      start: (at: number) => (record.startAt = Math.round(at * 1000)),
      stop: (at = 0) => (record.stopAt = Math.round(at * 1000)),
    }
  }
  /** 取り消されずに残っている予約の時刻 */
  get scheduled() {
    return this.sources.filter((s) => s.stopAt > s.startAt).map((s) => s.startAt)
  }
}

async function enabledPlayer(load = async () => new Map(['tick', 'drumroll', 'like'].map((n) => [n, {}])) as any) {
  const audio = new FakeAudio()
  const player = new SoundPlayer({ createContext: () => audio as unknown as AudioContext, load, now: () => audio.ms })
  await player.enable()
  return { audio, player }
}
const plan = (key: string, times: number[], origin = 0): SoundPlan => ({ key, origin, cues: times.map((at) => ({ sound: 'tick', at })) })

test('ブラウザに止められている間は待ち、操作のあとに鳴らせる', async () => {
  const audio = new FakeAudio()
  // 操作されるまで、resume の返事が来ないブラウザ
  let allow = () => {}
  const allowed = new Promise<void>((resolve) => (allow = resolve))
  audio.resume = async () => {
    await allowed
    audio.state = 'running'
  }
  const load = async () => new Map([['tick', {}]]) as any
  const player = new SoundPlayer({ createContext: () => audio as unknown as AudioContext, load, now: () => audio.ms })
  const enabled = player.enable()
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(player.getStatus(), 'blocked')
  player.setPlan(plan('a', [0, 1_000]))
  assert.equal(audio.sources.length, 0)
  audio.ms = 500
  allow()
  player.unlock()
  await enabled
  assert.equal(player.getStatus(), 'on')
  assert.deepEqual(audio.scheduled, [1_000])
})

test('途中から始まったときは、過ぎた音を鳴らさない', async () => {
  const { audio, player } = await enabledPlayer()
  audio.ms = 5_000
  player.setPlan(plan('a', [1_000, 2_000, 6_000]))
  assert.deepEqual(audio.scheduled, [6_000])
  player.setPlan(plan('終わったあと', [1_000], -Infinity))
  assert.equal(audio.scheduled.length, 0)
})

test('場面が変わると、予約した音も鳴っている音も止める', async () => {
  const { audio, player } = await enabledPlayer()
  player.setPlan({ key: 'a', origin: 0, cues: [{ sound: 'drumroll', at: 0, until: 1_800 }, { sound: 'tick', at: 3_000 }] })
  assert.equal(audio.sources[0]!.stopAt, 1_800)
  audio.ms = 500
  player.setPlan(null)
  assert.ok(audio.sources[0]!.stopAt <= 600)
  assert.ok(audio.sources[1]!.stopAt < 3_000)
})

test('同じ場面が届き直しても、鳴っている音は切らず、二重にも鳴らさない', async () => {
  const { audio, player } = await enabledPlayer()
  player.setPlan(plan('a', [0, 1_000], 50))
  audio.ms = 60
  player.setPlan(plan('a', [0, 1_000], 48))
  assert.equal(audio.sources.length, 2)
  player.setPlan(plan('a', [0, 1_000], 20))
  assert.deepEqual(audio.scheduled, [50, 1_020])
})

test('音が中断されて戻ったら、残りだけを今の時刻に合わせる', async () => {
  const { audio, player } = await enabledPlayer()
  player.setPlan(plan('a', [1_000, 9_000]))
  audio.state = 'interrupted'
  audio.onstate()
  assert.equal(audio.scheduled.length, 0)
  audio.ms = 5_000
  audio.state = 'running'
  audio.onstate()
  assert.deepEqual(audio.scheduled, [9_000])
})

test('「いいね」の音は、続けて届いても間引く', async () => {
  const { audio, player } = await enabledPlayer()
  audio.ms = 1_000
  for (let i = 0; i < 20; i++) player.playLike()
  assert.equal(audio.sources.length, 1)
})

test('読み込めなければ error になり、もう一度試せる', async (t) => {
  t.mock.method(console, 'warn', () => {})
  let empty = true
  const { audio, player } = await enabledPlayer(async () => (empty ? new Map() : new Map([['tick', {}]])) as any)
  assert.equal(player.status, 'error')
  player.setPlan(plan('a', [1_000]))
  assert.equal(audio.sources.length, 0)
  empty = false
  await player.enable()
  assert.equal(player.status, 'on')
  assert.deepEqual(audio.scheduled, [1_000])
  player.disable()
  assert.equal(audio.scheduled.length, 0)
})

test('効果音の設定は、正しい値だけを受け付け、進行の番号を変えない', () => {
  const room = createRoom({ code: 'ACDE', hostToken: 's', now: 0 })
  assert.deepEqual(setSound(room, { volume: 30 }), { ok: true })
  assert.deepEqual(setSound(room, { muted: true }), { ok: true })
  assert.deepEqual(room.sound, { muted: true, volume: 30 })
  for (const bad of [{ volume: 101 }, { volume: -1 }, { volume: 1.5 }, { volume: NaN }, { volume: '5' }, { muted: 1 }, { muted: false, volume: null }]) {
    assert.deepEqual(setSound(room, bad), { ok: false, error: 'invalid_request' })
  }
  assert.deepEqual(room.sound, { muted: true, volume: 30 })
  assert.equal(room.step, 0)
  assert.deepEqual(toScreenState(room, 0).sound, { muted: true, volume: 30 })
  assert.equal(toRoomState(room, 0).sound, undefined)
})

test('音を出せる大画面の数は、切断すると減る', () => {
  const room = createRoom({ code: 'ACDE', hostToken: 's', now: 0 })
  assert.equal(setScreenAudible(room, 'x', true).ok, false)
  room.screenConnectionIds.add('x').add('y')
  assert.equal(setScreenAudible(room, 'x', 'yes').ok, false)
  setScreenAudible(room, 'x', true)
  assert.deepEqual(toHostState(room).sound, { muted: false, volume: 70, screens: 2, audible: 1 })
  detach(room, 'x')
  assert.deepEqual(toHostState(room).sound, { muted: false, volume: 70, screens: 1, audible: 0 })
})
