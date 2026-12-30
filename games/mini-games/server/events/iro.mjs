/** 色合わせ: 見本に近い色を作る。「濃さ合わせ」では、灰色の明るさだけで競う。 */
import { between, isInt, nearMiss } from "./tools.mjs";

const START = { h: 180, s: 50, l: 50 };
/** 始めの位置から、これだけは動かさないと見本に届かないようにする。 */
const MIN_GAP = 12;

/** HSL → OKLab。人の目の感じ方に近い距離を測れる。 */
function toOklab({ h, s, l }) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const [r, g, b] = [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    const value = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z,
    1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z,
    0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z,
  ];
}

/** 2つの色の差。0なら同じ色で、白と黒でおよそ100。 */
export function colorGap(a, b) {
  const [p, q] = [toOklab(a), toOklab(b)];
  return 100 * Math.hypot(...p.map((value, i) => value - q[i]));
}

/** 近さ（%）。0.1%単位の整数で持ち、見えている記録が同じなら同着にする。 */
const tenths = (record, problem) => Math.max(0, Math.round(1000 - colorGap(record, problem.target) * 20));

export const iro = {
  limitMs: 20_000,
  createProblem({ shade }) {
    const start = shade ? { h: 0, s: 0, l: 50 } : START;
    let target;
    do {
      target = shade ? { h: 0, s: 0, l: between(15, 85) } : { h: between(0, 359), s: between(45, 85), l: between(35, 70) };
    } while (colorGap(target, start) < MIN_GAP);
    return { shade, target, start };
  },
  parse({ h, s, l }, { problem }) {
    if (!isInt(h, 0, 360) || !isInt(s, 0, 100) || !isInt(l, 0, 100)) return null;
    if (problem.shade && (h !== 0 || s !== 0)) return null;
    return { h, s, l };
  },
  key: (record, problem) => -tenths(record, problem),
  text: (record, problem) => `${(tenths(record, problem) / 10).toFixed(1)}%`,
  plot: (record, problem) => tenths(record, problem) / 10,
  reveal: ({ target }) => target,
  award: (rows, problem) => nearMiss(rows, (record) => tenths(record, problem), 50, (gap) => `${(gap / 10).toFixed(1)}%`),
};
