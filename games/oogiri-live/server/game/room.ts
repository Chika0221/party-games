// 1つのルームの状態と、出入りの規則。通信・時計・乱数には依存せず、必要な値は引数で受け取る。

import type { ErrorCode, Phase, SoundSettings } from '../../shared/protocol.ts'
import { DEFAULT_VOLUME, MAX_PARTICIPANTS, nameKey, normalizeName } from '../../shared/rules.ts'
import { PRESET_QUESTIONS } from './presetQuestions.ts'
import type { Question, Round } from './round.ts'

export interface Participant {
  /** ほかの人に見せてよい ID */
  id: string
  /** 復帰用の秘密の値。本人以外に送らない */
  token: string
  name: string
  connectionId: string | null
  /** 今のゲームの合計点 */
  score: number
}

export interface Room {
  code: string
  hostToken: string
  phase: Phase
  /** 今の段階が自動で終わる時刻（ミリ秒）。司会の操作を待つ段階では null */
  endsAt: number | null
  /** 大画面の演出が始まった時刻 */
  showStartedAt: number
  /** 大画面の演出が終わる時刻。演出の途中でなければ null */
  showEndsAt: number | null
  /** 進行のたびに増える番号 */
  step: number
  /** 未使用の質問。使ったものと消したものは取り除く */
  questions: Question[]
  round: Round | null
  /** 今のゲームで始めたラウンドの数 */
  roundCount: number
  lastRoundId: number
  /** 参加順。キーは公開用 ID */
  participants: Map<string, Participant>
  kickedTokens: Set<string>
  hostConnectionId: string | null
  screenConnectionIds: Set<string>
  /** 大画面のうち、音を出せる状態のもの */
  audibleScreenIds: Set<string>
  /** 効果音の設定。段階が変わっても、新しいゲームでも残す */
  sound: SoundSettings
  /** 最後に操作や接続の変化があった時刻（ミリ秒） */
  lastActiveAt: number
}

/** 新しい接続につなぎ替えた結果。previous は切り離すべき古い接続 */
export interface Attached {
  ok: true
  previous: string | null
}
export interface Rejected {
  ok: false
  error: ErrorCode
}

export function createRoom(input: { code: string; hostToken: string; now: number }): Room {
  return {
    code: input.code,
    hostToken: input.hostToken,
    phase: 'lobby',
    endsAt: null,
    showStartedAt: input.now,
    showEndsAt: null,
    step: 0,
    questions: PRESET_QUESTIONS.map((text, i) => ({ id: `preset-${i + 1}`, text, authorId: null })),
    round: null,
    roundCount: 0,
    lastRoundId: 0,
    participants: new Map(),
    kickedTokens: new Set(),
    hostConnectionId: null,
    screenConnectionIds: new Set(),
    audibleScreenIds: new Set(),
    sound: { muted: false, volume: DEFAULT_VOLUME },
    lastActiveAt: input.now,
  }
}

export function addParticipant(
  room: Room,
  input: { id: string; token: string; name: unknown; connectionId: string },
): { ok: true; participant: Participant } | Rejected {
  const name = normalizeName(input.name)
  if (name === null) return { ok: false, error: 'invalid_name' }
  const key = nameKey(name)
  // 切断中の人の名前も使用中として扱う
  if ([...room.participants.values()].some((p) => nameKey(p.name) === key)) return { ok: false, error: 'name_taken' }
  if (room.participants.size >= MAX_PARTICIPANTS) return { ok: false, error: 'room_full' }
  const participant = { id: input.id, token: input.token, name, connectionId: input.connectionId, score: 0 }
  room.participants.set(participant.id, participant)
  return { ok: true, participant }
}

export function resumeParticipant(
  room: Room,
  token: string,
  connectionId: string,
): (Attached & { participant: Participant }) | Rejected {
  if (room.kickedTokens.has(token)) return { ok: false, error: 'kicked' }
  const participant = [...room.participants.values()].find((p) => p.token === token)
  if (!participant) return { ok: false, error: 'invalid_token' }
  const previous = participant.connectionId
  participant.connectionId = connectionId
  return { ok: true, previous, participant }
}

export function attachHost(room: Room, token: unknown, connectionId: string): Attached | Rejected {
  if (token !== room.hostToken) return { ok: false, error: 'invalid_token' }
  const previous = room.hostConnectionId
  room.hostConnectionId = connectionId
  return { ok: true, previous }
}

/** 効果音の設定を変える。送られた項目だけを変え、1つでもおかしければ何も変えない */
export function setSound(room: Room, input: { muted?: unknown; volume?: unknown }): { ok: true } | Rejected {
  const { muted = room.sound.muted, volume = room.sound.volume } = input
  const validVolume = typeof volume === 'number' && Number.isInteger(volume) && volume >= 0 && volume <= 100
  if (typeof muted !== 'boolean' || !validVolume) return { ok: false, error: 'invalid_request' }
  room.sound = { muted, volume }
  return { ok: true }
}

/** 大画面で音を出せるようになったか、止めたかを記録する */
export function setScreenAudible(room: Room, connectionId: string, enabled: unknown): { ok: true } | Rejected {
  if (typeof enabled !== 'boolean') return { ok: false, error: 'invalid_request' }
  if (!room.screenConnectionIds.has(connectionId)) return { ok: false, error: 'forbidden' }
  if (enabled) room.audibleScreenIds.add(connectionId)
  else room.audibleScreenIds.delete(connectionId)
  return { ok: true }
}

/** 切断を記録する。つなぎ替え済みの古い接続なら何も変えずに false を返す */
export function detach(room: Room, connectionId: string): boolean {
  room.audibleScreenIds.delete(connectionId)
  if (room.screenConnectionIds.delete(connectionId)) return true
  if (room.hostConnectionId === connectionId) {
    room.hostConnectionId = null
    return true
  }
  for (const participant of room.participants.values()) {
    if (participant.connectionId === connectionId) {
      participant.connectionId = null
      return true
    }
  }
  return false
}

/**
 * 参加者を退出させる。同じトークンでは戻れなくなる。
 * 未使用の質問は消す。回答は、発表が始まる前なら消し、始まったあとは順番と集計が崩れないように残す。
 */
export function kickParticipant(room: Room, participantId: string): Participant | null {
  const participant = room.participants.get(participantId)
  if (!participant) return null
  room.participants.delete(participantId)
  room.kickedTokens.add(participant.token)
  room.questions = room.questions.filter((q) => q.authorId !== participantId)
  if (room.round && (room.phase === 'answering' || room.phase === 'checking')) {
    room.round.answers = room.round.answers.filter((a) => a.authorId !== participantId)
  }
  return participant
}

export function connectionIds(room: Room): string[] {
  const ids = [...room.screenConnectionIds]
  if (room.hostConnectionId) ids.push(room.hostConnectionId)
  for (const p of room.participants.values()) if (p.connectionId) ids.push(p.connectionId)
  return ids
}
