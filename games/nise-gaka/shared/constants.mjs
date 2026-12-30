/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "ニセ画家をさがせ！";
export const GAME_DESCRIPTION = "1人1筆ずつ描いて1枚の絵を作り、お題を知らない「ニセ画家」を見つけるゲーム";
export const MAX_PLAYERS = 60;
export const MIN_PLAYERS = 4;
export const NAME_MAX = 12;
export const GENRE_MAX = 12;
export const WORD_MAX = 14;
export const GUESS_MAX = 20;

/** 1組の人数の目安。実際の組は4〜7人になる。 */
export const GROUP_SIZES = [5, 6, 7];
export const GROUP_SIZE_DEFAULT = 6;
export const GROUP_MAX = 7;

/** 1ゲームの回数。 */
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 20;
export const ROUND_PRESETS = [2, 3, 5];
export const ROUNDS_DEFAULT = 3;

/** 全員が何筆ずつ描くか。 */
export const LAPS = 2;
export const TURN_MS = 20_000;
/** 時間切れの線が届くのを待つ時間。画面の残り時間には入れない。 */
export const GRACE_MS = 1500;
/** 切断中の人を待つ時間。 */
export const OFFLINE_MS = 5000;

export const TALK_MS = 60_000;
export const EXTEND_MS = 30_000;
/** 延長しても、残りはこの長さまで。 */
export const TALK_LEFT_MAX_MS = 5 * 60_000;
export const VOTE_MS = 45_000;
export const GUESS_MS = 30_000;

export const POINTS = { paintersWin: 2, escaped: 3, reversed: 2, goodVote: 1 };

/** 組の名前としるし。最も多いのは、60人を5人ずつに分けた12組。 */
export const GROUPS = [
  { letter: "A", mark: "🎨" }, { letter: "B", mark: "✏️" }, { letter: "C", mark: "🖍️" }, { letter: "D", mark: "📐" },
  { letter: "E", mark: "🏺" }, { letter: "F", mark: "🗿" }, { letter: "G", mark: "🎭" }, { letter: "H", mark: "📷" },
  { letter: "I", mark: "🧵" }, { letter: "J", mark: "✂️" }, { letter: "K", mark: "💎" }, { letter: "L", mark: "🔔" },
];

/** 絵の具の色。組の中の番号の順に使う。白いキャンバスで見える濃さにする。 */
export const PAINTS = ["#d3202f", "#1667d9", "#13803a", "#c96300", "#7a35d6", "#2d3038", "#078597"];

/**
 * 組ごとの人数。4〜7人で、差は1人まで。
 * @param {number} count 参加者の数
 * @param {number} target 1組の人数の目安
 * @returns {number[]}
 */
export function groupSizes(count, target) {
  if (count < MIN_PLAYERS) return [];
  const wanted = Math.max(Math.round(count / target), Math.ceil(count / GROUP_MAX));
  const groups = Math.min(wanted, Math.floor(count / MIN_PLAYERS));
  return Array.from({ length: groups }, (_, i) => Math.floor(count / groups) + (i < count % groups ? 1 : 0));
}
