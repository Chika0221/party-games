import assert from 'node:assert/strict'
import { test } from 'node:test'
import { phrasesOf, phraseStarts } from '../client/src/lib/phrases.ts'
import { fitText } from '../client/src/pages/screen/fitText.ts'
import { graphemesOf } from '../shared/timeline.ts'

test('語尾・助詞・句読点は、前の言葉から離さない', () => {
  assert.deepEqual(phrasesOf('結論から言うと、無理です。'), ['結論から', '言うと、', '無理です。'])
  assert.deepEqual(phrasesOf('上司に怒られずに会社を休む方法を教えて'), ['上司に', '怒られずに', '会社を', '休む', '方法を', '教えて'])
  assert.deepEqual(phrasesOf('できるだけ具体的に、安全性を'), ['できるだけ', '具体的に、', '安全性を'])
  assert.deepEqual(phrasesOf('「休み」が欲しい！？'), ['「休み」が', '欲しい！？'])
})

test('改行・空白・絵文字があっても、つなげると元の文章に戻る', () => {
  for (const text of ['', 'あ', 'ステップ1: 寝る。\n\nステップ2: 起きる', 'I am an AI, sorry!! 😂👨‍👩‍👧‍👦すみません…', 'あ'.repeat(100), '（（「', '  空白  ']) {
    assert.equal(phrasesOf(text).join(''), text)
  }
})

test('1文字ずつ並べたときも、同じ場所で折り返せる', () => {
  const chars = graphemesOf('家族👨‍👩‍👧‍👦と相談。無理です。')
  const starts = [...phraseStarts(chars)].map((i) => chars.slice(i).join(''))
  assert.ok(starts.includes('無理です。'))
  assert.ok(!starts.includes('す。') && !starts.includes('です。'))
})

test('少し小さくすれば行が減るときは、文字を小さくする', () => {
  const box = { width: 74, height: 25, lineHeight: 1.4, max: 6, min: 2.2 }
  const size = fitText('いい質問ですね！\n結論から言うと、無理です。', box)
  assert.ok(size < 6 && size >= 6 * 0.85)
  assert.ok(13.5 * size <= box.width)
  assert.equal(fitText('無理です。', box), 6)
  // 言葉の途中で折り返さないと入らない長さでも、枠に収まる大きさを返す
  assert.ok(fitText('あ'.repeat(100), box) >= box.min)
})
