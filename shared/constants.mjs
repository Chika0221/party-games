/** サーバーと画面の両方で使う決まりごと。 */
export const MAX_PLAYERS = 60;
export const MAX_PLAYERS_PER_DEVICE = 5;
export const NAME_MAX = 12;
export const TOPIC_MAX = 60;
/** ふりがな記法の記号と読みを含めた、入力欄としての上限。 */
export const TOPIC_RAW_MAX = 300;
export const MAX_CUSTOM_TOPICS = 100;
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
export const ROUNDS_DEFAULT = 10;
export const CODE_LENGTH = 4;
/** 見間違えやすい 0/O 1/I/L 2/Z 5/S 8/B を除いた文字。 */
export const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY34679";
/** この人数以下の世代は単独で公開しない。 */
export const SMALL_GROUP_MAX = 2;

/** 若い順。隣どうしをまとめるので順番に意味がある。 */
export const GENERATIONS = [
  { id: "elementary", label: "小学生" },
  { id: "teen", label: "中高生" },
  { id: "twenties", label: "18〜29歳" },
  { id: "thirties", label: "30代以上" },
];

/** 全角や小文字で入力された部屋コードをそろえる。
 * @param {unknown} value
 * @returns {string} */
export function normalizeCode(value) {
  if (typeof value !== "string" || value.length > 16) return "";
  return value.normalize("NFKC").replace(/\s/g, "").toUpperCase();
}
