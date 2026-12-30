/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "だいたいクイズ";
export const GAME_DESCRIPTION = "答えが数になる問題に、勘で答えるゲーム。近い人が得点";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
export const TOPIC_MAX = 60;
export const UNIT_MAX = 8;

export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
/** 1つ押すだけで決まる数。ほかの数も、増減のボタンで選べる。 */
export const ROUND_PRESETS = [3, 5, 10];
export const ROUNDS_DEFAULT = 5;
export const ANSWER_MS = 40_000;
export const POLL_MS = 25_000;
/** 全員が答えたあとの残り時間。 */
export const HURRY_MS = 3_000;
export const EXTEND_MS = 15_000;
/** 正解の針が動いている時間。手元の画面は、このあとに結果を出す。 */
export const NEEDLE_MS = 4_500;
/** 「ここだけの問題」が成り立つ、自分のことを答えた人の数。 */
export const POLL_MIN = 3;

/** 入れられる数の大きさ（1兆）と、小数の桁。 */
export const VALUE_MAX = 1e12;
export const DECIMALS_MAX = 3;

export const PLACE_POINTS = [5, 3, 2];
export const EXACT_BONUS = 3;
export const NEAR_POINTS = 1;
export const NEAR_RATE = 0.1;

export const CATEGORIES = [
  { id: "nature", label: "自然・動物", icon: "🌋" },
  { id: "body", label: "からだ", icon: "🦴" },
  { id: "food", label: "食べもの", icon: "🍙" },
  { id: "world", label: "世界と日本", icon: "🗾" },
  { id: "life", label: "くらしと道具", icon: "✏️" },
  { id: "here", label: "ここだけの問題", icon: "🙋" },
];
