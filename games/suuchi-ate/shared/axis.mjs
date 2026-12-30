/** 大画面の数直線。目盛りの範囲と、答えの積み上げ方を決める。 */

/** @typedef {{ log: boolean, lo: number, hi: number, ticks: { value: number, at: number }[], minor: number[] }} Axis lo と hi は、比のときは常用対数 */

const median = (sorted) => (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.ceil((sorted.length - 1) / 2)]) / 2;

/** 数直線の上の場所。左の端が0、右の端が1。 @param {Axis} axis @param {number} value */
export const placeOf = ({ log, lo, hi }, value) => ((log ? Math.log10(value) : value) - lo) / (hi - lo);

/** 1・2・5の並びから、目盛りの幅を選ぶ。 */
function niceStep(rough) {
  const power = 10 ** Math.floor(Math.log10(rough));
  const base = rough / power;
  return power * (base <= 1 ? 1 : base <= 2 ? 2 : base <= 5 ? 5 : 10);
}

const range = (from, to) => Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);

/**
 * まん中あたりの答えが読める範囲を選ぶ。離れすぎた答えは範囲の外になる。
 * @param {{ values: number[], must?: number[], measure: "diff" | "ratio", percent: boolean, decimals: number }} options
 *   must は、必ず範囲に入れる値（正解と、近かった答え）
 * @returns {Axis}
 */
export function buildAxis({ values, must = [], measure, percent, decimals }) {
  const log = measure === "ratio";
  // 割合は 0〜100。端の目盛りの数が切れないように、少し広げる。
  let lo = -4;
  let hi = 104;
  if (!percent) {
    const scale = (value) => (log ? Math.log10(value) : value);
    const points = values.map(scale).sort((a, b) => a - b);
    const keep = must.map(scale);
    if (points.length > 0) {
      const middle = median(points);
      const spread = median(points.map((p) => Math.abs(p - middle)).sort((a, b) => a - b));
      const limit = 6 * Math.max(spread, log ? 0.15 : Math.max(Math.abs(middle) * 0.05, 10 ** -decimals));
      keep.push(...points.filter((p) => Math.abs(p - middle) <= limit));
    }
    if (keep.length === 0) keep.push(log ? 2 : 50);
    lo = Math.min(...keep);
    hi = Math.max(...keep);
    const least = log ? 1 : Math.max(Math.abs(lo + hi) * 0.1, 8 * 10 ** -decimals);
    const pad = Math.max((hi - lo) * 0.06, (least - (hi - lo)) / 2);
    const positive = lo >= 0;
    lo -= pad;
    hi += pad;
    if (!log && positive) lo = Math.max(0, lo);
  }
  const axis = { log, lo, hi, ticks: [], minor: [] };
  const inside = (value) => placeOf(axis, value) >= 0 && placeOf(axis, value) <= 1;
  let marks;
  let small;
  if (log) {
    const powers = range(Math.floor(lo), Math.ceil(hi));
    const skip = Math.ceil((hi - lo) / 8);
    marks = hi - lo <= 2.6 ? powers.flatMap((p) => [1, 2, 5].map((n) => n * 10 ** p)) : powers.filter((p) => p % skip === 0).map((p) => 10 ** p);
    small = powers.flatMap((p) => range(1, 9).map((n) => n * 10 ** p));
  } else {
    const step = niceStep((hi - lo) / 8);
    marks = range(Math.ceil(lo / step), Math.floor(hi / step)).map((n) => n * step);
    const fine = step / 5;
    small = range(Math.ceil(lo / fine), Math.floor(hi / fine)).map((n) => n * fine);
  }
  axis.ticks = marks.filter(inside).map((value) => ({ value: Number(value.toPrecision(12)), at: placeOf(axis, value) }));
  axis.minor = small.filter(inside).map((value) => placeOf(axis, value));
  return axis;
}

/**
 * 答えを、近い場所どうしの列に分ける。範囲の外は left と right にまとめる。
 * @template {{ value: number }} T
 * @param {T[]} guesses 列の中では、この順に下から積む
 * @param {Axis} axis @param {number} count 列の数
 */
export function stackGuesses(guesses, axis, count) {
  /** @type {T[][]} */
  const columns = Array.from({ length: count }, () => []);
  /** @type {T[]} */
  const left = [];
  /** @type {T[]} */
  const right = [];
  for (const guess of guesses) {
    const at = placeOf(axis, guess.value);
    if (at < -1e-9) left.push(guess);
    else if (at > 1 + 1e-9) right.push(guess);
    else columns[Math.min(count - 1, Math.max(0, Math.floor(at * count)))].push(guess);
  }
  return { columns, left, right };
}
