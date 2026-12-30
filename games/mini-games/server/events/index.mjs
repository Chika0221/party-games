/** 種目の一覧。新しい種目は、ファイルを1つ作ってここに足す。画面側は app/events/index.ts。 */
import { hansha } from "./hansha.mjs";
import { iro } from "./iro.mjs";
import { kioku } from "./kioku.mjs";
import { pittari } from "./pittari.mjs";
import { renda } from "./renda.mjs";
import { suuji } from "./suuji.mjs";

/**
 * @typedef {object} Event 種目の決まり
 * @property {number} limitMs 競技の時間の上限
 * @property {(options: { shade: boolean }) => any} createProblem 全員に同じ問題を作る
 * @property {(raw: any, context: { problem: any, elapsedMs: number }) => any} parse
 *   端末から届いた記録を確かめて、残す形にする。おかしければ null を返す
 * @property {(record: any, problem: any) => number} key 順位を決める数。小さいほど上位。同じなら同着
 * @property {(record: any, problem: any) => string} text 画面に出す記録。key が同じかどうかが読み取れる細かさにする
 * @property {(record: any, problem: any) => number} plot 全員の分布を描くための数
 * @property {(rows: { id: string, rank: number, record: any }[], problem: any) => null | { title: string, id: string, text: string }} award
 *   面白い記録を1つ選ぶ。rows は順位順で、記録のある人だけ
 * @property {(problem: any) => any} [reveal] 結果で見せる問題（見本の色など）
 */
/** @type {Record<string, Event>} */
export const EVENTS = { pittari, hansha, iro, suuji, kioku, renda };
