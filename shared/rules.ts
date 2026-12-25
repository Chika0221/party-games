// 画面とサーバーの両方で使う決まりと、入力値の整形。

export const MAX_PARTICIPANTS = 50
export const MAX_NAME_LENGTH = 20
export const ROOM_CODE_LENGTH = 6
/** 見間違えやすい 0/O, 1/I/L, 2/Z, 5/S, 8/B を除いた文字 */
export const ROOM_CODE_ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'

/** 正しい形ならルームコードを大文字で返し、そうでなければ null を返す */
export function normalizeRoomCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 50) return null
  // 日本語入力のままでも通るように、全角の英数字を半角にそろえる
  const code = value.normalize('NFKC').trim().toUpperCase()
  if (code.length !== ROOM_CODE_LENGTH) return null
  return [...code].every((c) => ROOM_CODE_ALPHABET.includes(c)) ? code : null
}

/** 使える名前なら整えて返し、空・長すぎ・目に見える文字がないときは null を返す */
export function normalizeName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null
  const name = value
    // 文字の並ぶ向きを変える制御文字は、ほかの表示まで崩すので取り除く
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
  if (!/[^\p{C}\p{Z}\p{M}]/u.test(name)) return null
  return [...name].length <= MAX_NAME_LENGTH ? name : null
}
