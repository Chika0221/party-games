/** 記憶カード: 光った順番を押す。1つずつ長くなる。長い順、同じ長さなら早く着いた順。 */
import { SLACK_MS, between, isInt, isNumber } from "./tools.mjs";

const PADS = 4;
const FIRST = 2;
const LONGEST = 15;
const LEAD_MS = 400;
const STEP_MS = 350;
const LIMIT_MS = 30_000;

/** 同じ場所が3回続くと、光った数が分かりにくいので避ける。 */
function sequence(length) {
  const list = [];
  while (list.length < length) {
    const pad = between(0, PADS - 1);
    if (pad !== list.at(-1) || pad !== list.at(-2)) list.push(pad);
  }
  return list;
}

/** 見せる時間だけでも、これだけはかかる。 */
function shortestMs(length) {
  let sum = 0;
  for (let n = FIRST; n <= length; n++) sum += LEAD_MS + n * STEP_MS;
  return sum;
}

export const kioku = {
  limitMs: LIMIT_MS,
  createProblem: () => ({
    leadMs: LEAD_MS,
    stepMs: STEP_MS,
    sequences: Array.from({ length: LONGEST - FIRST + 1 }, (_, i) => sequence(FIRST + i)),
  }),
  parse({ length, ms, misses }, { elapsedMs }) {
    if (!isInt(length, FIRST, LONGEST) || !isInt(misses, 0, 100) || !isNumber(ms, 0, LIMIT_MS + 1000)) return null;
    if (ms > elapsedMs + SLACK_MS || ms < shortestMs(length) - SLACK_MS) return null;
    return { length, ms: Math.round(ms / 100) * 100, misses };
  },
  key: ({ length, ms }) => -length * 1_000_000 + ms,
  text: ({ length, ms }) => `${length}こ ${(ms / 1000).toFixed(1)}秒`,
  plot: ({ length }) => length,
  award(rows) {
    const clean = rows.find(({ record }) => record.misses === 0);
    if (clean) return { title: "まちがえなかったで賞", id: clean.id, text: `ミス0で${clean.record.length}こ` };
    const tough = [...rows].sort((a, b) => b.record.misses - a.record.misses)[0];
    return tough ? { title: "あきらめないで賞", id: tough.id, text: `${tough.record.misses}回まちがえても${tough.record.length}こ` } : null;
  },
};
