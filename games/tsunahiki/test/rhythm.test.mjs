import assert from "node:assert/strict";
import { test } from "node:test";
import { BEAT_WINDOW_MS, BRACE_MS, LEG_MS } from "../shared/constants.mjs";
import { PullCounter, isBrace, makeSchedule } from "../shared/rhythm.mjs";

const schedule = { duration: LEG_MS, beats: [2000, 4000], braces: [6000] };

test("予定表は、掛け声とふんばれが重ならず、時間の中に収まる", () => {
  for (let i = 0; i < 500; i++) {
    const made = makeSchedule();
    assert.ok(made.braces.length === 1 || made.braces.length === 2);
    assert.ok(made.beats.length >= 7);
    for (const at of made.beats) {
      assert.ok(at + BEAT_WINDOW_MS < LEG_MS);
      assert.ok(!isBrace(made, at - BEAT_WINDOW_MS) && !isBrace(made, at + BEAT_WINDOW_MS));
    }
    for (const at of made.braces) assert.ok(at + BRACE_MS < LEG_MS);
    assert.deepEqual(makeSchedule({ overtime: true }).braces, []);
  }
});

test("押した時刻だけで、ぴったりかを決める", () => {
  const counter = new PullCounter(schedule);
  const kinds = [-1, 0, 1649, 1650, 2350, 2351, 6000, LEG_MS].map((t) => counter.press(t));
  assert.deepEqual(kinds, ["off", "pull", "pull", "beat", "beat", "pull", "brace", "off"]);
  assert.deepEqual(counter.take(LEG_MS + 50), { t: LEG_MS, n: 3, b: 2, g: 1, h: BRACE_MS });
  assert.deepEqual(counter.take(LEG_MS + 60).n, 0);
});

test("どの1秒間を取っても10回まで", () => {
  const counter = new PullCounter(schedule);
  const kinds = Array.from({ length: 40 }, (_, i) => counter.press(i * 50));
  assert.equal(kinds.filter((kind) => kind !== "over").length, 20);
});

test("長押しは、ふんばれの間だけ数え、連打しながらでは数えない", () => {
  const counter = new PullCounter(schedule);
  counter.press(5500);
  assert.equal(counter.take(6500).h, 500);
  assert.equal(counter.take(7000).h, 500);
  counter.release(7100);
  assert.equal(counter.take(7500).h, 100);
  for (let t = 7500; t < 9000; t += 150) counter.press(t);
  counter.release(8900);
  assert.equal(counter.take(9000).h, 0);
});
