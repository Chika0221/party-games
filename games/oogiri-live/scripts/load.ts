// 50人が参加して1ラウンド回し、人間側の全員が「いいね」を連打したときの応答時間を測る。
// 使い方: npm run load -- [URL]（省略すると http://localhost:3000）

import type { Socket } from 'socket.io-client'
import type { LikeTotal, RoomState } from '../shared/protocol.ts'
import { LIKE_SEND_INTERVAL_MS, MAX_LIKES, MAX_PARTICIPANTS } from '../shared/rules.ts'
import { connectTo } from './target.ts'

const url = process.argv[2] ?? 'http://localhost:3000'
/** 1秒に8回ほど押す */
const TAP_INTERVAL_MS = 125
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

class Client {
  socket: Socket
  room: RoomState | null = null
  likes: LikeTotal | null = null
  phaseAt = new Map<number, number>()
  /** 発表中の回答の本文が、最初に届いた時刻 */
  textAt = 0

  constructor() {
    this.socket = connectTo(url, { reconnection: false })
    this.socket.on('room:state', (room: RoomState) => {
      this.room = room
      if (this.textAt === 0 && room.presenting?.text !== undefined) this.textAt = performance.now()
      if (!this.phaseAt.has(room.step)) this.phaseAt.set(room.step, performance.now())
    })
    this.socket.on('like:total', (likes: LikeTotal) => (this.likes = likes))
    this.socket.on('disconnect', (reason) => {
      if (reason !== 'io client disconnect') fail(`接続が切れました: ${reason}`)
    })
    this.socket.on('connect_error', (error) => fail(`${url} につながりません: ${error.message}`))
  }

  /** 返事が来るまでの時間（ミリ秒）も返す */
  async send(event: string, payload: object) {
    const start = performance.now()
    const result = await this.socket.timeout(20_000).emitWithAck(event, payload)
    if (!result.ok) throw new Error(`${event}: ${result.error}`)
    return { result, ms: performance.now() - start }
  }
}

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

function report(label: string, times: number[]) {
  const sorted = [...times].sort((a, b) => a - b)
  const at = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]?.toFixed(0) ?? '-'
  console.log(`${label}: 件数 ${times.length} / 中央値 ${at(0.5)}ms / 95% ${at(0.95)}ms / 最大 ${at(1)}ms`)
}

async function until(condition: () => boolean, message: string, timeout = 90_000) {
  const deadline = performance.now() + timeout
  while (!condition()) {
    if (performance.now() > deadline) fail(`時間内に終わりませんでした: ${message}`)
    await sleep(5)
  }
}

const owner = new Client()
const { code, token } = (await owner.send('room:create', {})).result
owner.socket.close()
const host = new Client()
await host.send('room:join', { code, role: 'host', token })
const screen = new Client()
await screen.send('room:join', { code, role: 'screen' })

console.log(`${url} に${MAX_PARTICIPANTS}人が同時に参加します`)
const players = Array.from({ length: MAX_PARTICIPANTS }, () => new Client())
report(
  '参加（接続を含む）',
  await Promise.all(players.map(async (p, i) => (await p.send('room:join', { code, role: 'participant', name: `負荷${i}` })).ms)),
)
const all = [host, screen, ...players]
await until(() => all.every((c) => c.room?.participantCount === MAX_PARTICIPANTS), '参加人数の配信')

/** 司会の操作から、全員に新しい段階が届くまでを測る */
const spread: number[] = []
async function advance(event: string, payload: object) {
  const start = performance.now()
  const step = host.room!.step
  await host.send(event, { step, ...payload })
  await until(() => all.every((c) => c.room!.step > step), `${event} の配信`)
  spread.push(...all.map((c) => c.phaseAt.get(step + 1)! - start))
}

await advance('host:start-round', { questionId: 'preset-1' })
console.log('質問の表示が終わるのを待っています…')
await until(() => all.every((c) => c.room?.phase === 'answering'), '回答の開始')
const round = host.room!.round!.id
const submissions = await Promise.all(
  players.map((p, i) => p.send('answer:submit', { round, text: `${i}番の回答`.padEnd(100, 'あ') })),
)
report('回答の送信（50人同時）', submissions.map((s) => s.ms))
const humans = players.filter((_, i) => submissions[i]!.result.outcome !== 'accepted')
console.log(`AI側 ${players.length - humans.length}人 / 人間側 ${humans.length}人`)
await until(() => all.every((c) => c.room?.phase === 'checking'), '締め切り')
await advance('host:advance', { action: 'present' })

const likeTimes: number[] = []
const settleTimes: number[] = []
let revealTimes: number[] = []
const { count } = host.room!.presenting!
for (let position = 1; position <= count; position++) {
  const { answerId } = host.room!.presenting!
  await Promise.all(
    humans.map(async (human) => {
      // 画面と同じように、押した分を短い時間ごとにまとめて送る
      await sleep(Math.random() * LIKE_SEND_INTERVAL_MS)
      const perSend = LIKE_SEND_INTERVAL_MS / TAP_INTERVAL_MS
      for (let likes = perSend; ; likes += perSend) {
        const sent = Math.min(MAX_LIKES, Math.round(likes))
        likeTimes.push((await human.send('like:set', { answerId, count: sent })).ms)
        if (sent === MAX_LIKES) break
        await sleep(LIKE_SEND_INTERVAL_MS)
      }
    }),
  )
  const last = performance.now()
  const total = humans.length * MAX_LIKES
  await until(() => all.every((c) => c.likes?.answerId === answerId && c.likes.total === total), '「いいね」の合計', 10_000)
  settleTimes.push(performance.now() - last)
  // 1件目だけは、大画面で出し終わって参加者に本文が届くまで待つ
  if (position === 1) {
    await until(() => all.every((c) => c.room!.presenting!.text !== undefined), '本文の配信', 20_000)
    const times = players.map((c) => c.textAt)
    const first = Math.min(...times)
    revealTimes = times.map((time) => time - first)
  }
  await advance('host:advance', { action: position < count ? 'next' : 'result' })
}
await until(() => all.every((c) => c.room?.phase === 'result'), '結果')
console.log('大画面の結果発表が終わるのを待っています…')
await until(() => all.every((c) => c.room?.result), '結果の配信', 20_000)
const wrong = host.room!.result!.filter((a) => a.likes !== humans.length * MAX_LIKES)
if (wrong.length > 0) fail('「いいね」の集計が合いません')

report('いいねの送信', likeTimes)
report('最後のいいねから、合計が全員に届くまで', settleTimes)
report('出し終わった本文が届く時刻の、参加者どうしの差', revealTimes)
report('司会の操作から、各端末に届くまで', spread)
console.log(`集計は正しく、${count}件すべて ${humans.length * MAX_LIKES}いいねでした`)
for (const c of all) c.socket.close()
