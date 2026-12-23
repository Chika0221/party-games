// 1つのルームの状態と規則。通信・時計・乱数には依存せず、必要な値は引数で受け取る。

import type { ErrorCode, HostState, Phase, RoomState, SelfState } from '../../shared/protocol.ts'
import { MAX_PARTICIPANTS, normalizeName } from '../../shared/rules.ts'

export interface Participant {
  /** ほかの人に見せてよい ID */
  id: string
  /** 復帰用の秘密の値。本人以外に送らない */
  token: string
  name: string
  connectionId: string | null
}

export interface Room {
  code: string
  hostToken: string
  phase: Phase
  /** 参加順。キーは公開用 ID */
  participants: Map<string, Participant>
  kickedTokens: Set<string>
  hostConnectionId: string | null
  screenConnectionIds: Set<string>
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
    participants: new Map(),
    kickedTokens: new Set(),
    hostConnectionId: null,
    screenConnectionIds: new Set(),
    lastActiveAt: input.now,
  }
}

export function addParticipant(
  room: Room,
  input: { id: string; token: string; name: unknown; connectionId: string },
): { ok: true; participant: Participant } | Rejected {
  const name = normalizeName(input.name)
  if (name === null) return { ok: false, error: 'invalid_name' }
  if (room.participants.size >= MAX_PARTICIPANTS) return { ok: false, error: 'room_full' }
  const participant = { id: input.id, token: input.token, name, connectionId: input.connectionId }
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

/** 切断を記録する。つなぎ替え済みの古い接続なら何も変えずに false を返す */
export function detach(room: Room, connectionId: string): boolean {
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

/** 参加者を退出させる。同じトークンでは戻れなくなる */
export function kickParticipant(room: Room, participantId: string): Participant | null {
  const participant = room.participants.get(participantId)
  if (!participant) return null
  room.participants.delete(participantId)
  room.kickedTokens.add(participant.token)
  return participant
}

export function connectionIds(room: Room): string[] {
  const ids = [...room.screenConnectionIds]
  if (room.hostConnectionId) ids.push(room.hostConnectionId)
  for (const p of room.participants.values()) if (p.connectionId) ids.push(p.connectionId)
  return ids
}

// 端末に送る内容は、秘密の値が混ざらないよう項目を1つずつ選んで組み立てる。

export function toRoomState(room: Room): RoomState {
  return {
    code: room.code,
    phase: room.phase,
    participantCount: room.participants.size,
    maxParticipants: MAX_PARTICIPANTS,
  }
}

export function toScreenState(room: Room): RoomState {
  return {
    ...toRoomState(room),
    participants: [...room.participants.values()].map(({ id, name }) => ({ id, name })),
  }
}

export function toHostState(room: Room): HostState {
  return {
    participants: [...room.participants.values()].map(({ id, name, connectionId }) => ({
      id,
      name,
      connected: connectionId !== null,
    })),
  }
}

export function toSelfState({ id, name }: Participant): SelfState {
  return { id, name }
}
