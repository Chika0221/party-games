// Socket.IO とゲームの状態をつなぐ層。受信値の検証、配信、接続の管理を行う。

import { randomBytes, randomInt } from 'node:crypto'
import type { Server as HttpServer } from 'node:http'
import { Server, type Socket } from 'socket.io'
import type {
  ClientToServerEvents,
  ErrorCode,
  Result,
  Role,
  ServerToClientEvents,
  SessionEndReason,
} from '../shared/protocol.ts'
import { normalizeRoomCode, ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../shared/rules.ts'
import {
  addParticipant,
  attachHost,
  connectionIds,
  detach,
  kickParticipant,
  resumeParticipant,
  toHostState,
  toRoomState,
  toScreenState,
  toSelfState,
  type Room,
} from './game/room.ts'
import { RoomStore } from './game/roomStore.ts'

/** この時間内に起きた変化は、1回の配信にまとめる */
const BROADCAST_INTERVAL_MS = 100
const SWEEP_INTERVAL_MS = 60 * 1000
const MAX_TOKEN_LENGTH = 100

interface SocketData {
  session?: { room: Room; role: Role }
  createdRoom?: boolean
}
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const newSecret = () => randomBytes(24).toString('base64url')
const newPublicId = () => randomBytes(9).toString('base64url')
const newRoomCode = () =>
  Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('')
const channel = (room: Room, role: Role) => `${room.code}:${role}`
const fail = (error: ErrorCode) => ({ ok: false, error }) as const

export function attachRealtime(httpServer: HttpServer, store = new RoomStore()) {
  const io: AppServer = new Server(httpServer, {
    serveClient: false,
    maxHttpBufferSize: 16 * 1024,
    // スマホの通信が切れたことに、最長25秒ほどで気づけるようにする
    pingInterval: 15_000,
    pingTimeout: 10_000,
  })

  const pending = new Map<Room, NodeJS.Timeout>()

  function broadcastSoon(room: Room) {
    if (pending.has(room)) return
    pending.set(
      room,
      setTimeout(() => {
        pending.delete(room)
        io.to([channel(room, 'participant'), channel(room, 'host')]).emit('room:state', toRoomState(room))
        io.to(channel(room, 'screen')).emit('room:state', toScreenState(room))
        io.to(channel(room, 'host')).emit('host:state', toHostState(room))
      }, BROADCAST_INTERVAL_MS),
    )
  }

  function touch(room: Room) {
    room.lastActiveAt = Date.now()
    broadcastSoon(room)
  }

  function endSession(connectionId: string | null, reason: SessionEndReason) {
    const socket = connectionId && io.sockets.sockets.get(connectionId)
    if (!socket) return
    socket.data.session = undefined
    socket.emit('session:end', reason)
    socket.disconnect(true)
  }

  function create(socket: AppSocket): Result<{ code: string; token: string }> {
    // 1つの接続で作れるのは1ルームまで。繰り返し送って上限を埋めるのを防ぐ
    if (socket.data.createdRoom || socket.data.session) return fail('invalid_request')
    const room = store.create({ newCode: newRoomCode, hostToken: newSecret(), now: Date.now() })
    if (!room) return fail('too_many_rooms')
    socket.data.createdRoom = true
    return { ok: true, code: room.code, token: room.hostToken }
  }

  function join(socket: AppSocket, request: Record<string, unknown>): Result<{ token?: string }> {
    const { role, name, token } = request
    if (socket.data.session) return fail('invalid_request')
    if (role !== 'host' && role !== 'participant' && role !== 'screen') return fail('invalid_request')
    if (token !== undefined && (typeof token !== 'string' || token.length > MAX_TOKEN_LENGTH)) {
      return fail('invalid_request')
    }
    const code = normalizeRoomCode(request.code)
    if (!code) return fail('invalid_request')
    const room = store.get(code)
    if (!room) return fail('room_not_found')

    const enter = () => {
      socket.data.session = { room, role }
      void socket.join(channel(room, role))
      touch(room)
    }

    if (role === 'screen') {
      room.screenConnectionIds.add(socket.id)
      enter()
      return { ok: true }
    }
    if (role === 'host') {
      const result = attachHost(room, token, socket.id)
      if (!result.ok) return result
      endSession(result.previous, 'replaced')
      enter()
      return { ok: true }
    }
    if (token !== undefined) {
      const result = resumeParticipant(room, token, socket.id)
      if (!result.ok) return result
      endSession(result.previous, 'replaced')
      enter()
      socket.emit('self:state', toSelfState(result.participant))
      return { ok: true, token }
    }
    const result = addParticipant(room, {
      id: newPublicId(),
      token: newSecret(),
      name,
      connectionId: socket.id,
    })
    if (!result.ok) return result
    enter()
    socket.emit('self:state', toSelfState(result.participant))
    return { ok: true, token: result.participant.token }
  }

  function kick(socket: AppSocket, request: Record<string, unknown>): Result {
    const session = socket.data.session
    if (session?.role !== 'host') return fail('forbidden')
    if (typeof request.participantId !== 'string') return fail('invalid_request')
    const kicked = kickParticipant(session.room, request.participantId)
    if (!kicked) return fail('participant_not_found')
    endSession(kicked.connectionId, 'kicked')
    touch(session.room)
    return { ok: true }
  }

  io.on('connection', (socket) => {
    /** どんな値が届いてもプロセスを落とさず、結果を ack で返す */
    const handle = (event: keyof ClientToServerEvents, handler: (request: Record<string, unknown>) => Result) => {
      socket.on(event, (...args: unknown[]) => {
        const ack = args.at(-1)
        const request = args[0]
        let result: Result
        try {
          result =
            typeof request === 'object' && request !== null && !Array.isArray(request)
              ? handler(request as Record<string, unknown>)
              : fail('invalid_request')
        } catch (error) {
          console.error(`${event} の処理に失敗しました`, error)
          result = fail('server_error')
        }
        if (typeof ack === 'function') ack(result)
      })
    }

    handle('room:create', () => create(socket))
    handle('room:join', (request) => join(socket, request))
    handle('host:kick', (request) => kick(socket, request))

    socket.on('disconnect', () => {
      const room = socket.data.session?.room
      if (room && detach(room, socket.id)) touch(room)
    })
  })

  const sweepTimer = setInterval(() => {
    for (const room of store.sweep(Date.now())) {
      for (const id of connectionIds(room)) endSession(id, 'room_closed')
    }
  }, SWEEP_INTERVAL_MS)

  return {
    /** 全接続を閉じ、HTTP サーバーも閉じる */
    async close() {
      clearInterval(sweepTimer)
      for (const timer of pending.values()) clearTimeout(timer)
      pending.clear()
      await io.close()
    },
  }
}
