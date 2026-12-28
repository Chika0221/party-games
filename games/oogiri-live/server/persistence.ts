// 部屋の状態をファイルに残し、サーバーを再起動しても続きから遊べるようにする。
//
// ファイルには発表前の回答とトークンが入る。本人（サーバーの実行ユーザー）だけが読める
// 権限で書き、中身はログに出さない（JSON.parse の例外文にも中身が混ざるので出さない）。

import { chmod, mkdir, open, readFile, rename } from 'node:fs/promises'
import { join } from 'node:path'
import type { Phase } from '../shared/protocol.ts'
import type { Participant, Room } from './game/room.ts'
import type { Answer, Question, Round } from './game/round.ts'
import type { RoundScore, ScoredAnswer } from './game/scoring.ts'

const VERSION = 1
const FILE_NAME = 'rooms.json'
const SAVE_DELAY_MS = 200
const RETRY_DELAY_MS = 5000

// 変換。接続に関する値は保存せず、読み込んだ部屋は全員が切断中として始める

function packRound(round: Round) {
  return {
    ...round,
    answers: round.answers.map((a) => ({ ...a, likes: [...a.likes] })),
    steppedAside: [...round.steppedAside],
    // 回答そのものは answers にあるので、順番だけを残す
    presented: round.presented.map((a) => a.id),
    score: round.score && { answers: round.score.answers, points: [...round.score.points] },
  }
}

function packRoom(room: Room) {
  const { hostConnectionId: _host, screenConnectionIds: _screens, audibleScreenIds: _audible, ...rest } = room
  return {
    ...rest,
    round: room.round && packRound(room.round),
    participants: [...room.participants.values()].map(({ connectionId: _, ...participant }) => participant),
    kickedTokens: [...room.kickedTokens],
  }
}

type Data = Record<string, unknown>

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('保存された部屋の形が正しくありません')
}
const isText = (value: unknown): value is string => typeof value === 'string' && value.length > 0
const isCount = (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0
const isTime = (value: unknown): value is number => Number.isFinite(value)
const isTimeOrNull = (value: unknown): value is number | null => value === null || isTime(value)
const isBoolean = (value: unknown): value is boolean => typeof value === 'boolean'

function toObject(value: unknown): Data {
  check(typeof value === 'object' && value !== null && !Array.isArray(value))
  return value as Data
}
function toList<T>(value: unknown, convert: (item: unknown) => T): T[] {
  check(Array.isArray(value))
  return value.map(convert)
}
function toText(value: unknown): string {
  check(isText(value))
  return value
}
function toCountEntry(value: unknown): [string, number] {
  check(Array.isArray(value) && value.length === 2 && isText(value[0]) && isCount(value[1]))
  return [value[0], value[1]]
}

function unpackAnswer(value: unknown): Answer {
  const { id, authorId, text, excluded, likes } = toObject(value)
  check(isText(id) && isText(authorId) && isText(text) && isBoolean(excluded))
  return { id, authorId, text, excluded, likes: new Map(toList(likes, toCountEntry)) }
}

function unpackScore(value: unknown): RoundScore {
  const data = toObject(value)
  const answers = toList(data.answers, (item): ScoredAnswer => {
    const { answerId, likes, rank, points } = toObject(item)
    check(isText(answerId) && isCount(likes) && (rank === null || isCount(rank)) && isCount(points))
    return { answerId, likes, rank, points }
  })
  return { answers, points: new Map(toList(data.points, toCountEntry)) }
}

function unpackRound(value: unknown): Round {
  const data = toObject(value)
  const { id, number, question, slots, position, closing, previousLikesUntil } = data
  check(isCount(id) && isCount(number) && isText(question) && isCount(slots) && isCount(position))
  check(isBoolean(closing) && isTime(previousLikesUntil))
  const answers = toList(data.answers, unpackAnswer)
  return {
    id,
    number,
    question,
    slots,
    answers,
    steppedAside: new Set(toList(data.steppedAside, toText)),
    // 「いいね」を数え続けられるよう、answers と同じものを指す
    presented: toList(data.presented, (answerId) => {
      const answer = answers.find((a) => a.id === answerId)
      check(answer)
      return answer
    }),
    position,
    closing,
    previousLikesUntil,
    score: data.score === null ? null : unpackScore(data.score),
  }
}

function unpackQuestion(value: unknown): Question {
  const { id, text, authorId } = toObject(value)
  check(isText(id) && isText(text) && (authorId === null || isText(authorId)))
  return { id, text, authorId }
}

function unpackParticipant(value: unknown): Participant {
  const { id, token, name, score } = toObject(value)
  check(isText(id) && isText(token) && isText(name) && isCount(score))
  return { id, token, name, score, connectionId: null }
}

const PHASES: ReadonlySet<unknown> = new Set<Phase>([
  'lobby',
  'question',
  'answering',
  'checking',
  'presenting',
  'result',
  'final',
])

function unpackRoom(value: unknown): Room {
  const data = toObject(value)
  const { code, hostToken, phase, endsAt, showStartedAt, showEndsAt, step, roundCount, lastRoundId, lastActiveAt } = data
  check(isText(code) && isText(hostToken) && PHASES.has(phase))
  check(isTimeOrNull(endsAt) && isTime(showStartedAt) && isTimeOrNull(showEndsAt) && isTime(lastActiveAt))
  check(isCount(step) && isCount(roundCount) && isCount(lastRoundId))
  const { muted, volume } = toObject(data.sound)
  check(isBoolean(muted) && isCount(volume) && volume <= 100)

  const round = data.round === null ? null : unpackRound(data.round)
  check(round || phase === 'lobby')
  // 時間で終わる段階なのに時刻がないと、そこから進めなくなる
  check((phase !== 'question' && phase !== 'answering') || endsAt !== null)
  check(phase !== 'presenting' || (round && round.position < round.presented.length))
  check(phase !== 'result' || round?.score)

  return {
    code,
    hostToken,
    phase: phase as Phase,
    endsAt,
    showStartedAt,
    showEndsAt,
    step,
    questions: toList(data.questions, unpackQuestion),
    round,
    roundCount,
    lastRoundId,
    participants: new Map(toList(data.participants, unpackParticipant).map((p) => [p.id, p])),
    kickedTokens: new Set(toList(data.kickedTokens, toText)),
    hostConnectionId: null,
    screenConnectionIds: new Set(),
    audibleScreenIds: new Set(),
    sound: { muted, volume },
    lastActiveAt,
  }
}

export const serializeRooms = (rooms: Iterable<Room>): string =>
  JSON.stringify({ version: VERSION, rooms: [...rooms].map(packRoom) })

export function parseRooms(text: string): Room[] {
  const data = toObject(JSON.parse(text))
  check(data.version === VERSION)
  return toList(data.rooms, unpackRoom)
}

// ファイル

/** 部屋の保存先。ハブは全ゲームに同じ DATA_DIR を渡すので、party-kit と同じく、その中をゲーム名で分ける */
export const dataDirOf = (env: { DATA_DIR?: string; BASE_PATH?: string }, fallback: string) =>
  env.DATA_DIR ? join(env.DATA_DIR, env.BASE_PATH ?? '') : fallback

type GetRooms = () => Iterable<Room>
const errorCode = (error: unknown) => (error as NodeJS.ErrnoException | null)?.code

export function createFileStore(options: { dir: string; delayMs?: number; log?: (message: string) => void }) {
  const { dir, delayMs = SAVE_DELAY_MS, log = console.error } = options
  const file = join(dir, FILE_NAME)
  const temporary = `${file}.tmp`
  let enabled = true
  /** まだ書いていない変更があるとき、最新の部屋を取り出す関数 */
  let pending: GetRooms | null = null
  let timer: NodeJS.Timeout | null = null
  let writing: Promise<boolean> | null = null
  let failing = false

  async function load(): Promise<Room[]> {
    try {
      return parseRooms(await readFile(file, 'utf8'))
    } catch (error) {
      if (errorCode(error) === 'ENOENT') return []
    }
    const kept = join(dir, `rooms.broken-${Date.now()}.json`)
    try {
      await rename(file, kept)
      log(`保存された部屋を読み込めません。空の状態で始めます。元のファイル: ${kept}`)
    } catch {
      // 退避できないまま保存すると、元のファイルを上書きしてしまう
      enabled = false
      log(`保存された部屋を読み込めず、退避もできません。今回は保存しません: ${file}`)
    }
    return []
  }

  async function write(rooms: Iterable<Room>) {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    const handle = await open(temporary, 'w', 0o600)
    try {
      // 前回の書きかけが残っていると、作成時の権限の指定が効かない
      await chmod(temporary, 0o600)
      await handle.writeFile(serializeRooms(rooms))
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(temporary, file)
  }

  /** 1回だけ書く。成功したら true。失敗してもゲームは止めず、変更は次の保存に残す */
  async function writePending(getRooms: GetRooms): Promise<boolean> {
    pending = null
    try {
      await write(getRooms())
      if (failing) log('部屋の保存が再開しました')
      failing = false
      return true
    } catch (error) {
      pending ??= getRooms
      if (!failing) log(`部屋を保存できません（${errorCode(error) ?? '不明なエラー'}）。ゲームは続けられます: ${file}`)
      failing = true
      return false
    }
  }

  function arm(delay: number) {
    if (timer || writing) return
    timer = setTimeout(async () => {
      timer = null
      if (!pending) return
      writing = writePending(pending)
      const ok = await writing
      writing = null
      if (pending !== null) arm(ok ? delayMs : RETRY_DELAY_MS)
    }, delay)
    timer.unref()
  }

  return {
    load,
    /** 変更を知らせる。続けて呼ばれた分は1回にまとめて書く */
    save(getRooms: GetRooms) {
      if (!enabled) return
      pending = getRooms
      arm(delayMs)
    },
    /** 終了前に、残っている変更を書き切る */
    async flush() {
      await writing
      if (timer) clearTimeout(timer)
      timer = null
      for (;;) {
        const getRooms = pending
        if (!getRooms || !(await writePending(getRooms))) return
      }
    },
  }
}
