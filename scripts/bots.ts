// 自動で動く参加者を、今あるルームに入れる。少ない人数で、大勢で遊ぶ様子を試すために使う。
// 使い方: npm run bots -- ルームコード [人数] [URL]（省略すると 10人、http://localhost:3000）

import { io, type Socket } from 'socket.io-client'
import type { JoinRequest, Result, RoomState, SelfState } from '../shared/protocol.ts'
import { MAX_LIKES, MAX_PARTICIPANTS, normalizeRoomCode } from '../shared/rules.ts'

const QUESTIONS = [
  '月曜日をなくす方法を教えて',
  '冷蔵庫のプリンを食べた犯人を推理して',
  '猫に敬語を教えたい',
  '一番かっこいい謝り方は？',
  '宇宙人に日本を3行で紹介して',
  '早起きのコツを教えて',
]
const ANSWERS = [
  'いい質問ですね！\n結論から言うと、わかりません。',
  '申し訳ありませんが、その件は母に確認します。',
  'ステップ1: あきらめます。\nステップ2: 寝ます。',
  'AIである私には、少し荷が重いです。',
  '調べたところ、近所の田中さんが詳しいそうです。',
  'お答えします。……すみません、今のは忘れてください。',
  '3つの方法があります。1つ目は気合い。残りは有料です。',
  'その質問、昨日も別の人に聞かれました。流行っていますか？',
  '学習データによると、だいたい気のせいです。',
  '回答を生成しています。しばらくお待ちください。来年まで。',
  'なるほど。まずは深呼吸をして、画面を閉じてください。',
  'お役に立てれば幸いです。立てない気がします。',
]

const code = normalizeRoomCode(process.argv[2])
const count = Number(process.argv[3] ?? 10)
const url = process.argv[4] ?? 'http://localhost:3000'
if (!code || !Number.isInteger(count) || count < 1 || count > MAX_PARTICIPANTS) {
  fail(`使い方: npm run bots -- ルームコード [人数 1〜${MAX_PARTICIPANTS}] [URL]`)
}

const random = (min: number, max: number) => min + Math.random() * (max - min)
/** 混ぜた順に1つずつ返す。ひと回りするまで同じものを出さない */
function deck<T>(items: readonly T[]): () => T {
  const order = items.map((item) => ({ item, key: Math.random() })).sort((a, b) => a.key - b.key)
  let next = 0
  return () => order[next++ % order.length]!.item
}
const drawQuestion = deck(QUESTIONS)
const drawAnswer = deck(ANSWERS)
let nextNumber = 1
let active = 0

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

class Bot {
  socket: Socket = io(url, { transports: ['websocket'], forceNew: true })
  name = ''
  token: string | undefined
  room: RoomState | null = null
  self: SelfState | null = null
  /** 予定を入れ終えたラウンドと回答。同じ状態が何度届いても、1回だけ動く */
  plannedRound = 0
  plannedAnswer = ''

  constructor() {
    this.socket.on('connect_error', (error) => fail(`${url} につながりません: ${error.message}`))
    this.socket.on('self:state', (self: SelfState) => (this.self = self))
    this.socket.on('room:state', (room: RoomState) => {
      this.room = room
      this.act(room)
    })
    this.socket.on('session:end', () => {
      this.socket.close()
      console.log(`${this.name} が退出しました`)
      if (--active === 0) fail('ボットがいなくなったので終わります')
    })
  }

  send(event: string, payload: object): Promise<Result<{ token?: string }>> {
    return this.socket.timeout(20_000).emitWithAck(event, payload)
  }

  async join() {
    for (;;) {
      if (!this.token) this.name = `ボット${nextNumber++}`
      const request: JoinRequest = { code: code!, role: 'participant', ...(this.token ? { token: this.token } : { name: this.name }) }
      const result = await this.send('room:join', request)
      if (result.ok) {
        this.token = result.token
        return
      }
      if (result.error === 'room_not_found') fail(`ルーム ${code} が見つかりません`)
      if (result.error === 'room_full') fail(`ルームが満員です（上限 ${MAX_PARTICIPANTS}人）`)
      // 前に入れたボットの名前が残っていれば、次の番号を使う
      if (result.error !== 'name_taken') fail(`参加できませんでした: ${result.error}`)
    }
  }

  act(room: RoomState) {
    const { round, presenting } = room
    if (room.phase === 'answering' && round && this.plannedRound !== round.id) {
      this.plannedRound = round.id
      setTimeout(() => this.answer(round.id), random(4_000, 40_000))
    }
    if (room.phase === 'presenting' && presenting && this.plannedAnswer !== presenting.answerId) {
      this.plannedAnswer = presenting.answerId
      this.like(presenting.answerId).catch(() => {})
    }
  }

  answer(round: number) {
    const { room } = this
    // 人が答えられるように、AI側の枠を1つは残す
    if (room?.phase !== 'answering' || room.round?.id !== round || (room.slots?.left ?? 0) <= 1) return
    this.send('answer:submit', { round, text: drawAnswer() }).catch(() => {})
  }

  async like(answerId: string) {
    const total = Math.floor(random(0, MAX_LIKES + 1))
    await new Promise((resolve) => setTimeout(resolve, random(1_500, 4_000)))
    for (let likes = 1; likes <= total; likes++) {
      if (this.room?.presenting?.answerId !== answerId || this.self?.round?.side !== 'human') return
      await this.send('like:set', { answerId, count: likes })
      await new Promise((resolve) => setTimeout(resolve, random(120, 500)))
    }
  }
}

const bots: Bot[] = []
for (let i = 0; i < count; i++) {
  const bot = new Bot()
  await bot.join()
  active++
  // 通信が切れてつなぎ直したときは、同じ参加者として戻る
  bot.socket.on('connect', () => void bot.join())
  bots.push(bot)
}
for (const bot of bots.slice(0, 3)) await bot.send('question:post', { text: drawQuestion() })
console.log(`ルーム ${code} にボットが${count}人入りました。止めるときは Ctrl + C を押してください。`)
