/** 連打10秒: 押した数で競う。1秒に12回までを数える。 */
import { SLACK_MS, isInt, nearMiss } from "./tools.mjs";

const DURATION_MS = 10_000;
const PER_SECOND = 12;

export const renda = {
  limitMs: 20_000,
  createProblem: () => ({ durationMs: DURATION_MS, perSecond: PER_SECOND }),
  parse({ count }, { elapsedMs }) {
    if (!isInt(count, 1, (DURATION_MS / 1000) * PER_SECOND) || elapsedMs + SLACK_MS < DURATION_MS) return null;
    return { count };
  },
  key: ({ count }) => -count,
  text: ({ count }) => `${count}回`,
  plot: ({ count }) => count,
  award(rows) {
    const lucky = rows.find(({ record }) => record.count > 10 && record.count % 11 === 0);
    if (lucky) return { title: "ぞろ目で賞", id: lucky.id, text: `ぴったり${lucky.record.count}回` };
    return nearMiss(rows, ({ count }) => count, 5, (gap) => `${gap}回`);
  },
};
