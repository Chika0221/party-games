// 音の予約と停止。Web Audio の時計で予約するので、画面の描き直しが遅れても音はずれない。

import type { Cue, SoundName, SoundPlan } from './soundPlan.ts'

/** blocked は、ブラウザが画面への最初の操作を待って、音を止めている状態 */
export type SoundStatus = 'off' | 'loading' | 'blocked' | 'on' | 'error'

/** 大きさは音どうしのバランス。全体の音量は司会が変える */
const GAINS: Record<SoundName, number> = {
  key: 0.3,
  tick: 0.45,
  countdown: 0.6,
  timeUp: 0.6,
  like: 0.2,
  title: 0.9,
  row: 0.7,
  drumroll: 1,
  first: 0.75,
  applause: 0.45,
  noWinner: 0.9,
}

/** 遅れてもこの時間までは鳴らす。これより前の音は、途中から開いたときにまとめて鳴らないように捨てる */
const LATE_MS = 80
/** 題字は演出の始まりと同時なので、通信の遅れの分だけ長く待つ */
const TITLE_LATE_MS = 500
/** 届き直した時刻のずれがこれより小さければ、予約し直さない */
const SAME_ORIGIN_MS = 5
const FADE_S = 0.03
/** 「いいね」の音の間隔の下限。50人が連打しても、これより詰まらない */
const LIKE_GAP_MS = 140

interface Voice {
  cue: Cue
  source: AudioBufferSourceNode
  gain: GainNode
  startAt: number
}

export class SoundPlayer {
  status: SoundStatus = 'off'
  #createContext: () => AudioContext
  #load: (context: AudioContext) => Promise<Map<SoundName, AudioBuffer>>
  #now: () => number
  #context: AudioContext | null = null
  #master: GainNode | null = null
  #buffers = new Map<SoundName, AudioBuffer>()
  #volume = 0
  #plan: SoundPlan | null = null
  #voices = new Set<Voice>()
  #lastLikeAt = -Infinity
  #listeners = new Set<() => void>()
  /** 押し直しや破棄のあとに、前の読み込みの結果を使わないための番号 */
  #attempt = 0

  constructor(options: {
    createContext: () => AudioContext
    load: (context: AudioContext) => Promise<Map<SoundName, AudioBuffer>>
    now?: () => number
  }) {
    this.#createContext = options.createContext
    this.#load = options.load
    this.#now = options.now ?? (() => performance.now())
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener)
    return () => void this.#listeners.delete(listener)
  }
  getStatus = () => this.status

  #setStatus(status: SoundStatus) {
    this.status = status
    for (const listener of this.#listeners) listener()
  }

  /** 音を使えるようにする。操作の前に呼ぶとブラウザに止められるので、あとで unlock を呼ぶ */
  async enable() {
    if (this.status !== 'off' && this.status !== 'error') return
    const attempt = ++this.#attempt
    this.#setStatus('loading')
    try {
      if (!this.#context) {
        const context = this.#createContext()
        this.#context = context
        this.#master = context.createGain()
        this.#master.gain.value = this.#volume
        this.#master.connect(context.destination)
        // 電話や省電力などで止められている間に過ぎた音は、戻っても鳴らさない
        context.addEventListener('statechange', () => this.resync())
      }
      const context = this.#context
      // 止められている間は、許されるまで返事が来ない。先に音を読み込んでおく
      const resumed = context.resume()
      resumed.catch(() => {})
      if (this.#buffers.size === 0) {
        const buffers = await this.#load(context)
        if (buffers.size === 0) throw new Error('効果音を1つも読み込めませんでした')
        this.#buffers = buffers
      }
      if (attempt !== this.#attempt) return
      if (context.state !== 'running') {
        this.#setStatus('blocked')
        await resumed
        if (attempt !== this.#attempt) return
      }
      this.#setStatus('on')
      this.resync()
    } catch (error) {
      console.warn('効果音を使えません', error)
      if (attempt === this.#attempt) this.#setStatus('error')
    }
  }

  /** 画面が操作されたときに、その処理の中から呼ぶ */
  unlock() {
    if (this.status === 'loading' || this.status === 'blocked') void this.#context?.resume().catch(() => {})
  }

  /** この大画面の音を止める。もう一度 enable を呼ぶと戻る */
  disable() {
    this.#attempt++
    this.#stop(() => true)
    this.#setStatus('off')
  }

  dispose() {
    this.disable()
    void this.#context?.close().catch(() => {})
    this.#context = null
    this.#master = null
    // 音は AudioContext をまたいで使えるので、読み込み直さなくてよい
  }

  setVolume({ muted, volume }: { muted: boolean; volume: number }) {
    // 耳で感じる大きさの変わり方に近づける
    this.#volume = muted ? 0 : (volume / 100) ** 2
    if (this.#context) this.#master?.gain.setTargetAtTime(this.#volume, this.#context.currentTime, 0.02)
  }

  /** 今の場面の音を予約する。同じ場面が届き直したときは、鳴っている音を切らずに時刻だけを合わせる */
  setPlan(plan: SoundPlan | null) {
    const previous = this.#plan
    this.#plan = plan
    if (plan?.key !== previous?.key) this.#stop(() => true)
    else if (plan && previous && Math.abs(plan.origin - previous.origin) < SAME_ORIGIN_MS) {
      // 小さなずれが積み重なっても気づけるように、予約したときの時刻を残す
      this.#plan = { ...plan, origin: previous.origin }
      return
    }
    this.resync()
  }

  /** まだ鳴っていない予約を捨て、今の時刻から数え直す */
  resync() {
    const context = this.#context
    if (!context) return
    const isWaiting = (voice: Voice) => voice.startAt > context.currentTime
    this.#stop((voice) => isWaiting(voice) && this.#isPlanned(voice))
    const plan = this.#plan
    if (!plan || this.status !== 'on' || context.state !== 'running') return
    const playing = new Set([...this.#voices].map((voice) => voice.cue.at + voice.cue.sound))
    for (const cue of plan.cues) {
      const wait = plan.origin + cue.at - this.#now()
      const late = cue.sound === 'title' ? TITLE_LATE_MS : LATE_MS
      if (wait < -late || playing.has(cue.at + cue.sound)) continue
      this.#start(cue, context.currentTime + Math.max(0, wait) / 1000, plan.origin)
    }
  }

  /** 場面の予定とは別に、今すぐ1回鳴らす */
  playNow(sound: SoundName, rate = 1) {
    const context = this.#context
    if (!context || this.status !== 'on' || context.state !== 'running') return
    this.#start({ sound, at: NaN }, context.currentTime, 0, rate)
  }

  playLike() {
    const now = this.#now()
    if (now - this.#lastLikeAt < LIKE_GAP_MS) return
    this.#lastLikeAt = now
    // 同じ音の連続に聞こえないように、高さを少し変える
    this.playNow('like', 0.9 + Math.random() * 0.35)
  }

  #isPlanned = (voice: Voice) => !Number.isNaN(voice.cue.at)

  #start(cue: Cue, startAt: number, origin: number, rate = 1) {
    const context = this.#context
    const buffer = this.#buffers.get(cue.sound)
    // 読み込めなかった音だけを鳴らさない
    if (!context || !this.#master || !buffer) return
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = buffer
    source.playbackRate.value = rate
    gain.gain.value = GAINS[cue.sound]
    source.connect(gain).connect(this.#master)
    const voice = { cue, source, gain, startAt }
    source.onended = () => {
      this.#voices.delete(voice)
      gain.disconnect()
    }
    this.#voices.add(voice)
    source.start(startAt)
    if (cue.until !== undefined) {
      const stopAt = Math.max(startAt, context.currentTime + (origin + cue.until - this.#now()) / 1000)
      gain.gain.setValueAtTime(GAINS[cue.sound], Math.max(startAt, stopAt - FADE_S))
      gain.gain.linearRampToValueAtTime(0, stopAt)
      source.stop(stopAt)
    }
  }

  #stop(matches: (voice: Voice) => boolean) {
    const now = this.#context?.currentTime ?? 0
    for (const voice of [...this.#voices]) {
      if (!matches(voice)) continue
      this.#voices.delete(voice)
      if (voice.startAt > now) {
        voice.source.stop()
        voice.gain.disconnect()
        continue
      }
      // 鳴っている途中で切ると雑音が出るので、短く消す
      voice.gain.gain.cancelScheduledValues(now)
      voice.gain.gain.setTargetAtTime(0, now, FADE_S / 3)
      voice.source.stop(now + FADE_S * 2)
    }
  }
}
