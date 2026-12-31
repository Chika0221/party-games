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
  setScreenAudible,
  setSound,
  type Participant,
  type Room,
} from './game/room.ts'
import { RoomStore } from './game/roomStore.ts'
import {
  advanceByClock,
  advanceByHost,
  DEFAULT_TIMINGS,
  nextClockAt,
  resumeClock,
  postQuestion,
  removeQuestion,
  setExcluded,
  setLikes,
  setSide,
  startRound,
  submitAnswer,
  type Timings,
} from './game/round.ts'
import { toHostState, toLikeTotal, toRoomState, toScreenState, toSelfState } from './game/views.ts'

/** この時間内に起きた変化は、1回の配信にまとめる */
const BROADCAST_INTERVAL_MS = 100
/** 「いいね」の合計を配信する間隔 */
const LIKE_BROADCAST_INTERVAL_MS = 150
const SWEEP_INTERVAL_MS = 60 * 1000
const MAX_TOKEN_LENGTH = 100

interface SocketData {
  session?: { room: Room; role: Role; participant?: Participant }
  createdRoom?: boolean
  /** 最後に送った self:state。変わっていなければ送らない */
  lastSelf?: string
}

export interface RealtimeOptions {
  /** ハブから動かすときの /ゲーム名。単独なら空 */
  basePath?: string
  store?: RoomStore
  /** 部屋が変わるたびに呼ぶ。最新の部屋を取り出す関数を渡す */
  onChange?: (getRooms: () => Iterable<Room>) => void
  /** テストで待ち時間を短くするときに渡す */
  timings?: Partial<Timings>
}

interface RoomTimers {
  broadcast?: NodeJS.Timeout
  likes?: NodeJS.Timeout
  clock?: { at: number; timer: NodeJS.Timeout }
}
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>

const newSecret = () => randomBytes(24).toString('base64url')
const newPublicId = () => randomBytes(9).toString('base64url')
const newRoomCode = () =>
  Array.from({ length: ROOM_CODE_LENGTH }, () => ROOM_CODE_ALPHABET[randomInt(ROOM_CODE_ALPHABET.length)]).join('')
const secureRandom = () => randomInt(2 ** 32) / 2 ** 32
const channel = (room: Room, role: Role) => `${room.code}:${role}`
const fail = (error: ErrorCode) => ({ ok: false, error }) as const

export function attachRealtime(httpServer: HttpServer, options: RealtimeOptions = {}) {
  const store = options.store ?? new RoomStore()
  const timings = { ...DEFAULT_TIMINGS, ...options.timings }
  const save = () => options.onChange?.(() => store.all())
  const io: AppServer = new Server(httpServer, {
    path: `${options.basePath ?? ''}/socket.io`,
    serveClient: false,
    maxHttpBufferSize: 16 * 1024,
    // スマホの通信が切れたことに、最長25秒ほどで気づけるようにする
    pingInterval: 15_000,
    pingTimeout: 10_000,
  })

  /** 動いているタイマー。部屋を片付けるときと終了時に、まとめて止める */
  const roomTimers = new Map<Room, RoomTimers>()

  function timersOf(room: Room): RoomTimers {
    let timers = roomTimers.get(room)
    if (!timers) roomTimers.set(room, (timers = {}))
    return timers
  }

  function clearTimers(room: Room) {
    const timers = roomTimers.get(room)
    clearTimeout(timers?.broadcast)
    clearTimeout(timers?.likes)
    clearTimeout(timers?.clock?.timer)
    roomTimers.delete(room)
  }

  function broadcastSoon(room: Room) {
    const timers = timersOf(room)
    timers.broadcast ??= setTimeout(() => {
      timers.broadcast = undefined
      const now = Date.now()
      for (const participant of room.participants.values()) sendSelf(room, participant)
      io.to(channel(room, 'participant')).emit('room:state', toRoomState(room, now, 'participant'))
      io.to(channel(room, 'host')).emit('room:state', toRoomState(room, now, 'host'))
      io.to(channel(room, 'screen')).emit('room:state', toScreenState(room, now))
      io.to(channel(room, 'host')).emit('host:state', toHostState(room))
    }, BROADCAST_INTERVAL_MS)
  }

  function broadcastLikesSoon(room: Room) {
    const timers = timersOf(room)
    timers.likes ??= setTimeout(() => {
      timers.likes = undefined
      const total = toLikeTotal(room)
      if (!total) return
      io.to([channel(room, 'participant'), channel(room, 'host'), channel(room, 'screen')]).emit('like:total', total)
    }, LIKE_BROADCAST_INTERVAL_MS)
  }

  function sendSelf(room: Room, participant: Participant) {
    const socket = participant.connectionId && io.sockets.sockets.get(participant.connectionId)
    if (!socket) return
    const state = toSelfState(room, participant)
    const json = JSON.stringify(state)
    if (socket.data.lastSelf === json) return
    socket.data.lastSelf = json
    socket.emit('self:state', state)
  }

  /** 今の段階か演出の終わりに合わせて、タイマーを掛け直す。部屋ごとに1つだけで、中身は時間が来たときの状態で決まる */
  function scheduleClock(room: Room) {
    const timers = timersOf(room)
    const at = nextClockAt(room)
    if (timers.clock?.at === at) return
    clearTimeout(timers.clock?.timer)
    timers.clock = undefined
    if (at === null) return
    const timer = setTimeout(
      () => {
        timers.clock = undefined
        advanceByClock(room, Date.now(), timings)
        // 少し早く呼ばれて進まなかった場合も、ここで掛け直される
        changed(room)
      },
      Math.max(0, at - Date.now()),
    )
    timers.clock = { at, timer }
  }

  /** 部屋の状態が変わったあとに呼ぶ */
  function changed(room: Room) {
    scheduleClock(room)
    broadcastSoon(room)
    save()
  }

  /** 司会や参加者の操作で変わったときに呼び、部屋の期限を延ばす */
  function touch(room: Room) {
    room.lastActiveAt = Date.now()
    changed(room)
  }

  function endSession(connectionId: string | null, reason: SessionEndReason) {
    const socket = connectionId && io.sockets.sockets.get(connectionId)
    if (!socket) return
    socket.data.session = undefined
    socket.emit('session:end', reason)
    socket.disconnect(true)
  }

  function create(socket: AppSocket): Result<{ code: string; token: string }> {
    // 1つの接続で作れるのは1部屋まで。繰り返し送って上限を埋めるのを防ぐ
    if (socket.data.createdRoom || socket.data.session) return fail('invalid_request')
    const room = store.create({ newCode: newRoomCode, hostToken: newSecret(), now: Date.now() })
    if (!room) return fail('too_many_rooms')
    socket.data.createdRoom = true
    save()
    return { ok: true, code: room.code, token: room.hostToken }
  }

  function checkRoom(request: Record<string, unknown>): Result {
    const code = normalizeRoomCode(request.code)
    return code && store.get(code) ? { ok: true } : fail('room_not_found')
  }

  function announceMove(request: Record<string, unknown>): Result {
    const code = normalizeRoomCode(request.code)
    const room = code && store.get(code)
    if (!room) return fail('room_not_found')
    if (request.token !== room.hostToken) return fail('invalid_token')
    // 司会の画面が残っていれば、まだ続けているかもしれない
    if (!room.hostConnectionId) io.to([channel(room, 'participant'), channel(room, 'screen')]).emit('room:moved')
    return { ok: true }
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

    const enter = (participant?: Participant) => {
      socket.data.session = { room, role, participant }
      void socket.join(channel(room, role))
      changed(room)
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
      enter(result.participant)
      sendSelf(room, result.participant)
      return { ok: true, token }
    }
    const result = addParticipant(room, {
      id: newPublicId(),
      token: newSecret(),
      name,
      connectionId: socket.id,
    })
    if (!result.ok) return result
    room.lastActiveAt = Date.now()
    enter(result.participant)
    sendSelf(room, result.participant)
    return { ok: true, token: result.participant.token }
  }

  function kick(room: Room, request: Record<string, unknown>): Result {
    if (typeof request.participantId !== 'string') return fail('invalid_request')
    const kicked = kickParticipant(room, request.participantId)
    if (!kicked) return fail('participant_not_found')
    endSession(kicked.connectionId, 'kicked')
    return { ok: true }
  }

  /** 司会の操作。成功したら配信する */
  function asHost(socket: AppSocket, action: (room: Room) => Result): Result {
    const session = socket.data.session
    if (session?.role !== 'host') return fail('forbidden')
    const result = action(session.room)
    if (result.ok) touch(session.room)
    return result
  }

  function asParticipant<T>(socket: AppSocket, action: (room: Room, participant: Participant) => Result<T>): Result<T> {
    const session = socket.data.session
    if (!session?.participant) return fail('forbidden')
    return action(session.room, session.participant)
  }

  function like(room: Room, participant: Participant, request: Record<string, unknown>): Result {
    const result = setLikes(room, participant, { answerId: request.answerId, count: request.count, now: Date.now() })
    if (result.ok) {
      room.lastActiveAt = Date.now()
      broadcastLikesSoon(room)
      save()
    }
    return result
  }

  io.on('connection', (socket) => {
    /** どんな値が届いてもプロセスを落とさず、結果を ack で返す */
    const handle = (event: keyof ClientToServerEvents, handler: (request: Record<string, unknown>) => Result) => {
      socket.on(event, (...args: unknown[]) => {
        const ack = args.at(-1)
        const request = args[0]
        let result: Result
        try {
          // タイマーより先に操作が届いても、時間切れを正しく判定する
          const room = socket.data.session?.room
          if (room && advanceByClock(room, Date.now(), timings)) changed(room)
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
    handle('room:check', checkRoom)
    handle('room:move', announceMove)
    handle('room:join', (request) => join(socket, request))
    const handleHost = (event: keyof ClientToServerEvents, action: (room: Room, request: Record<string, unknown>) => Result) =>
      handle(event, (request) => asHost(socket, (room) => action(room, request)))
    const handleParticipant = (
      event: keyof ClientToServerEvents,
      action: (room: Room, participant: Participant, request: Record<string, unknown>) => Result,
    ) =>
      handle(event, (request) =>
        asParticipant(socket, (room, participant) => {
          const result = action(room, participant, request)
          if (result.ok) touch(room)
          return result
        }),
      )

    handleParticipant('question:post', (room, participant, { text }) =>
      postQuestion(room, participant, { id: newPublicId(), text }),
    )
    handleParticipant('side:set', (room, participant, { round, side }) => setSide(room, participant, { round, side }))
    handleParticipant('answer:submit', (room, participant, { round, text }) =>
      submitAnswer(room, participant, { id: newPublicId(), round, text, now: Date.now() }),
    )
    // 連打のたびに全体の状態を送らないよう、合計だけを別に配信する
    handle('like:set', (request) => asParticipant(socket, (room, participant) => like(room, participant, request)))

    handle('screen:sound', ({ enabled }) => {
      const session = socket.data.session
      if (session?.role !== 'screen') return fail('forbidden')
      const result = setScreenAudible(session.room, socket.id, enabled)
      if (result.ok) broadcastSoon(session.room)
      return result
    })

    handleHost('host:set-sound', (room, { muted, volume }) => setSound(room, { muted, volume }))
    handleHost('host:kick', kick)
    handleHost('host:remove-question', (room, { questionId }) => removeQuestion(room, questionId))
    handleHost('host:start-round', (room, { step, questionId, text }) =>
      startRound(room, { step, questionId, text, now: Date.now() }, timings),
    )
    handleHost('host:exclude', (room, { answerId, excluded }) => setExcluded(room, { answerId, excluded }))
    handleHost('host:advance', (room, { step, action }) =>
      advanceByHost(room, { step, action, now: Date.now(), random: secureRandom }, timings),
    )

    socket.on('disconnect', () => {
      const room = socket.data.session?.room
      if (room && detach(room, socket.id)) changed(room)
    })
  })

  function sweep() {
    const removed = store.sweep(Date.now())
    for (const room of removed) {
      clearTimers(room)
      for (const id of connectionIds(room)) endSession(id, 'room_closed')
    }
    if (removed.length > 0) save()
  }
  const sweepTimer = setInterval(sweep, SWEEP_INTERVAL_MS)

  // ファイルから読み込んだ部屋の続きを始める
  sweep()
  for (const room of store.all()) {
    resumeClock(room, Date.now(), timings)
    scheduleClock(room)
  }

  return {
    /** 全接続を閉じ、HTTP サーバーも閉じる */
    async close() {
      clearInterval(sweepTimer)
      await io.close()
      // 切断の処理で新しいタイマーが掛かるので、接続を閉じたあとに止める
      for (const room of [...roomTimers.keys()]) clearTimers(room)
    },
  }
}
