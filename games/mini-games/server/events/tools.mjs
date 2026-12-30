/** 種目のファイルで共通に使う道具。 */
import { randomInt } from "node:crypto";

/** 端末とサーバーの測り方のずれとして許す時間。 */
export const SLACK_MS = 300;

/** min から max までの整数（両端を含む）。 */
export const between = (min, max) => randomInt(min, max + 1);

export function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export const isNumber = (value, min, max) => typeof value === "number" && value >= min && value <= max;
export const isInt = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

/** 0.01秒までの表示。 */
export const seconds = (ms) => `${(ms / 1000).toFixed(2)}秒`;

/**
 * 1位の次の人をたたえる賞。どの種目でも使える。1位と同じ記録の人は選ばない。
 * @param {(record: any) => number} gapOf 1位との差 @param {number} close この差までなら「惜しい」
 * @param {(gap: number) => string} show
 */
export function nearMiss(rows, gapOf, close, show) {
  const near = rows.find((row) => row.rank > 1);
  if (!near) return null;
  const gap = Math.abs(gapOf(near.record) - gapOf(rows[0].record));
  return { title: gap <= close ? "いちばん惜しい！" : "1位を追いかけたで賞", id: near.id, text: `あと${show(gap)}で1位` };
}
