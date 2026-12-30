import assert from "node:assert/strict";
import { test } from "node:test";
import { rankPlayers, scoreGuesses } from "../server/scoring.mjs";
import { decimalsOf, formatNumber, parseNumber } from "../shared/number.mjs";

const score = (values, answer, measure = "diff", multiplier = 1) =>
  Object.fromEntries(scoreGuesses(values.map((value, i) => ({ id: `${i}`, value })), { answer, measure }, multiplier).map((r) => [r.id, r.points]));

test("近い順に5・3・2点。同じ近さは同じ点で、次の順位は人数分とばす", () => {
  assert.deepEqual(score([1010, 1300, 1400, 1500], 1000), { 0: 5, 1: 3, 2: 2, 3: 0 });
  assert.deepEqual(score([800, 1200, 1300, 1400], 1000), { 0: 5, 1: 5, 2: 2, 3: 0 });
  assert.deepEqual(score([800, 1200, 1200, 1400], 1000), { 0: 5, 1: 5, 2: 5, 3: 0 });
});

test("ぴったりは+3点。10%以内は、順位の点と重ねずに1点", () => {
  assert.deepEqual(score([100, 101, 102, 110, 111], 100), { 0: 8, 1: 3, 2: 2, 3: 1, 4: 0 });
  assert.deepEqual(score([100], 100, "diff", 2), { 0: 16 });
  assert.deepEqual(score([-41, -40, -20, -44, 41], -41), { 0: 8, 1: 3, 2: 0, 3: 2, 4: 0 });
  assert.deepEqual(score([0, 1], 0), { 0: 8, 1: 3 });
});

test("比で測ると、2倍と半分は同じ近さ", () => {
  assert.deepEqual(score([50, 200, 10, 100_000], 100, "ratio"), { 0: 5, 1: 5, 2: 2, 3: 0 });
  assert.deepEqual(score([50, 200], 100, "diff"), { 0: 5, 1: 3 });
});

test("小数の計算の誤差で、同じ近さが違う順位にならない", () => {
  assert.deepEqual(score([95.3, 95.5], 95.4), { 0: 5, 1: 5 });
});

test("同点は同順位", () => {
  const players = [3, 5, 5, 1].map((s, i) => ({ id: `${i}`, name: `${i}`, score: s }));
  assert.deepEqual(rankPlayers(players).map((p) => p.rank), [1, 1, 3, 4]);
});

test("数の読み取り", () => {
  for (const [text, value] of [
    ["1200", 1200], ["１，２００", 1200], ["1200万", 12_000_000], ["1億2000万", 120_000_000], ["1.5億", 150_000_000],
    ["-41", -41], ["−89.2", -89.2], ["0", 0], ["-0", 0], [".5", 0.5], ["0.1万", 1000], ["1兆", 1e12],
  ]) assert.equal(parseNumber(text), value, text);
  for (const text of ["", "-", "万", "abc", "1.2.3", "1万2億", "1e5", "12円"]) assert.equal(parseNumber(text), null, text);
});

test("数の表示と小数の桁", () => {
  for (const [value, text] of [
    [0, "0"], [1200, "1,200"], [12_000_000, "1,200万"], [553_407, "55万3,407"], [123_070_000_000, "1,230億7,000万"],
    [-89.2, "−89.2"], [4.53, "4.53"], [0.1 + 0.2, "0.3"], [10_000.5, "1万0.5"], [1e12, "1兆"],
  ]) assert.equal(formatNumber(value), text);
  assert.deepEqual([3, 4.5, 14.98, -89.2, 500].map(decimalsOf), [0, 1, 2, 1, 0]);
});
