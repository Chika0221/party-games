// 演出の時間割の単体テスト。

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ANSWER_PACE, answerTimeline, graphemesOf, questionTimeline, revealTimeline } from '../shared/timeline.ts'

/** i文字目が出てから、次の文字が出るまで */
const gapAfter = (text: string, char: string) => {
  const { chars, at } = answerTimeline(text)
  const i = chars.lastIndexOf(char)
  return at[i + 1]! - at[i]!
}
const punchOf = (text: string) => {
  const { chars, punchAt } = answerTimeline(text)
  return punchAt === null ? null : chars.slice(punchAt).join('')
}

test('短い回答は2〜3秒台で出し終わり、「考え中…」が必ず入る', () => {
  for (const text of ['無', '無理です', 'わかりません。', '上司の上司に聞いてください']) {
    const { at, endMs } = answerTimeline(text)
    assert.ok(at[0]! >= ANSWER_PACE.thinkingMs, text)
    assert.ok(endMs >= 2_000 && endMs <= 3_300, `${text}: ${endMs}`)
  }
})

test('100文字でも、句読点や改行が多くても、上限の時間に収まる', () => {
  const texts = ['あ'.repeat(100), 'あ、'.repeat(50), 'あ。'.repeat(50), `${'あ'.repeat(19)}\n`.repeat(5), '👨‍👩‍👧‍👦'.repeat(14)]
  for (const text of texts) {
    const { at, endMs } = answerTimeline(text)
    assert.ok(endMs <= ANSWER_PACE.maxMs + 1, `${endMs}`)
    assert.ok(at.every((time, i) => i === 0 || time > at[i - 1]!), '1文字ずつ順に出る')
  }
  assert.ok(answerTimeline('あ'.repeat(100)).endMs > 8_000)
})

test('読点、句点、改行の順に長く間を取り、続く記号では1回だけ取る', () => {
  const tail = 'ああああああああああああああああああああああ'
  const comma = gapAfter(`い、${tail}`, '、')
  const stop = gapAfter(`い。${tail}`, '。')
  const line = gapAfter(`い\n${tail}`, '\n')
  assert.ok(ANSWER_PACE.charMs < comma && comma < stop && stop < line)
  assert.equal(gapAfter(`い！？${tail}`, '！'), ANSWER_PACE.charMs)
  assert.equal(gapAfter(`い！？${tail}`, '？'), stop)
  assert.equal(gapAfter(`「い。」${tail}`, '。'), ANSWER_PACE.charMs)
  assert.equal(gapAfter(`「い。」${tail}`, '」'), stop)
  assert.equal(gapAfter('い。\n' + tail, '\n'), line)
})

test('最後のひと言の前に、いちばん長い間を取る', () => {
  assert.equal(punchOf('いい質問ですね！結論から言うと、無理です。'), '無理です。')
  assert.equal(punchOf('桃太郎は鬼を退治しました'), '退治しました')
  assert.equal(punchOf('上司の上司に聞いてください'), '聞いてください')
  assert.equal(punchOf('1行目\n2行目\n寝る'), '寝る')
  assert.equal(punchOf('わかりません。'), null)
  assert.equal(punchOf('あ'), null)
  const { at, punchAt } = answerTimeline('はい。そうですね。結論から言うと、無理です。')
  const gaps = at.slice(1).map((time, i) => time - at[i]!)
  assert.equal(Math.max(...gaps), gaps[punchAt! - 1])
})

test('絵文字や結合文字を途中で割らず、つなげると元の文章に戻る', () => {
  const text = '家族👨‍👩‍👧‍👦と🇯🇵と👍🏽とが\u3099\ne\u0301'
  const { chars, at } = answerTimeline(text)
  assert.deepEqual(chars, ['家', '族', '👨‍👩‍👧‍👦', 'と', '🇯🇵', 'と', '👍🏽', 'と', 'が\u3099', '\n', 'e\u0301'])
  assert.equal(chars.join(''), text)
  assert.equal(at.length, chars.length)
  assert.deepEqual(graphemesOf(''), [])
})

test('区切りの最後は、いつも最後の文字になる', () => {
  for (const text of ['あ', 'はい。無理。', 'a\nb']) {
    const { chars, breaks } = answerTimeline(text)
    assert.equal(breaks.at(-1), chars.length - 1)
  }
})

test('質問は長くても5秒以内に送信され、10秒の段階に読む時間が残る', () => {
  for (const text of ['あ', 'あ'.repeat(100)]) {
    const { at, sentAt, endMs } = questionTimeline(text)
    assert.ok(at.at(-1)! < sentAt && sentAt < endMs && endMs <= 5_000)
  }
})

test('結果は下から順に出て、1位の前にためがあり、8件でも12秒以内に終わる', () => {
  const { at, drumAt, topAt, nameAt, endMs } = revealTimeline([1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual([...at].sort((a, b) => b - a), at)
  assert.equal(at[0], topAt)
  assert.ok(at[1]! < drumAt && drumAt + 1_500 <= topAt && topAt < nameAt && nameAt < endMs)
  assert.ok(endMs <= 12_000, `${endMs}`)
  assert.ok(revealTimeline([null, null, null, null, null, null, null, null]).endMs <= 12_000)
})

test('同点の1位は同時に出る。1件だけ、該当なし、0件でも時間割ができる', () => {
  const tie = revealTimeline([1, 1, 3])
  assert.deepEqual([tie.at[0], tie.at[1]], [tie.topAt, tie.topAt])
  assert.ok(tie.at[2]! < tie.drumAt)
  assert.deepEqual(revealTimeline([1]).at, [revealTimeline([1]).topAt])
  assert.ok(revealTimeline([1]).endMs < 6_000)
  const none = revealTimeline([null, null])
  assert.ok(none.at.every((time) => time < none.drumAt))
  assert.deepEqual(revealTimeline([]).at, [])
  assert.ok(revealTimeline([]).endMs > 0)
})
