// どの音を、いつ鳴らすか。時刻は大画面の表示と同じ時間割（shared/timeline.ts）から決める。

import type { RoomState } from '../../../../shared/protocol.ts'
import { answerTimeline, questionTimeline, revealTimeline, SCREEN_RANKING_SIZE } from '../../../../shared/timeline.ts'
import type { ShowClock } from '../../lib/connection.ts'

export type SoundName =
  | 'key'
  | 'tick'
  | 'countdown'
  | 'timeUp'
  | 'like'
  | 'title'
  | 'row'
  | 'drumroll'
  | 'first'
  | 'applause'
  | 'noWinner'

export interface Cue {
  sound: SoundName
  /** 基準の時刻からのミリ秒 */
  at: number
  /** この時刻が来たら、途中でも止める */
  until?: number
}

export interface SoundPlan {
  /** 場面が変わると変わる値。変わったら、前の場面の音はすべて止める */
  key: string
  cues: Cue[]
  /** 基準の時刻。performance.now() でのもの */
  origin: number
}

/** 文字の音の間隔の下限。長い文で文字が速く出るときは間引く */
const MIN_CHAR_GAP_MS = 60
/** 秒読みを始める残り秒数 */
const COUNTDOWN_SECONDS = 5
/** 演出の終わりの知らせが通信の揺れで少し早く届いても、とばされたとはみなさない */
const SKIP_MARGIN_MS = 300

function charCues(sound: SoundName, chars: readonly string[], at: readonly number[]): Cue[] {
  const cues: Cue[] = []
  chars.forEach((char, i) => {
    if (char.trim() === '') return
    const previous = cues.at(-1)
    if (!previous || at[i]! - previous.at >= MIN_CHAR_GAP_MS) cues.push({ sound, at: at[i]! })
  })
  return cues
}

function revealCues(ranks: readonly (number | null)[]): Cue[] {
  if (ranks.length === 0) return []
  const { at, drumAt, topAt, nameAt } = revealTimeline(ranks)
  const rows = ranks.flatMap((rank, i): Cue[] => (rank === 1 ? [] : [{ sound: 'row', at: at[i]! }]))
  const top: Cue[] = ranks.includes(1)
    ? [
        { sound: 'first', at: topAt },
        { sound: 'applause', at: nameAt },
      ]
    : [{ sound: 'noWinner', at: topAt }]
  return [{ sound: 'title', at: 0 }, ...rows.reverse(), { sound: 'drumroll', at: drumAt, until: topAt }, ...top]
}

/** 演出の音と、演出の長さ */
function showSounds(room: RoomState, reducedMotion: boolean): { cues: Cue[]; endMs: number } | null {
  if (room.phase === 'question' && room.round) {
    const { chars, at, endMs } = questionTimeline(room.round.question)
    return { cues: charCues('key', chars, at), endMs }
  }
  if (room.phase === 'presenting' && room.presenting?.text) {
    const { chars, at, breaks, endMs } = answerTimeline(room.presenting.text)
    // 動きを控える設定では、区切りごとにまとめて出る表示に合わせる
    const cues = reducedMotion ? breaks.map((i): Cue => ({ sound: 'tick', at: at[i]! })) : charCues('tick', chars, at)
    return { cues, endMs }
  }
  const ranks =
    room.phase === 'result'
      ? room.result?.map((a) => a.rank)
      : room.phase === 'final'
        ? room.ranking?.slice(0, SCREEN_RANKING_SIZE).map((r) => r.rank)
        : undefined
  return ranks ? { cues: revealCues(ranks), endMs: revealTimeline(ranks).endMs } : null
}

/** 今の場面で鳴らす音。鳴らすものがなければ null */
export function soundPlan(
  room: RoomState,
  show: ShowClock,
  deadline: number | null,
  reducedMotion: boolean,
): SoundPlan | null {
  if (room.phase === 'answering') {
    if (deadline === null) return null
    const cues = Array.from({ length: COUNTDOWN_SECONDS }, (_, i): Cue => ({ sound: 'countdown', at: (i - COUNTDOWN_SECONDS) * 1000 }))
    return { key: show.key, cues, origin: deadline }
  }
  const sounds = showSounds(room, reducedMotion)
  if (!sounds) return null
  // 演出がとばされたら、残りの音も鳴らさない
  const skipped = show.doneAt !== null && show.doneAt - show.startedAt < sounds.endMs - SKIP_MARGIN_MS
  return skipped ? null : { key: show.key, cues: sounds.cues, origin: show.startedAt }
}
