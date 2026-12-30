/** 数字タッチ: 1〜16を順に押す。早い順。終わらなかった人は、押せた数の多い順でその後ろに並ぶ。 */
import { SLACK_MS, isInt, isNumber, nearMiss, seconds, shuffle } from "./tools.mjs";

const COUNT = 16;
const PENALTY_MS = 500;
const LIMIT_MS = 40_000;
/** 1つ押すのにかかる、人の限界より少し短い時間。 */
const FASTEST_TAP_MS = 120;

export const suuji = {
  limitMs: LIMIT_MS,
  createProblem: () => ({ numbers: shuffle(Array.from({ length: COUNT }, (_, i) => i + 1)), penaltyMs: PENALTY_MS }),
  parse({ ms, reached, misses }, { elapsedMs }) {
    if (!isInt(reached, 1, COUNT) || !isInt(misses, 0, LIMIT_MS / PENALTY_MS) || !isNumber(ms, 0, LIMIT_MS + 1000)) return null;
    if (ms > elapsedMs + SLACK_MS || ms < (reached - 1) * FASTEST_TAP_MS + misses * PENALTY_MS) return null;
    return { ms: Math.round(ms / 10) * 10, reached, misses };
  },
  key: ({ ms, reached }) => (reached === COUNT ? ms : (1 + COUNT - reached) * 1_000_000),
  text: ({ ms, reached }) => (reached === COUNT ? seconds(ms) : `${reached}まで`),
  plot: ({ ms, reached }) => (reached === COUNT ? ms : LIMIT_MS) / 1000,
  award(rows) {
    const finished = rows.filter(({ record }) => record.reached === COUNT);
    const clean = finished.find(({ record }) => record.misses === 0);
    if (clean) return { title: "ノーミス賞", id: clean.id, text: `まちがい0で${seconds(clean.record.ms)}` };
    return nearMiss(finished, ({ ms }) => ms, 1000, seconds);
  },
};
