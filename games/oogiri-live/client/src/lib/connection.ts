import { useCallback, useEffect, useRef, useState } from 'react'
import { io, type Socket } from 'socket.io-client'
import type {
  ClientToServerEvents,
  ErrorCode,
  HostState,
  LikeTotal,
  Result,
  Role,
  RoomState,
  SelfState,
  ServerToClientEvents,
  SessionEndReason,
} from '../../../shared/protocol.ts'
import { MAX_NAME_LENGTH, MAX_PARTICIPANTS, MAX_TEXT_LENGTH, MAX_UNUSED_QUESTIONS, MIN_PLAYERS } from '../../../shared/rules.ts'
import { followParty, isSameGame, registerRoom } from './next.ts'
import { loadToken } from './tokens.ts'
import { useWakeLock } from './wakeLock.ts'

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>
export type RequestError = ErrorCode | 'unreachable'

/** 参加したあとに使う操作 */
type RequestEvent = Exclude<keyof ClientToServerEvents, 'room:create' | 'room:check' | 'room:move' | 'room:join'>
type RequestResult<E extends RequestEvent> =
  | Parameters<NonNullable<Parameters<ClientToServerEvents[E]>[1]>>[0]
  | { ok: false; error: RequestError }
export type SendRequest = <E extends RequestEvent>(
  event: E,
  payload: Parameters<ClientToServerEvents[E]>[0],
) => Promise<RequestResult<E>>

const TIMEOUT_MS = 10_000

const openSocket = (): AppSocket =>
  io({
    path: `${import.meta.env.BASE_URL}socket.io`,
    transports: ['websocket', 'polling'],
    // WebSocket でつながらないときに、次の方式を試す
    tryAllTransports: true,
    reconnectionDelayMax: 3000,
    forceNew: true,
  })

/** 1回だけやりとりする。部屋の作成と、初めての参加に使う */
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
  requestOnce(async (socket) => {
    const result = await socket.timeout(TIMEOUT_MS).emitWithAck('room:create', {})
    const previous = result.ok ? await registerRoom(result.code) : null
    if (isSameGame(previous)) {
      // 同じゲームで作り直したときは、前の部屋の通信が切れないので、移るように知らせる
      const token = loadToken('host', previous.room)
      if (token) await socket.timeout(TIMEOUT_MS).emitWithAck('room:move', { code: previous.room, token }).catch(() => {})
    }
    return result
  })

/** 名前を聞く前に、部屋があるかを確かめる */
export const checkRoom = (code: string) =>
  requestOnce((socket) => socket.timeout(TIMEOUT_MS).emitWithAck('room:check', { code }))

export const joinAsNewParticipant = (code: string, name: string) =>
  requestOnce((socket) =>
    socket.timeout(TIMEOUT_MS).emitWithAck('room:join', { code, role: 'participant', name }),
  )

interface AnyEmitter {
  emitWithAck(event: string, payload: object): Promise<unknown>
}

interface Deadline {
  step: number
  /** performance.now() での時刻 */
  at: number
}

/**
 * 届いた残り時間を、この端末での終わりの時刻に直す。
 * 通信の遅れの分だけ遅い時刻になるので、同じ段階では、いちばん早い値を使う。
 */
function nextDeadline(previous: Deadline | null, state: RoomState): Deadline | null {
  if (state.remainingMs === undefined) return null
  const at = performance.now() + state.remainingMs
  return { step: state.step, at: previous?.step === state.step ? Math.min(previous.at, at) : at }
}

/** 大画面の演出の進み具合。時刻は performance.now() でのもの */
export interface ShowClock {
  key: string
  /** 終わったあとに開いた画面では -Infinity */
  startedAt: number
  /** 終わったか、とばされたことが届いた時刻 */
  doneAt: number | null
}

/** 途中で開いたり、つなぎ直したりしても、届いた経過時間に合わせて続きから進める */
function nextShow(previous: ShowClock | null, state: RoomState): ShowClock {
  const key = [state.phase, state.round?.id, state.presenting?.answerId].join(':')
  const same = previous?.key === key ? previous : null
  const now = performance.now()
  if (state.showElapsedMs === undefined) {
    if (same) return same.doneAt === null ? { ...same, doneAt: now } : same
    return { key, startedAt: -Infinity, doneAt: now }
  }
  // 通信の遅れの分だけ遅い時刻になるので、いちばん早い値を使う
  const startedAt = now - state.showElapsedMs
  return { key, startedAt: same ? Math.min(same.startedAt, startedAt) : startedAt, doneAt: null }
}

/** 部屋がなくなったか、初めからなかった */
export const isRoomLost = (reason: string | null) => reason === 'room_not_found' || reason === 'room_closed'

/** 部屋との接続を保つ。切れたら自動でつなぎ直し、同じトークンで復帰する */
export function useRoomConnection(input: { code: string; role: Role; token?: string }) {
  const { code, role, token } = input
  const socketRef = useRef<AppSocket | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [online, setOnline] = useState(false)
  const [ended, setEnded] = useState<SessionEndReason | ErrorCode | null>(null)
  const [room, setRoom] = useState<RoomState | null>(null)
  const [self, setSelf] = useState<SelfState | null>(null)
  const [host, setHost] = useState<HostState | null>(null)
  const [likeTotal, setLikeTotal] = useState<LikeTotal | null>(null)
  const [deadline, setDeadline] = useState<Deadline | null>(null)
  const [show, setShow] = useState<ShowClock | null>(null)

  useEffect(() => {
    const socket = openSocket()
    socketRef.current = socket
    let closed = false
    const follower = role === 'host' ? null : followParty(role === 'screen' ? 'projector' : 'player', code)

    const end = (reason: SessionEndReason | ErrorCode) => {
      if (closed) return
      closed = true
      socket.close()
      setOnline(false)
      setEnded(reason)
      if (isRoomLost(reason)) follower?.gone()
    }

    socket.on('connect', async () => {
      try {
        const result = await socket.timeout(TIMEOUT_MS).emitWithAck('room:join', { code, role, token })
        if (closed) return
        if (!result.ok) return end(result.error)
        setOnline(true)
        follower?.online()
      } catch {
        // 返事が来ないときは、つなぎ直して参加からやり直す
        if (!closed && socket.connected) socket.disconnect().connect()
      }
    })
    socket.on('disconnect', () => {
      if (closed) return
      setOnline(false)
      follower?.offline()
    })
    socket.on('connect_error', () => follower?.offline())
    socket.on('room:moved', () => follower?.moved())
    socket.on('session:end', end)
    socket.on('room:state', (state) => {
      setRoom(state)
      setDeadline((previous) => nextDeadline(previous, state))
      setShow((previous) => nextShow(previous, state))
    })
    socket.on('like:total', setLikeTotal)
    socket.on('self:state', setSelf)
    socket.on('host:state', setHost)

    // ブラウザは離れた画面を「戻る」のために残し、通信もつないだままにすることがある。
    // 司会が離れたことがサーバーに伝わるように、自分で切り、戻ったらつなぎ直す
    const leave = () => role === 'host' && socket.disconnect()
    const comeBack = (event: PageTransitionEvent) => role === 'host' && event.persisted && !closed && socket.connect()
    window.addEventListener('pagehide', leave)
    window.addEventListener('pageshow', comeBack)

    return () => {
      window.removeEventListener('pagehide', leave)
      window.removeEventListener('pageshow', comeBack)
      closed = true
      follower?.stop()
      socket.close()
    }
  }, [code, role, token, attempt])

  const send = useCallback(async (event: RequestEvent, payload: object) => {
    const socket = socketRef.current
    // 切れている間に押した操作を、つながったあとで勝手に送らない
    if (!socket?.connected) return { ok: false, error: 'unreachable' }
    try {
      return await (socket.timeout(TIMEOUT_MS) as unknown as AnyEmitter).emitWithAck(event, payload)
    } catch {
      return { ok: false, error: 'unreachable' }
    }
  }, []) as SendRequest

  const retry = useCallback(() => {
    setEnded(null)
    setAttempt((n) => n + 1)
  }, [])

  // 一時的に通信が切れても、つなぎ直している間は続ける
  useWakeLock(room !== null && ended === null)

  const presenting = room?.presenting
  // 「いいね」の合計は、全体の状態より頻繁に届く
  const likes = presenting && likeTotal?.answerId === presenting.answerId ? likeTotal.total : (presenting?.likes ?? 0)
  return { online, ended, room, self, host, likes, deadline: deadline?.at ?? null, show, send, retry }
}

export function errorMessage(error: RequestError): string {
  switch (error) {
    case 'invalid_name':
      return `名前は1〜${MAX_NAME_LENGTH}文字で入力してください。`
    case 'room_not_found':
      return '部屋が見つかりません。部屋コードを確かめてください。'
    case 'room_full':
      return `この部屋は満員です（最大${MAX_PARTICIPANTS}人）。`
    case 'too_many_rooms':
      return '今はこれ以上部屋を作れません。時間をおいて試してください。'
    case 'name_taken':
      return 'この名前は、ほかの人が使っています。別の名前を入力してください。'
    case 'invalid_text':
      return `1〜${MAX_TEXT_LENGTH}文字で入力してください。`
    case 'too_many_questions':
      return `投稿できるのは${MAX_UNUSED_QUESTIONS}問までです。使われると、また投稿できます。`
    case 'question_not_found':
      return 'この質問は、もうありません。'
    case 'already_answered':
      return '回答はもう送られています。'
    case 'not_enough_players':
      return `接続中の参加者が${MIN_PLAYERS}人以上になると始められます。`
    case 'stale':
    case 'wrong_phase':
      return '進行が変わったため、この操作はできませんでした。'
    case 'participant_not_found':
      return 'この参加者は、すでに退出しています。'
    case 'unreachable':
      return 'サーバーにつながりません。通信を確かめて、もう一度試してください。'
    default:
      return 'うまくいきませんでした。もう一度試してください。'
  }
}
