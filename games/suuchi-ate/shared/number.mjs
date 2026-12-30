/** 数の読み取りと表示。サーバーと画面の両方で使う。 */
import { DECIMALS_MAX } from "./constants.mjs";

const UNITS = [
  { name: "兆", size: 1e12 },
  { name: "億", size: 1e8 },
  { name: "万", size: 1e4 },
];
const NUM = "(\\d+(?:\\.\\d*)?|\\.\\d+)";
const PATTERN = new RegExp(`^(-?)(?:${NUM}兆)?(?:${NUM}億)?(?:${NUM}万)?${NUM}?$`);

/** 小数の桁に丸めて、計算の誤差を消す。 @param {number} value */
const tidy = (value) => Number(value.toFixed(DECIMALS_MAX)) + 0;

/**
 * 「1200万」「1億2000万」「1.5億」「-41」などを数にする。読めなければ null。
 * @param {string} text
 * @returns {number | null}
 */
export function parseNumber(text) {
  const plain = text.normalize("NFKC").replace(/[\s,、]/g, "").replace(/^[−ー‐–—]/, "-");
  const match = PATTERN.exec(plain);
  if (!match || !/\d/.test(plain)) return null;
  const [, sign, ...parts] = match;
  const total = parts.reduce((sum, part, i) => sum + (part ? Number(part) * (UNITS[i]?.size ?? 1) : 0), 0);
  return tidy(sign ? -total : total);
}

/** 小数の桁数。 @param {number} value */
export function decimalsOf(value) {
  const [, tail = ""] = value.toFixed(DECIMALS_MAX).split(".");
  return tail.replace(/0+$/, "").length;
}

/**
 * 「1,200万」「55万3,407」のように、桁を読みやすくする。
 * @param {number} value
 * @returns {string}
 */
export function formatNumber(value) {
  const sign = value < 0 ? "−" : "";
  let rest = tidy(Math.abs(value));
  let text = "";
  for (const { name, size } of UNITS) {
    const count = Math.floor(rest / size);
    if (count > 0) text += `${count.toLocaleString("en-US")}${name}`;
    rest = tidy(rest - count * size);
  }
  if (rest > 0 || !text) text += rest.toLocaleString("en-US", { maximumFractionDigits: DECIMALS_MAX });
  return sign + text;
}
