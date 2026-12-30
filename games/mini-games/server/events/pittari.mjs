/** 10秒ぴったり: 10秒と思ったところで止める。近いほど上位。 */
import { SLACK_MS, isNumber, nearMiss, seconds } from "./tools.mjs";

const GOAL_MS = 10_000;
/** 0.01秒の単位にそろえる。見えている記録が同じなら同着になる。 */
const gap = ({ ms }) => Math.abs(ms - GOAL_MS) / 10;

export const pittari = {
  limitMs: 25_000,
  createProblem: () => ({ goalMs: GOAL_MS, visibleMs: 3000 }),
  parse(raw, { elapsedMs }) {
    if (!isNumber(raw.ms, 100, 25_000) || raw.ms > elapsedMs + SLACK_MS) return null;
    return { ms: Math.round(raw.ms / 10) * 10 };
  },
  key: gap,
  text: ({ ms }) => seconds(ms),
  plot: ({ ms }) => ms / 1000,
  award: (rows) => nearMiss(rows, gap, 20, (diff) => seconds(diff * 10)),
};
