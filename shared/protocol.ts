// 画面とサーバーで共有する通信の型。

/** 仕様 11.1 の段階。今の版で使うのは lobby だけ */
export type Phase =
  | 'lobby'
  | 'question'
  | 'answering'
  | 'checking'
  | 'presenting'
  | 'result'
  | 'final'

export type Role = 'host' | 'participant' | 'screen'

export type ErrorCode =
  | 'invalid_request'
  | 'invalid_name'
  | 'invalid_token'
  | 'room_not_found'
  | 'room_full'
  | 'too_many_rooms'
  | 'kicked'
  | 'forbidden'
  | 'participant_not_found'
  | 'server_error'

export type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ErrorCode }
export type Ack<T = object> = (result: Result<T>) => void

/** サーバーが接続を終わらせた理由。受け取った画面は自動で再接続しない */
export type SessionEndReason = 'replaced' | 'kicked' | 'room_closed'

export interface JoinRequest {
  code: string
  role: Role
  /** 参加者が初めて参加するときに必要 */
  name?: string
  /** 司会は必須。参加者は、元の参加者として復帰するときに付ける */
  token?: string
}

/** 全員に送ってよい情報だけを入れる */
export interface RoomState {
  code: string
  phase: Phase
  participantCount: number
  maxParticipants: number
  /** 名前の一覧は大画面にだけ送る */
  participants?: { id: string; name: string }[]
}

export interface SelfState {
  id: string
  name: string
}

export interface HostState {
  participants: { id: string; name: string; connected: boolean }[]
}

export interface ClientToServerEvents {
  'room:create': (request: object, ack: Ack<{ code: string; token: string }>) => void
  /** 参加者には復帰用のトークンを返す */
  'room:join': (request: JoinRequest, ack: Ack<{ token?: string }>) => void
  'host:kick': (request: { participantId: string }, ack: Ack) => void
}

export interface ServerToClientEvents {
  'room:state': (state: RoomState) => void
  'self:state': (state: SelfState) => void
  'host:state': (state: HostState) => void
  'session:end': (reason: SessionEndReason) => void
}
