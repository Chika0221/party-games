/** 反射神経: 画面が変わったら押す。3回の中央値で競う。 */
import { SLACK_MS, between, isNumber } from "./tools.mjs";

const TRIES = 3;
/** これより速い反応は、合図を見てからでは間に合わない。フライングとして扱う。 */
const FASTEST_MS = 100;
/** フライングと、押さなかった回の記録。 */
const SLOWEST_MS = 1000;
const FALSE_START = -1;

const score = (ms) => (ms === FALSE_START ? SLOWEST_MS : ms);
const median = ({ tries }) => tries.map(score).sort((a, b) => a - b)[1];
const falseStarts = ({ tries }) => tries.filter((ms) => ms === FALSE_START).length;
const seconds3 = (ms) => `${(ms / 1000).toFixed(3)}秒`;

export const hansha = {
  limitMs: 22_000,
  createProblem: () => ({
    delays: Array.from({ length: TRIES }, () => between(1200, 3800)),
    fastestMs: FASTEST_MS,
    slowestMs: SLOWEST_MS,
  }),
  parse({ tries }, { problem, elapsedMs }) {
    if (!Array.isArray(tries) || tries.length !== TRIES) return null;
    if (!tries.every((ms) => ms === FALSE_START || isNumber(ms, FASTEST_MS, SLOWEST_MS))) return null;
    // 合図が出る前に押せるのはフライングだけ。待ち時間の合計より早く届くのはおかしい。
    const shortest = tries.reduce((sum, ms, i) => sum + (ms === FALSE_START ? 0 : problem.delays[i] + ms), 0);
    if (shortest > elapsedMs + SLACK_MS) return null;
    return { tries: tries.map(Math.round) };
  },
  key: median,
  text: (record) => seconds3(median(record)),
  plot: (record) => median(record) / 1000,
  award(rows) {
    const eager = [...rows].sort((a, b) => falseStarts(b.record) - falseStarts(a.record))[0];
    if (eager && falseStarts(eager.record) > 0) {
      return { title: "気がはやいで賞", id: eager.id, text: `フライング${falseStarts(eager.record)}回` };
    }
    const spread = ({ record }) => Math.max(...record.tries) - Math.min(...record.tries);
    const steady = [...rows].sort((a, b) => spread(a) - spread(b))[0];
    return steady ? { title: "いつも同じで賞", id: steady.id, text: `3回の差は${seconds3(spread(steady))}だけ` } : null;
  },
};
