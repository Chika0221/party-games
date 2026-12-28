// ゲームの進行の規則。通信・時計・乱数には依存せず、必要な値は引数で受け取る。

import type { AnswerOutcome, HostAction, Phase } from '../../shared/protocol.ts'
import {
  MAX_LIKES,
  MAX_UNUSED_QUESTIONS,
  MIN_PLAYERS,
  normalizeAnswer,
  normalizeQuestion,
} from '../../shared/rules.ts'
import { answerTimeline, questionTimeline, revealTimeline, SCREEN_RANKING_SIZE } from '../../shared/timeline.ts'
import type { Participant, Rejected, Room } from './room.ts'
import { rankDescending, scoreRound, type RoundScore } from './scoring.ts'

export interface Timings {
  questionMs: number
  answeringMs: number
  /** 次の回答や結果へ進んだあと、届きかけの「いいね」を受け付ける時間 */
  likeGraceMs: number
  /** 再起動のあと、端末がつなぎ直すのを待つ時間 */
  resumeGraceMs: number
  /** 演出の長さの倍率。大画面は常に1倍で動くので、テストで短くするときだけ変える */
  showScale: number
}
export const DEFAULT_TIMINGS: Timings = {
  questionMs: 10_000,
  answeringMs: 60_000,
  likeGraceMs: 1_000,
  resumeGraceMs: 5_000,
  showScale: 1,
}

const MAX_SLOTS = 8

export interface Question {
  id: string
  text: string
  /** 用意した質問なら null */
  authorId: string | null
}

export interface Answer {
  /** 受け付け順が推測できない、ランダムな値 */
  id: string
  authorId: string
  text: string
  excluded: boolean
  /** 参加者の公開用 ID ごとの「いいね」の数 */
  likes: Map<string, number>
}

export interface Round {
  /** 新しいゲームでも戻らない番号。前のゲームの操作が遅れて届いても混ざらない */
  id: number
  number: number
  question: string
  slots: number
  /** 受け付け順 */
  answers: Answer[]
  /** 「人間側に回る」を押している人 */
  steppedAside: Set<string>
  /** 発表する順番に並べた回答。発表が始まるまでは空 */
  presented: Answer[]
  position: number
  closing: boolean
  /** 1つ前の回答への「いいね」を受け付ける期限 */
  previousLikesUntil: number
  score: RoundScore | null
}

const OK = { ok: true } as const
const reject = (error: Rejected['error']): Rejected => ({ ok: false, error })
type Outcome = typeof OK | Rejected

export const slotsFor = (connectedCount: number) => Math.min(MAX_SLOTS, Math.max(1, Math.floor(connectedCount / 2)))

export const connectedCount = (room: Room) =>
  [...room.participants.values()].filter((p) => p.connectionId !== null).length

export const currentAnswer = (room: Room): Answer | undefined =>
  room.phase === 'presenting' ? room.round?.presented[room.round.position] : undefined

export const answerOf = (round: Round, participantId: string): Answer | undefined =>
  round.answers.find((a) => a.authorId === participantId)

export const unusedQuestionCount = (room: Room, participantId: string) =>
  room.questions.filter((q) => q.authorId === participantId).length

function enterPhase(room: Room, phase: Phase, endsAt: number | null = null) {
  room.phase = phase
  room.endsAt = endsAt
  room.showEndsAt = null
  room.step += 1
}

/** 段階に入った直後に呼び、大画面の演出を始める */
function startShow(room: Room, now: number, durationMs: number, timings: Timings) {
  const duration = durationMs * timings.showScale
  room.showStartedAt = now
  room.showEndsAt = duration > 0 ? now + duration : null
}

/** 次に advanceByClock を呼ぶべき時刻 */
export function nextClockAt(room: Room): number | null {
  if (room.endsAt === null || room.showEndsAt === null) return room.endsAt ?? room.showEndsAt
  return Math.min(room.endsAt, room.showEndsAt)
}

/**
 * 保存した部屋を読み込んだ直後に呼ぶ。止まっている間に締め切りを過ぎていても、
 * 全員がつなぎ直す前に人数を数えたり、回答を締め切ったりしないようにする。
 */
export function resumeClock(room: Room, now: number, timings: Timings) {
  if ((room.phase === 'question' || room.phase === 'answering') && room.endsAt !== null) {
    room.endsAt = Math.max(room.endsAt, now + timings.resumeGraceMs)
  }
}

/** 時間が来ていれば演出を終えるか次の段階へ進め、変わったかどうかを返す */
export function advanceByClock(room: Room, now: number, timings: Timings): boolean {
  const showEnded = room.showEndsAt !== null && now >= room.showEndsAt
  if (showEnded) room.showEndsAt = null
  return advancePhase(room, now, timings) || showEnded
}

function advancePhase(room: Room, now: number, timings: Timings): boolean {
  if (room.endsAt === null || now < room.endsAt || !room.round) return false
  if (room.phase === 'question') {
    // 誰もつながっていないのは、通信かサーバーが止まったとき。戻ってくる人数で決める
    room.round.slots = slotsFor(connectedCount(room) || room.participants.size)
    enterPhase(room, 'answering', now + timings.answeringMs)
  } else if (room.phase === 'answering') {
    enterPhase(room, 'checking')
  } else {
    finishRound(room, room.round, now, timings)
  }
  return true
}

// 参加者の操作

export function postQuestion(room: Room, participant: Participant, input: { id: string; text: unknown }): Outcome {
  const text = normalizeQuestion(input.text)
  if (text === null) return reject('invalid_text')
  // 返事が届かずに送り直した場合に、同じ質問を2つ並べない
  if (room.questions.some((q) => q.authorId === participant.id && q.text === text)) return OK
  if (unusedQuestionCount(room, participant.id) >= MAX_UNUSED_QUESTIONS) return reject('too_many_questions')
  room.questions.push({ id: input.id, text, authorId: participant.id })
  return OK
}

export function setSide(room: Room, participant: Participant, input: { round: unknown; side: unknown }): Outcome {
  const { round } = room
  if (input.side !== 'human' && input.side !== 'undecided') return reject('invalid_request')
  if (!round || room.phase !== 'answering' || input.round !== round.id) return reject('wrong_phase')
  if (answerOf(round, participant.id)) return reject('already_answered')
  if (input.side === 'human') round.steppedAside.add(participant.id)
  else round.steppedAside.delete(participant.id)
  return OK
}

/** 先着順は、この関数が呼ばれた順で決まる */
export function submitAnswer(
  room: Room,
  participant: Participant,
  input: { id: string; round: unknown; text: unknown; now: number },
): { ok: true; outcome: AnswerOutcome } | Rejected {
  const { round } = room
  if (!Number.isInteger(input.round)) return reject('invalid_request')
  const text = normalizeAnswer(input.text)
  if (text === null) return reject('invalid_text')
  if (!round || input.round !== round.id) return { ok: true, outcome: 'closed' }
  const existing = answerOf(round, participant.id)
  // 返事が届かずに同じ内容を送り直した場合は、受け付け済みと返す
  if (existing) return existing.text === text ? { ok: true, outcome: 'accepted' } : reject('already_answered')
  if (round.slots > 0 && round.answers.length >= round.slots) return { ok: true, outcome: 'full' }
  if (room.phase !== 'answering' || room.endsAt === null || input.now >= room.endsAt) {
    return { ok: true, outcome: 'closed' }
  }
  round.answers.push({ id: input.id, authorId: participant.id, text, excluded: false, likes: new Map() })
  round.steppedAside.delete(participant.id)
  if (round.answers.length >= round.slots) enterPhase(room, 'checking')
  return { ok: true, outcome: 'accepted' }
}

export function setLikes(
  room: Room,
  participant: Participant,
  input: { answerId: unknown; count: unknown; now: number },
): Outcome {
  const { round } = room
  const { answerId, count } = input
  if (typeof answerId !== 'string' || typeof count !== 'number') return reject('invalid_request')
  if (!Number.isInteger(count) || count < 1 || count > MAX_LIKES) return reject('invalid_request')
  if (!round || room.phase !== 'presenting') return reject('wrong_phase')
  // AI側は、自分の回答だけでなくほかの回答にも押せない
  if (answerOf(round, participant.id)) return reject('forbidden')
  const current = round.presented[round.position]
  const previous = input.now < round.previousLikesUntil ? round.presented[round.position - 1] : undefined
  const answer = [current, previous].find((a) => a?.id === answerId)
  if (!answer) return reject('stale')
  // 合計を受け取るので、遅れて届いた小さい値は無視する
  if (count > (answer.likes.get(participant.id) ?? 0)) answer.likes.set(participant.id, count)
  return OK
}

// 司会の操作。step は司会の画面が見ていた進行の番号で、ずれていれば何もしない。

export function startRound(
  room: Room,
  input: { step: unknown; questionId?: unknown; text?: unknown; now: number },
  timings: Timings,
): Outcome {
  if (input.step !== room.step) return reject('stale')
  if (room.phase !== 'lobby' && room.phase !== 'result') return reject('wrong_phase')
  // 参加者が結果を見ないまま次へ進まないようにする。待たないときは skip を使う
  if (room.showEndsAt !== null) return reject('wrong_phase')
  if (connectedCount(room) < MIN_PLAYERS) return reject('not_enough_players')

  let question: string
  if (input.questionId !== undefined) {
    const index = room.questions.findIndex((q) => q.id === input.questionId)
    if (index === -1) return reject('question_not_found')
    question = room.questions.splice(index, 1)[0]!.text
  } else {
    const text = normalizeQuestion(input.text)
    if (text === null) return reject('invalid_text')
    question = text
  }

  room.roundCount += 1
  room.round = {
    id: room.lastRoundId + 1,
    number: room.roundCount,
    question,
    slots: 0,
    answers: [],
    steppedAside: new Set(),
    presented: [],
    position: 0,
    closing: false,
    previousLikesUntil: 0,
    score: null,
  }
  room.lastRoundId = room.round.id
  enterPhase(room, 'question', input.now + timings.questionMs)
  startShow(room, input.now, questionTimeline(question).endMs, timings)
  return OK
}

export function removeQuestion(room: Room, questionId: unknown): Outcome {
  const index = room.questions.findIndex((q) => q.id === questionId)
  if (index === -1) return reject('question_not_found')
  room.questions.splice(index, 1)
  return OK
}

export function setExcluded(room: Room, input: { answerId: unknown; excluded: unknown }): Outcome {
  if (typeof input.answerId !== 'string' || typeof input.excluded !== 'boolean') return reject('invalid_request')
  if (room.phase !== 'checking') return reject('wrong_phase')
  const answer = room.round?.answers.find((a) => a.id === input.answerId)
  if (!answer) return reject('stale')
  answer.excluded = input.excluded
  return OK
}

export function advanceByHost(
  room: Room,
  input: { step: unknown; action: unknown; now: number; random: () => number },
  timings: Timings,
): Outcome {
  if (input.step !== room.step) return reject('stale')
  const { round } = room
  switch (input.action as HostAction) {
    case 'close':
      if (room.phase !== 'answering') return reject('wrong_phase')
      enterPhase(room, 'checking')
      return OK
    case 'present':
      if (room.phase !== 'checking' || !round) return reject('wrong_phase')
      round.presented = shuffle(
        round.answers.filter((a) => !a.excluded),
        input.random,
      )
      if (round.presented.length === 0) finishRound(room, round, input.now, timings)
      else presentCurrent(room, round, input.now, timings)
      return OK
    case 'next':
      if (room.phase !== 'presenting' || !round || round.closing) return reject('wrong_phase')
      if (round.position >= round.presented.length - 1) return reject('wrong_phase')
      round.position += 1
      round.previousLikesUntil = input.now + timings.likeGraceMs
      presentCurrent(room, round, input.now, timings)
      return OK
    case 'result':
      if (room.phase !== 'presenting' || !round || round.closing) return reject('wrong_phase')
      if (round.position < round.presented.length - 1) return reject('wrong_phase')
      // 押した直後に集計すると端末に残った「いいね」が消えるので、少し待ってから結果にする
      // 段階は変えず、出している途中の回答もそのまま続ける
      round.closing = true
      room.endsAt = input.now + timings.likeGraceMs
      room.step += 1
      return OK
    case 'skip':
      if (room.phase !== 'result' && room.phase !== 'final') return reject('wrong_phase')
      // 押すのと同時に終わっていた場合も、望んだとおりなので成功とする
      room.showEndsAt = null
      return OK
    case 'end': {
      if (room.phase !== 'result' || room.showEndsAt !== null) return reject('wrong_phase')
      enterPhase(room, 'final')
      const ranks = rankedScorers(room).slice(0, SCREEN_RANKING_SIZE).map(({ rank }) => rank)
      startShow(room, input.now, revealTimeline(ranks).endMs, timings)
      return OK
    }
    case 'restart':
      if (room.phase !== 'final' || room.showEndsAt !== null) return reject('wrong_phase')
      for (const p of room.participants.values()) p.score = 0
      room.round = null
      room.roundCount = 0
      enterPhase(room, 'lobby')
      return OK
    default:
      return reject('invalid_request')
  }
}

export const rankParticipants = (room: Room) => rankDescending([...room.participants.values()], (p) => p.score)

/** 総合結果に出す、得点した人 */
export const rankedScorers = (room: Room) => rankParticipants(room).filter(({ item }) => item.score > 0)

function presentCurrent(room: Room, round: Round, now: number, timings: Timings) {
  enterPhase(room, 'presenting')
  startShow(room, now, answerTimeline(round.presented[round.position]!.text).endMs, timings)
}

function finishRound(room: Room, round: Round, now: number, timings: Timings) {
  const humanIds = [...room.participants.keys()].filter((id) => !answerOf(round, id))
  round.score = scoreRound(round.presented, humanIds)
  for (const [id, points] of round.score.points) {
    const participant = room.participants.get(id)
    if (participant) participant.score += points
  }
  enterPhase(room, 'result')
  startShow(room, now, revealTimeline(round.score.answers.map((a) => a.rank)).endMs, timings)
}

function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j]!, result[i]!]
  }
  return result
}
