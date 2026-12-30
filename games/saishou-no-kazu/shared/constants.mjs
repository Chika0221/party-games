/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "ひとりだけの数";
export const GAME_DESCRIPTION = "だれともかぶらない、いちばん小さい数を選んだ人が勝ち。静かな読み合い";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;

export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 30;
/** 1つ押すだけで決まる数。ほかの数も、増減のボタンで選べる。 */
export const ROUND_PRESETS = [3, 5, 10];
export const ROUNDS_DEFAULT = 5;
export const LIMIT_MIN = 5;
export const LIMIT_MAX = 20;
/** これより多い人数で2つずつ選ぶと、ほとんどの数がかぶって勝者が出ない。 */
export const TWO_MAX_PLAYERS = 45;

export const WIN_POINTS = 3;
export const SECOND_POINTS = 1;

/** 予告を見せる時間。1回目は決まりの説明を兼ねるので長い。 */
export const INTRO_MS = 6000;
export const FIRST_INTRO_MS = 9000;
export const PICK_MS = 20000;
/** 全員が選び終えたあとに残す時間。 */
export const HURRY_MS = 3000;
/** サーバーを起動し直したあと、選び直しのために残す時間。 */
export const RESUME_MS = 12000;

/**
 * 回ごとの決まり。画面の文もここから取る。
 * @type {Record<"normal" | "reverse" | "ban" | "two" | "double", { title: string, text: string }>}
 */
export const TWISTS = {
  normal: { title: "いつもの決まり", text: "ひとりだけの数のうち、いちばん小さい数が勝ち" },
  reverse: { title: "逆さま", text: "この回は、いちばん大きい数が勝ち" },
  ban: { title: "禁止の数", text: "前の回に勝った数は使えない" },
  two: { title: "2つ選び", text: "数を2つ選べる。かぶらなかった小さいほうで勝負" },
  double: { title: "得点2倍", text: "最後の回は、もらえる点が2倍" },
};
