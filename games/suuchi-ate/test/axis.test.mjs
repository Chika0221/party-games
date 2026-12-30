import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAxis, placeOf, stackGuesses } from "../shared/axis.mjs";

const axisOf = (values, options = {}) => buildAxis({ values, measure: "diff", percent: false, decimals: 0, ...options });
const stack = (values, axis) => stackGuesses(values.map((value) => ({ value })), axis, 10);

test("離れすぎた答えは端にまとめ、残りは範囲に入る", () => {
  const values = [90, 95, 100, 110, 120, 9_000_000];
  const { columns, left, right } = stack(values, axisOf(values));
  assert.equal(columns.flat().length, 5);
  assert.deepEqual([left.length, right.length], [0, 1]);
});

test("正解と近かった答えは、必ず範囲に入る", () => {
  const values = [10, 11, 12, 13, 900];
  const axis = axisOf(values, { must: [1000, 900] });
  assert.equal(stack(values, axis).right.length, 0);
  assert.ok(placeOf(axis, 1000) <= 1);
});

test("比の問題は対数の目盛り", () => {
  const axis = axisOf([1e4, 1e6, 1e8], { measure: "ratio" });
  assert.ok(axis.log);
  assert.ok(Math.abs(placeOf(axis, 1e6) - 0.5) < 1e-9);
});

test("答えが1つ、全員同じ、0、負の数、だれも答えないときも目盛りができる", () => {
  for (const measure of ["diff", "ratio"]) {
    for (const values of [[], [5], [7, 7, 7], [1, 1e12], ...(measure === "diff" ? [[0], [0, 0], [-41, -30, 5], [-89.2]] : [])]) {
      const axis = axisOf(values, { measure, decimals: 1 });
      assert.ok(axis.hi > axis.lo && axis.ticks.length >= 2 && axis.ticks.length <= 12, `${measure} ${values} ${axis.ticks.length}`);
      const { columns, left, right } = stack(values, axis);
      assert.equal(columns.flat().length + left.length + right.length, values.length);
    }
  }
  assert.deepEqual([axisOf([40], { percent: true }).lo, axisOf([40], { percent: true }).hi], [-4, 104]);
});
