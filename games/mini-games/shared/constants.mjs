/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "30秒ゲーセン";
export const GAME_DESCRIPTION = "ひとつ30秒のミニゲームを続けて、合計点で競う";
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
/** 種目の始まりを知らせるカウント。 */
export const COUNTDOWN_MS = 3000;
/** 時間切れのあと、通信が遅れた記録を待つ時間。 */
export const GRACE_MS = 2500;
/** 最終結果で、大画面が1位を出し終えるまでの時間。それまでスマホには順位を送らない。 */
export const FINAL_REVEAL_MS = 5000;
/** 大画面の一覧に出す人数。 */
export const TOP_ROWS = 10;
