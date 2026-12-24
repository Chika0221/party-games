// 演出の時間割。サーバーと大画面が同じ計算を使い、「大画面で出し終わる時刻」をそろえる。
// 時刻はすべて、その演出が始まってからのミリ秒。速さや間を変えるときは、ここの数値を直す。

/** 回答を1文字ずつ出すとき */
export const ANSWER_PACE = {
  /** 1文字目が出るまでの「考え中…」 */
  thinkingMs: 1_000,
  charMs: 75,
  /** 読点・コロン・三点リーダーのあと */
  commaMs: 180,
  /** 句点・感嘆符・疑問符のあと */
  stopMs: 380,
  lineMs: 420,
  /** 最後のひと言の前に足す間 */
  punchMs: 550,
  /** 全部出てから、参加者に本文を送るまで。大画面への通信の遅れもここで吸収する */
  settleMs: 300,
  /** 短すぎる回答は「考え中…」を延ばし、長すぎる回答は文字も間も同じ割合で縮める */
  minMs: 2_200,
  maxMs: 9_000,
}

/** 質問が入力欄に打ち込まれて送信されるとき */
export const QUESTION_PACE = { startMs: 600, charMs: 65, maxTypingMs: 3_200, beforeSendMs: 500, afterSendMs: 400 }

/** ラウンド結果と総合結果を、下の順位から発表するとき */
export const REVEAL_PACE = {
  /** 「結果発表」の題字 */
  titleMs: 1_300,
  /** 2位以下の1件ずつの間隔。件数が多いときは、合計が rowsMaxMs に収まるように縮める */
  rowMs: 1_100,
  rowsMaxMs: 5_600,
  /** 2位以下を出し終えてから「第1位は…」に変わるまで */
  beforeDrumMs: 300,
  drumMs: 1_800,
  /** 1位の回答が出てから、書いた人の名前が出るまで */
  nameMs: 1_300,
  settleMs: 900,
  /** 発表するものがないとき */
  emptyMs: 1_500,
}

/** 総合結果で大画面に出す人数 */
export const SCREEN_RANKING_SIZE = 8

const PAUSES: [RegExp, number][] = [
  [/^[\n]$/, ANSWER_PACE.lineMs],
  [/^[。．！？!?‼⁉]/u, ANSWER_PACE.stopMs],
  [/^[、，：:;；…‥]/u, ANSWER_PACE.commaMs],
]
/** 句読点のあとに続いても、間を切らずに一緒に出すもの */
const CLOSERS = /^[」』）)】\]〉》”’"'\s]$/u
const HIRAGANA = /^[\p{sc=Hiragana}ー]/u
const WORD_HEAD = /^[\p{sc=Han}\p{sc=Katakana}a-zA-Z0-9０-９]/u
/** 「最後のひと言」とみなす長さ */
const PUNCH_AFTER_PAUSE = { min: 1, max: 20 }
const PUNCH_AFTER_WORD = { min: 2, max: 12 }

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null

/** 絵文字や濁点などの結合文字を割らずに、見た目の1文字ずつに分ける */
export const graphemesOf = (text: string): string[] =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : [...text]

export interface AnswerTimeline {
  chars: string[]
  /** 各文字が出る時刻 */
  at: number[]
  /** 直後に間がある文字の位置と、最後の文字の位置。動きを控える設定では、ここまでをまとめて出す */
  breaks: number[]
  /** 最後のひと言が始まる位置。見つからなければ null */
  punchAt: number | null
  /** 出し終わり。参加者に本文を送ってよい時刻 */
  endMs: number
}

export function answerTimeline(text: string): AnswerTimeline {
  const chars = graphemesOf(text)
  const pauses = pausesAfter(chars)
  const punchAt = findPunch(chars, pauses)
  if (punchAt !== null) pauses[punchAt - 1]! += ANSWER_PACE.punchMs

  let typing = 0
  const offsets = chars.map((_, i) => {
    if (i > 0) typing += ANSWER_PACE.charMs + pauses[i - 1]!
    return typing
  })
  const { thinkingMs, settleMs, minMs, maxMs } = ANSWER_PACE
  const scale = Math.min(1, (maxMs - thinkingMs - settleMs) / Math.max(1, typing))
  const start = Math.max(thinkingMs, minMs - settleMs - typing)
  const at = offsets.map((offset) => Math.round(start + offset * scale))
  const last = chars.length - 1
  return {
    chars,
    at,
    breaks: chars.flatMap((_, i) => (i === last || pauses[i]! > 0 ? [i] : [])),
    punchAt,
    endMs: (at[last] ?? start) + settleMs,
  }
}

/** 各文字を出したあとの間。「！？」や「。」」のように続くときは、最後の文字のあとに1回だけ取る */
function pausesAfter(chars: string[]): number[] {
  const pauses = chars.map(() => 0)
  let run = 0
  chars.forEach((c, i) => {
    const own = PAUSES.find(([pattern]) => pattern.test(c))?.[1] ?? 0
    if (own === 0 && !(run > 0 && CLOSERS.test(c))) {
      run = 0
      return
    }
    if (run > 0) pauses[i - 1] = 0
    run = Math.max(run, own)
    pauses[i] = run
  })
  if (chars.length > 0) pauses[chars.length - 1] = 0
  return pauses
}

/** 句読点や改行で区切れなければ、「聞いて」「退治」のように語の頭らしい位置を選ぶ */
function findPunch(chars: string[], pauses: number[]): number | null {
  let byWord: number | null = null
  let length = 0
  for (let i = chars.length - 1; i > 0; i--) {
    if (!PAUSES.some(([pattern]) => pattern.test(chars[i]!)) && !CLOSERS.test(chars[i]!)) length++
    if (length > PUNCH_AFTER_PAUSE.max) break
    if (pauses[i - 1]! > 0 && length >= PUNCH_AFTER_PAUSE.min) return i
    const wordHead = HIRAGANA.test(chars[i - 1]!) && WORD_HEAD.test(chars[i]!)
    if (byWord === null && wordHead && length >= PUNCH_AFTER_WORD.min && length <= PUNCH_AFTER_WORD.max) byWord = i
  }
  return byWord
}

export interface QuestionTimeline {
  chars: string[]
  at: number[]
  /** 送信されて、吹き出しに変わる時刻 */
  sentAt: number
  endMs: number
}

export function questionTimeline(text: string): QuestionTimeline {
  const chars = graphemesOf(text)
  const { startMs, charMs, maxTypingMs, beforeSendMs, afterSendMs } = QUESTION_PACE
  const step = Math.min(charMs, maxTypingMs / Math.max(1, chars.length))
  const at = chars.map((_, i) => Math.round(startMs + i * step))
  const sentAt = (at.at(-1) ?? startMs) + beforeSendMs
  return { chars, at, sentAt, endMs: sentAt + afterSendMs }
}

export interface RevealTimeline {
  /** 渡した順の、それぞれが出る時刻。1位は同点でも同時に出る */
  at: number[]
  /** 「第1位は…」に変わる時刻 */
  drumAt: number
  topAt: number
  nameAt: number
  endMs: number
}

/** ranks は順位の順に渡す。「いいね」が0で順位がないものは null */
export function revealTimeline(ranks: readonly (number | null)[]): RevealTimeline {
  const pace = REVEAL_PACE
  if (ranks.length === 0) {
    return { at: [], drumAt: pace.emptyMs, topAt: pace.emptyMs, nameAt: pace.emptyMs, endMs: pace.emptyMs }
  }
  const others = ranks.filter((rank) => rank !== 1).length
  const interval = Math.round(Math.min(pace.rowMs, pace.rowsMaxMs / Math.max(1, others)))
  const drumAt = pace.titleMs + others * interval + (others > 0 ? pace.beforeDrumMs : 0)
  const topAt = drumAt + pace.drumMs
  const nameAt = topAt + pace.nameMs
  return {
    at: ranks.map((rank, i) => (rank === 1 ? topAt : pace.titleMs + (ranks.length - 1 - i) * interval)),
    drumAt,
    topAt,
    nameAt,
    endMs: nameAt + pace.settleMs,
  }
}
