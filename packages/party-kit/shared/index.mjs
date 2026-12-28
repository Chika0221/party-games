/** サーバーと画面の両方で使う、部屋コードの決まり。 */
export const CODE_LENGTH = 4;
/** 見間違えやすい 0/O 1/I/L 2/Z 5/S 8/B を除いた文字。 */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";

/**
 * 全角や小文字で入力された部屋コードをそろえる。
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeCode(value) {
  if (typeof value !== "string" || value.length > 16) return "";
  return value.normalize("NFKC").replace(/\s/g, "").toUpperCase();
}
