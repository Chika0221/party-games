/** サーバーと画面の両方で使う決まりごと。 */
export const GAME_TITLE = "少数派サバイバル";
export const GAME_DESCRIPTION = "2択で、人数の少ない側だけが生き残る。最後まで残れば優勝！";
export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 60;
export const NAME_MAX = 12;
export const QUESTION_MAX = 40;
export const OPTION_MAX = 12;

/** 生存者がこの人数以下になったら決着。 */
export const WINNERS_MAX = 2;
/** この問題数で打ち切る。 */
export const MAX_QUESTIONS = 15;
/** 続けてこの問題数だけ脱落者が出なかったら、次は逆転問題。 */
export const REVERSE_AFTER = 3;

export const ANSWER_MS = 20_000;
/** 締め切ってから数え始めるまでの溜め。 */
export const CLOSED_MS = 2_600;
/** 数え終わってから、脱落が決まるまでの間。 */
const COUNT_HOLD_MS = 1_300;

/** 開票で1人を数える時間。人数が多いほど速くする。 @param {number} most 多い側の人数 */
export const countStep = (most) => Math.min(380, Math.max(70, 3600 / Math.max(1, most)));
/** 数え上げの場面の長さ。 @param {number} most 多い側の人数 */
export const countMs = (most) => Math.round(countStep(most) * most + COUNT_HOLD_MS);
