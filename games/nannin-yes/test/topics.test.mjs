import assert from "node:assert/strict";
import { test } from "node:test";
import { BUILTIN_TOPICS } from "../server/topics.mjs";
import { CODE_ALPHABET, normalizeCode } from "party-kit/shared";
import { GENERATIONS, TOPIC_MAX } from "../shared/constants.mjs";
import { parseRuby, stripRuby } from "../shared/ruby.mjs";
import { pickUnusedTopic } from "../shared/topics.mjs";

test("ふりがな記法を分解する", () => {
  assert.deepEqual(parseRuby("{朝|あさ}ごはんが{好|す}き"), [
    { text: "朝", ruby: "あさ" }, { text: "ごはんが" }, { text: "好", ruby: "す" }, { text: "き" },
  ]);
  assert.equal(stripRuby("{朝|あさ}ごはん"), "朝ごはん");
});

test("崩れた記法や HTML は、ただの文字として扱う", () => {
  for (const text of ["{朝", "{朝|}", "{|あさ}", "{a|b|c}", "朝|あさ}", "<img src=x onerror=alert(1)>", ""]) {
    assert.equal(stripRuby(text), text);
    assert.ok(parseRuby(text).every((part) => part.ruby === undefined));
  }
});

test("内蔵のお題は50問で重複がなく、固定の文言にふりがな記法を使わない", () => {
  assert.equal(BUILTIN_TOPICS.length, 50);
  assert.equal(new Set(BUILTIN_TOPICS.map((t) => t.text)).size, 50);
  for (const { text } of BUILTIN_TOPICS) assert.ok(text.length > 0 && [...text].length <= TOPIC_MAX, text);
  for (const text of [...BUILTIN_TOPICS.map((t) => t.text), ...GENERATIONS.map((g) => g.label)]) {
    assert.doesNotMatch(text, /[{}|]/, text);
  }
});

test("ランダムは未使用から選び、続けて同じお題を出さない", () => {
  const topics = [{ id: "a", used: true }, { id: "b", used: false }, { id: "c", used: false }];
  for (const r of [0, 0.5, 0.99]) assert.notEqual(pickUnusedTopic(topics, null, () => r).id, "a");
  assert.equal(pickUnusedTopic(topics, "b", () => 0).id, "c");
  assert.equal(pickUnusedTopic([{ id: "b", used: false }], "b").id, "b");
  assert.equal(pickUnusedTopic([{ id: "a", used: true }]), null);
});

test("部屋コード", () => {
  assert.doesNotMatch(CODE_ALPHABET, /[0O1IL]/);
  assert.equal(normalizeCode(" ａｂ3 d "), "AB3D");
  assert.equal(normalizeCode({}), "");
});
