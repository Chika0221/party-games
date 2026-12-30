/**
 * 1筆の線。[x, y, x, y, …] と並べた整数で持つ。キャンバスは 0〜999 の正方形。
 * 画面は描いた線を間引いて送り、サーバーは届いた線を同じ決まりで確かめる。
 */
export const CANVAS = 1000;
export const STROKE_POINTS_MAX = 60;
/** これより短い線は、点とみなして断る。 */
export const STROKE_MIN = 60;
/** 1筆の長さの上限。キャンバスの横幅の約2倍。 */
export const STROKE_MAX = 2000;
/** 座標を整数に丸めたときの誤差。 */
const SLACK = 1.03;
/** 指の細かいふるえを拾わないための間隔。 */
const STEP = 5;

/** @param {number[]} points */
export function strokeLength(points) {
  let sum = 0;
  for (let i = 2; i < points.length; i += 2) sum += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  return sum;
}

/** @param {number} value */
const clamp = (value) => Math.min(CANVAS - 1, Math.max(0, Math.round(value)));

/**
 * 線を x, y までのばす。上限に届いたら、そこで止める。のびなければ同じ配列を返す。
 * @param {number[]} points @param {number} x @param {number} y
 */
export function extendStroke(points, x, y) {
  const to = [clamp(x), clamp(y)];
  if (points.length === 0) return to;
  const from = points.slice(-2);
  const step = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const left = STROKE_MAX - strokeLength(points);
  if (step < STEP || left < STEP) return points;
  const rate = Math.min(1, left / step);
  return [...points, clamp(from[0] + (to[0] - from[0]) * rate), clamp(from[1] + (to[1] - from[1]) * rate)];
}

/** 曲がり具合が変わらない点を省く（ダグラス・ポイカー法）。 @param {number[]} points @param {number} gap */
function simplify(points, gap) {
  const last = points.length / 2 - 1;
  const keep = new Set([0, last]);
  const spans = [[0, last]];
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [a, b] = span;
    const [ax, ay, bx, by] = [points[a * 2], points[a * 2 + 1], points[b * 2], points[b * 2 + 1]];
    const size = Math.hypot(bx - ax, by - ay);
    let far = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [dx, dy] = [points[i * 2] - ax, points[i * 2 + 1] - ay];
      const distance = size === 0 ? Math.hypot(dx, dy) : Math.abs(dx * (by - ay) - dy * (bx - ax)) / size;
      if (distance > far) [far, at] = [distance, i];
    }
    if (far > gap) {
      keep.add(at);
      spans.push([a, at], [at, b]);
    }
  }
  return [...keep].sort((a, b) => a - b).flatMap((i) => [points[i * 2], points[i * 2 + 1]]);
}

/** 送る前に、点の数を上限まで減らす。 @param {number[]} points */
export function thinStroke(points) {
  let gap = 2;
  let result = simplify(points, gap);
  while (result.length / 2 > STROKE_POINTS_MAX) result = simplify(points, (gap *= 1.4));
  return result;
}

/** 断る理由を返す。問題がなければ null。 @param {unknown} points */
export function strokeProblem(points) {
  if (!Array.isArray(points) || points.length % 2 !== 0 || points.length < 4) return "線を読みとれませんでした。描き直してください";
  if (points.length / 2 > STROKE_POINTS_MAX) return "線が細かすぎます。描き直してください";
  if (!points.every((value) => Number.isInteger(value) && value >= 0 && value < CANVAS)) return "キャンバスの中に描いてください";
  const length = strokeLength(points);
  if (length < STROKE_MIN) return "短すぎます。もう少し長く描いてください";
  if (length > STROKE_MAX * SLACK) return "長すぎます。もう少し短く描いてください";
  return null;
}
