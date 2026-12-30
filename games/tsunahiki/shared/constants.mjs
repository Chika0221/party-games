/** サーバーと画面の両方で使う決まりごと。時間はミリ秒。 */
export const GAME_TITLE = "オーエス！綱引き";
export const GAME_DESCRIPTION = "掛け声に合わせてスマホを連打し、赤組と白組で大画面の綱を引き合う";
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;

/** 1本の長さ、延長の長さ、始まる前のカウントダウン。 */
export const LEG_MS = 30_000;
export const OVERTIME_MS = 10_000;
export const COUNTDOWN_MS = 3000;
/** 時間切れのあと、最後の連打が届くのを待つ時間。 */
export const GRACE_MS = 700;

/** 数える連打の上限（どの1秒間を取っても、この回数まで）。 */
export const TAPS_PER_SECOND = 10;
/** 掛け声の瞬間の前後この時間は「ぴったり」。 */
export const BEAT_WINDOW_MS = 350;
export const BEAT_POWER = 3;
/** 「ふんばれ！」の長さと、長押しとみなすまでの時間。 */
export const BRACE_MS = 3000;
export const HOLD_MIN_MS = 200;

/** スマホがまとめて送る間隔と、サーバーが綱を進める間隔。大人数では、小さなサーバーでも遅れないように延ばす。 */
export const CROWD = 20;
export const PACE = { reportMs: 500, tickMs: 250 };
export const CROWD_PACE = { reportMs: 1000, tickMs: 500 };

/** 1人あたりの力の差がここまでたまると、印が線に届く。 */
export const LINE = 50;
/** 印がこれより中央に近ければ「完全に中央」とみなす。 */
export const CENTER = 0.25;

/** 赤組と白組。並びは大画面の左右と同じ。 */
export const TEAMS = /** @type {const} */ (["red", "white"]);
export const TEAM_NAMES = { red: "赤組", white: "白組" };
