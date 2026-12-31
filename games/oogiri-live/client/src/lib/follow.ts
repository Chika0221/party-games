// 参加者と大画面が、司会の次の部屋へ移る判断。ブラウザのことは知らない。
// party-kit は読み込めないので写しを持つ。packages/party-kit/client/follow.mjs と同じ決まりにする。

export interface Place {
  game: string
  room: string
}

/** ハブの答え */
export interface Answer {
  /** ハブが、この部屋の集まりを覚えているか */
  known: boolean
  /** 部屋を作ったときのゲームが終わったか */
  ended: boolean
  /** 同じ集まりの、いま開ける別の部屋 */
  next: Place | null
}

export interface Situation {
  online: boolean
  /** 部屋がなくなった */
  gone: boolean
  /** 司会が同じゲームで部屋を作り直した */
  moved: boolean
}

export interface Decision {
  go: Place | null
  /** 「準備しています」と出すか */
  waiting: boolean
  /** null なら、もう聞かない */
  askAfter: number | null
}

export const ASK_MS = 4000
/** 終わったゲームが起動し直され、元の部屋につながっている間 */
export const SLOW_ASK_MS = 15_000
/** 聞き続ける時間。無料プランのサーバーを、開いたままの画面が起こし続けないようにする */
export const GIVE_UP_MS = 60 * 60_000

/** 移り先として使ってよい形か。ほかのサイトや、知らない場所へは移らない */
export function isPlace(place: unknown): place is Place {
  const { game, room } = (place ?? {}) as Partial<Place>
  return typeof game === 'string' && /^[a-z][a-z0-9-]*$/.test(game) && typeof room === 'string' && /^[A-Z0-9]{4}$/.test(room)
}

/** 一時的に通信が切れただけなら、ゲームは終わっていないので移らない */
export function decide({ online, gone, moved }: Situation, answer: Answer): Decision {
  if (!answer.known) return { go: null, waiting: false, askAfter: null }
  const over = gone || moved || answer.ended
  if (over && isPlace(answer.next)) return { go: answer.next, waiting: false, askAfter: null }
  if (!online || gone) return { go: null, waiting: over, askAfter: ASK_MS }
  return { go: null, waiting: false, askAfter: over ? SLOW_ASK_MS : null }
}

/** 部屋がなくなったか、通信が切れたときだけ、ハブに次の部屋を聞く */
export function createFollower(options: {
  ask: () => Promise<Answer>
  go: (place: Place) => void
  onWaiting: (waiting: boolean) => void
  /** 画面が裏にある間は聞かない */
  isHidden: () => boolean
}) {
  const { ask, go, onWaiting, isHidden } = options
  const situation: Situation = { online: true, gone: false, moved: false }
  let active = false
  let asking = false
  let again = false
  let stopped = false
  let until = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function rest() {
    active = false
    onWaiting(false)
  }

  async function tick(): Promise<void> {
    clearTimeout(timer)
    if (stopped || !active || isHidden()) return
    if (Date.now() >= until) return rest()
    if (asking) {
      again = true
      return
    }
    asking = true
    const answer = await ask().catch(() => null)
    asking = false
    if (stopped) return
    if (again) {
      // 聞いている間に様子が変わったので、古い答えは使わない
      again = false
      return tick()
    }
    const decision = answer && decide(situation, answer)
    if (decision?.go) {
      stopped = true
      return go(decision.go)
    }
    if (decision?.askAfter === null) return rest()
    if (decision) onWaiting(decision.waiting)
    timer = setTimeout(tick, decision?.askAfter ?? ASK_MS)
  }

  function update(change: Partial<Situation>) {
    Object.assign(situation, change)
    if (!active) until = Date.now() + GIVE_UP_MS
    active = true
    void tick()
  }

  return {
    offline() {
      if (situation.online) update({ online: false })
    },
    /** 切れたあとでつながったとき。初めてつながったときは、何もしない */
    online() {
      if (!situation.online) update({ online: true })
    },
    gone() {
      if (!situation.gone) update({ gone: true })
    },
    moved: () => update({ moved: true }),
    /** 画面が表に戻った */
    wake() {
      if (!active) return
      until = Date.now() + GIVE_UP_MS
      void tick()
    },
    stop() {
      stopped = true
      clearTimeout(timer)
      onWaiting(false)
    },
  }
}
