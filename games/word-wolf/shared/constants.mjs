/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "ワードウルフ";
export const GAME_DESCRIPTION = "1人だけ違う言葉を持つ「ウルフ」を、会話で見つけるゲーム";
export const MAX_PLAYERS = 60;
export const MIN_PLAYERS = 3;
export const NAME_MAX = 12;
export const WORD_MAX = 14;
export const GUESS_MAX = 20;

/** 1組の人数の目安。0 は「分けない」で、8人までのときだけ使える。 */
export const GROUP_SIZES = [4, 5, 6, 0];
export const GROUP_SIZE_DEFAULT = 5;
export const ONE_GROUP_MAX = 8;
/** この人数からウルフを2人にする。 */
export const TWO_WOLVES_FROM = 7;

export const TALK_MINUTES = [2, 3, 5];
export const TALK_MINUTES_DEFAULT = 3;
export const EXTEND_MS = 60_000;
/** 延長しても、残りはこの長さまで。 */
export const TALK_LEFT_MAX_MS = 10 * 60_000;
export const VOTE_MS = 60_000;
export const GUESS_MS = 45_000;
export const PROMPT_MS = 30_000;

export const POINTS = { citizensWin: 2, wolfWins: 3, goodVote: 1 };

/** 組の名前としるし。最も多いのは、60人を4人ずつに分けた15組。 */
export const GROUPS = [
  { letter: "A", mark: "🦉", animal: "ふくろう" },
  { letter: "B", mark: "🦊", animal: "きつね" },
  { letter: "C", mark: "🐻", animal: "くま" },
  { letter: "D", mark: "🦌", animal: "しか" },
  { letter: "E", mark: "🐰", animal: "うさぎ" },
  { letter: "F", mark: "🐿️", animal: "りす" },
  { letter: "G", mark: "🦔", animal: "はりねずみ" },
  { letter: "H", mark: "🐸", animal: "かえる" },
  { letter: "I", mark: "🦝", animal: "あらいぐま" },
  { letter: "J", mark: "🐦", animal: "ことり" },
  { letter: "K", mark: "🦇", animal: "こうもり" },
  { letter: "L", mark: "🐢", animal: "かめ" },
  { letter: "M", mark: "🐞", animal: "てんとうむし" },
  { letter: "N", mark: "🦋", animal: "ちょうちょ" },
  { letter: "O", mark: "🍄", animal: "きのこ" },
];

/**
 * 組ごとの人数。差は1人までで、1組は3人以上になる。
 * @param {number} count 参加者の数
 * @param {number} target 1組の人数の目安
 * @returns {number[]}
 */
export function groupSizes(count, target) {
  if (count < MIN_PLAYERS) return [];
  if (target === 0 && count <= ONE_GROUP_MAX) return [count];
  const size = target || GROUP_SIZE_DEFAULT;
  const groups = Math.max(1, Math.min(Math.floor(count / MIN_PLAYERS), Math.round(count / size)));
  return Array.from({ length: groups }, (_, i) => Math.floor(count / groups) + (i < count % groups ? 1 : 0));
}

/** 話が止まったときの質問。どの言葉でも使えるものにする。 */
export const PROMPTS = [
  "最後に見たり使ったりしたのは、いつ？",
  "好き？ ふつう？ ちょっとにがて？",
  "だれといっしょだと楽しい？",
  "色でいうと、何色のイメージ？",
  "夏と冬、どちらが似合う？",
  "お金は、どれくらいかかりそう？",
  "朝と夜、どちらのイメージ？",
  "小さいころの思い出はある？",
  "1か月に何回くらい、関わりがある？",
  "なくなったら、どれくらいこまる？",
  "手ざわりや感じを、ひとことで言うと？",
  "どんな音が聞こえてきそう？",
  "家の中？ 外？ どちらで出会うことが多い？",
  "どんな気分のときに、ぴったり？",
  "おじいちゃん、おばあちゃんも好きそう？",
  "人にすすめるなら、どこをほめる？",
  "大きさは、どれくらいを思いうかべる？",
];
