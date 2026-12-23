import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import type {
  ClientToServerEvents,
  ErrorCode,
  HostState,
  Result,
  Role,
  RoomState,
  SelfState,
  ServerToClientEvents,
  SessionEndReason,
} from '../../../shared/protocol.ts'
import { MAX_NAME_LENGTH, MAX_PARTICIPANTS } from '../../../shared/rules.ts'

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>
export type RequestError = ErrorCode | 'unreachable'

const TIMEOUT_MS = 10_000

const openSocket = (): AppSocket =>
  io({
    transports: ['websocket', 'polling'],
    // WebSocket でつながらないときに、次の方式を試す
    tryAllTransports: true,
    reconnectionDelayMax: 3000,
    forceNew: true,
  })

/** 1回だけやりとりする。ルームの作成と、初めての参加に使う */
async function requestOnce<T>(send: (socket: AppSocket) => Promise<Result<T>>) {
  const socket = openSocket()
  try {
    return await send(socket)
  } catch {
    return { ok: false, error: 'unreachable' } as const
  } finally {
    socket.close()
  }
}

export const createRoom = () =>
  requestOnce((socket) => socket.timeout(TIMEOUT_MS).emitWithAck('room:create', {}))

export const joinAsNewParticipant = (code: string, name: string) =>
  requestOnce((socket) =>
    socket.timeout(TIMEOUT_MS).emitWithAck('room:join', { code, role: 'participant', name }),
  )

/** ルームとの接続を保つ。切れたら自動でつなぎ直し、同じトークンで復帰する */
export function useRoomConnection(input: { code: string; role: Role; token?: string }) {
  const { code, role, token } = input
  const socketRef = useRef<AppSocket | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [online, setOnline] = useState(false)
  const [ended, setEnded] = useState<SessionEndReason | ErrorCode | null>(null)
  const [room, setRoom] = useState<RoomState | null>(null)
  const [self, setSelf] = useState<SelfState | null>(null)
  const [host, setHost] = useState<HostState | null>(null)

  useEffect(() => {
    const socket = openSocket()
    socketRef.current = socket
    let closed = false

    const end = (reason: SessionEndReason | ErrorCode) => {
      if (closed) return
      closed = true
      socket.close()
      setOnline(false)
      setEnded(reason)
    }

    socket.on('connect', async () => {
      try {
        const result = await socket.timeout(TIMEOUT_MS).emitWithAck('room:join', { code, role, token })
        if (closed) return
        if (result.ok) setOnline(true)
        else end(result.error)
      } catch {
        // 返事が来ないときは、つなぎ直して参加からやり直す
        if (!closed && socket.connected) socket.disconnect().connect()
      }
    })
    socket.on('disconnect', () => {
      if (!closed) setOnline(false)
    })
    socket.on('session:end', end)
    socket.on('room:state', setRoom)
    socket.on('self:state', setSelf)
    socket.on('host:state', setHost)

    return () => {
      closed = true
      socket.close()
    }
  }, [code, role, token, attempt])

  const kick = useCallback(async (participantId: string): Promise<Result | { ok: false; error: RequestError }> => {
    const socket = socketRef.current
    if (!socket?.connected) return { ok: false, error: 'unreachable' }
    try {
      return await socket.timeout(TIMEOUT_MS).emitWithAck('host:kick', { participantId })
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }, [])

  const retry = useCallback(() => {
    setEnded(null)
    setAttempt((n) => n + 1)
  }, [])

  return { online, ended, room, self, host, kick, retry }
}

export function errorMessage(error: RequestError): string {
  switch (error) {
    case 'invalid_name':
      return `名前は1〜${MAX_NAME_LENGTH}文字で入力してください。`
    case 'room_not_found':
      return 'ルームが見つかりません。ルームコードを確かめてください。'
    case 'room_full':
      return `このルームは満員です（最大${MAX_PARTICIPANTS}人）。`
    case 'too_many_rooms':
      return '今はこれ以上ルームを作れません。時間をおいて試してください。'
    case 'participant_not_found':
      return 'この参加者は、すでに退出しています。'
    case 'unreachable':
      return 'サーバーにつながりません。通信を確かめて、もう一度試してください。'
    default:
      return 'うまくいきませんでした。もう一度試してください。'
  }
}
