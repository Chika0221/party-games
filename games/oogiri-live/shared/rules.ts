// 画面とサーバーの両方で使う決まりと、入力値の整形。

export const MAX_PARTICIPANTS = 50
export const MAX_NAME_LENGTH = 20
/** 質問と回答の文字数の上限 */
export const MAX_TEXT_LENGTH = 100
/** 改行だけで大画面からあふれないようにする */
export const MAX_ANSWER_LINES = 5
/** 1人が持てる、まだ使われていない投稿の数 */
export const MAX_UNUSED_QUESTIONS = 3
/** 1人が1つの回答に入れられる「いいね」の数 */
export const MAX_LIKES = 10
/** 端末が「いいね」をまとめて送る間隔 */
export const LIKE_SEND_INTERVAL_MS = 250
/** 効果音の最初の音量（0〜100） */
export const DEFAULT_VOLUME = 70
export const MIN_PLAYERS = 2
export const ROOM_CODE_LENGTH = 4
/** 見間違えやすい 0/O, 1/I/L, 2/Z, 5/S, 8/B を除いた文字 */
export const ROOM_CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'

/** 文字の並ぶ向きを変える制御文字。ほかの表示まで崩すので取り除く */
const BIDI_CONTROLS = /[\u202a-\u202e\u2066-\u2069]/g
const HAS_VISIBLE = /[^\p{C}\p{Z}\p{M}]/u

/** 正しい形なら部屋コードを大文字で返し、そうでなければ null を返す */
export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 50) return null
  // 日本語入力のままでも通るように、全角の英数字を半角にそろえる
  const code = value.normalize('NFKC').replace(/\s/g, '').toUpperCase()
  if (code.length !== ROOM_CODE_LENGTH) return null
  return [...code].every((c) => ROOM_CODE_ALPHABET.includes(c)) ? code : null
}

/** 使える名前なら整えて返し、空・長すぎ・目に見える文字がないときは null を返す */
export function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null
  const name = cleanLine(value)
  return HAS_VISIBLE.test(name) && countChars(name) <= MAX_NAME_LENGTH ? name : null
}

/** 同じ名前かどうかを比べるための形。全角と半角、大文字と小文字、見えない文字の違いを無視する */
export function nameKey(name: string): string {
  return name.normalize('NFKC').toLowerCase().normalize('NFKC').replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim()
}

export const countChars = (text: string) => [...text].length

/** 使える質問なら1行に整えて返し、空か長すぎれば null を返す */
export function normalizeQuestion(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null
  return checkText(cleanLine(value))
}

/** 使える回答なら整えて返す。改行は残すが、空の行と多すぎる改行は詰める */
export function normalizeAnswer(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 1000) return null
  const lines = value.split(/\r\n|[\r\n]/).map(cleanLine).filter(Boolean)
  return checkText(
    [...lines.slice(0, MAX_ANSWER_LINES - 1), lines.slice(MAX_ANSWER_LINES - 1).join(' ')].filter(Boolean).join('\n'),
  )
}

function cleanLine(value: string): string {
  return value
    .replace(BIDI_CONTROLS, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
}

function checkText(text: string): string | null {
  return HAS_VISIBLE.test(text) && countChars(text) <= MAX_TEXT_LENGTH ? text : null
}
