// 端末に送る内容。秘密の値が混ざらないよう、項目を1つずつ選んで組み立てる。

import type {
  AnswerTurn,
  HostState,
  LikeTotal,
  PresentingState,
  ResultAnswer,
  Role,
  RoomState,
  SelfState,
} from '../../shared/protocol.ts'
import { MAX_PARTICIPANTS, MAX_UNUSED_QUESTIONS } from '../../shared/rules.ts'
import type { Participant, Room } from './room.ts'
import {
  answerOf,
  currentAnswer,
  rankedScorers,
  rankParticipants,
  unusedQuestionCount,
  type Answer,
  type Round,
} from './round.ts'
import { totalLikes } from './scoring.ts'

/** 総合結果で全員に見せる人数 */
const RANKING_SIZE = 10

/** 大画面で結果を発表している途中か。終わるまで、参加者と司会には結果が分かる値を送らない */
const isRevealing = ({ phase, showEndsAt }: Room) => (phase === 'result' || phase === 'final') && showEndsAt !== null

/** 発表の途中は、今のラウンドの得点を足す前の合計点にする */
function visibleScore(room: Room, { id, score }: Participant): number {
  const hidden = room.phase === 'result' && isRevealing(room) ? (room.round?.score?.points.get(id) ?? 0) : 0
  return score - hidden
}

export function toRoomState(room: Room, now: number, role: Role = 'participant'): RoomState {
  const { round, phase } = room
  const showResult = role === 'screen' || !isRevealing(room)
  const state: RoomState = {
    code: room.code,
    phase,
    step: room.step,
    participantCount: room.participants.size,
    maxParticipants: MAX_PARTICIPANTS,
  }
  if (room.showEndsAt !== null) state.showElapsedMs = Math.max(0, now - room.showStartedAt)
  if (phase === 'final' && showResult) state.ranking = toRanking(room)
  if (!round || phase === 'final') return state

  state.round = { id: round.id, number: round.number, question: round.question }
  if ((phase === 'question' || phase === 'answering') && room.endsAt !== null) {
    state.remainingMs = Math.max(0, room.endsAt - now)
  }
  if (phase === 'answering' || phase === 'checking') {
    state.slots = { total: round.slots, left: Math.max(0, round.slots - round.answers.length) }
  }
  if (phase === 'presenting') state.presenting = toPresenting(room, round, role)
  if (phase === 'result' && showResult) state.result = toResult(room, round)
  return state
}

function toPresenting(room: Room, round: Round, role: Role): PresentingState | undefined {
  const answer = currentAnswer(room)
  return (
    answer && {
      answerId: answer.id,
      ...((role !== 'participant' || room.showEndsAt === null) && { text: answer.text }),
      position: round.position + 1,
      count: round.presented.length,
      likes: totalLikes(answer),
      closing: round.closing,
    }
  )
}

const authorName = (room: Room, participantId: string) => room.participants.get(participantId)?.name ?? null

function toResult(room: Room, round: Round): ResultAnswer[] {
  return (round.score?.answers ?? []).flatMap(({ answerId, likes, rank, points }) => {
    const answer = round.presented.find((a) => a.id === answerId)
    return answer ? [{ id: answerId, text: answer.text, author: authorName(room, answer.authorId), likes, rank, points }] : []
  })
}

function toRanking(room: Room): RoomState['ranking'] {
  return rankedScorers(room)
    .slice(0, RANKING_SIZE)
    .map(({ item, rank }) => ({ name: item.name, score: item.score, rank }))
}

export function toScreenState(room: Room, now: number): RoomState {
  const state = toRoomState(room, now, 'screen')
  state.sound = room.sound
  if (room.phase === 'lobby') state.participants = [...room.participants.values()].map(({ id, name }) => ({ id, name }))
  return state
}

export function toHostState(room: Room): HostState {
  const { round, phase } = room
  const state: HostState = {
    participants: [...room.participants.values()].map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.connectionId !== null,
      score: visibleScore(room, p),
    })),
    questions: room.questions.map(({ id, text, authorId }) => ({
      id,
      text,
      preset: authorId === null,
      author: authorId === null ? null : authorName(room, authorId),
    })),
    sound: { ...room.sound, screens: room.screenConnectionIds.size, audible: room.audibleScreenIds.size },
  }
  // 司会の画面が投影されても誰の回答か分からないよう、結果が出るまでは名前を送らず、受け付け順にも並べない
  if (round && (phase === 'checking' || (phase === 'result' && !isRevealing(room)))) {
    state.answers = round.answers
      .map(({ id, text, excluded, authorId }) => ({
        id,
        text,
        excluded,
        ...(phase === 'result' && { author: authorName(room, authorId) }),
      }))
      .sort((a, b) => (a.id < b.id ? -1 : 1))
  }
  return state
}

export function toSelfState(room: Room, participant: Participant): SelfState {
  const { round, phase } = room
  const { id, name } = participant
  return {
    id,
    name,
    score: visibleScore(room, participant),
    questionsLeft: Math.max(0, MAX_UNUSED_QUESTIONS - unusedQuestionCount(room, id)),
    round: round && toSelfRound(room, round, id),
    rank: phase === 'final' && !isRevealing(room) ? (rankParticipants(room).find(({ item }) => item.id === id)?.rank ?? null) : null,
  }
}

function toSelfRound(room: Room, round: Round, id: string): SelfState['round'] {
  const { phase } = room
  const answer = answerOf(round, id)
  const undecided = phase === 'question' || (phase === 'answering' && !round.steppedAside.has(id))
  const current = currentAnswer(room)
  return {
    id: round.id,
    side: answer ? 'ai' : undecided ? 'undecided' : 'human',
    answer: answer ? { id: answer.id, text: answer.text, turn: turnOf(room, round, answer) } : null,
    likes: current && !answer ? { answerId: current.id, count: current.likes.get(id) ?? 0 } : null,
    points: round.score && !isRevealing(room) ? (round.score.points.get(id) ?? 0) : null,
  }
}

function turnOf({ phase }: Room, round: Round, answer: Answer): AnswerTurn {
  // 確認中は外したり戻したりするので、発表が始まってから伝える
  if (phase === 'answering' || phase === 'checking') return 'waiting'
  const index = round.presented.indexOf(answer)
  if (index === -1) return 'withheld'
  if (phase === 'result' || index < round.position) return 'done'
  return index === round.position ? 'now' : 'waiting'
}

export function toLikeTotal(room: Room): LikeTotal | null {
  const answer = currentAnswer(room)
  return answer ? { answerId: answer.id, total: totalLikes(answer) } : null
}
