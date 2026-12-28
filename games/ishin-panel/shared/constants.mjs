/** サーバーと画面の両方で使う決まりごと。 */
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
export const TOPIC_MAX = 60;
export const PANEL_COUNT = 25;
export const TEAMS_MIN = 2;
export const TEAMS_MAX = 4;
export const TEAMS_DEFAULT = 3;
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 20;
export const ROUNDS_DEFAULT = 10;
export const CODE_LENGTH = 4;
/** 見間違えやすい 0/O 1/I/L 2/Z 5/S 8/B を除いた文字。 */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";

/** 色だけで見分けなくて済むよう、記号も持たせる。 */
export const TEAMS = [
  { name: "赤", mark: "●" },
  { name: "青", mark: "▲" },
  { name: "緑", mark: "■" },
  { name: "黄", mark: "◆" },
];

/** 全角や小文字で入力された部屋コードをそろえる。
 * @param {unknown} value
 * @returns {string} */
export function normalizeCode(value) {
  if (typeof value !== "string" || value.length > 16) return "";
  return value.normalize("NFKC").replace(/\s/g, "").toUpperCase();
}
