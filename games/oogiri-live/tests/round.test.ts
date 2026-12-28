import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { HostAction } from '../shared/protocol.ts'
import {
  addParticipant,
  createRoom,
  detach,
  kickParticipant,
  resumeParticipant,
  type Participant,
} from '../server/game/room.ts'
import {
  advanceByClock,
  advanceByHost,
  postQuestion,
  removeQuestion,
  setExcluded,
  setLikes,
  setSide,
  slotsFor,
  startRound,
  submitAnswer,
} from '../server/game/round.ts'
import { rankDescending, scoreRound } from '../server/game/scoring.ts'
import { toHostState, toRoomState, toScreenState, toSelfState } from '../server/game/views.ts'
import { nameKey, normalizeAnswer, normalizeQuestion } from '../shared/rules.ts'

const timings = { questionMs: 10_000, answeringMs: 60_000, likeGraceMs: 1_000, resumeGraceMs: 5_000, showScale: 0 }
const OK = { ok: true }
const rejected = (error: string) => ({ ok: false, error })

/** 時計を手で進める、1部屋分の遊び場 */
class Game {
  now = 0
  room = createRoom({ code: 'ACDE', hostToken: 'host-secret', now: 0 })
  players: Participant[] = []
  #nextId = 0

  constructor(count: number) {
    for (let i = 0; i < count; i++) this.join(`参加者${i}`)
  }
  join(name: string): Participant {
    const n = this.#nextId++
    const result = addParticipant(this.room, { id: `p${n}`, token: `secret-${n}`, name, connectionId: `conn-${n}` })
    assert.ok(result.ok)
    this.players.push(result.participant)
    return result.participant
  }
  wait(ms: number) {
    this.now += ms
    return advanceByClock(this.room, this.now, timings)
  }
  host(action: HostAction, step = this.room.step) {
    return advanceByHost(this.room, { step, action, now: this.now, random: () => 0 }, timings)
  }
  begin(text = '質問') {
    assert.deepEqual(startRound(this.room, { step: this.room.step, text, now: this.now }, timings), OK)
    this.wait(timings.questionMs)
    assert.equal(this.room.phase, 'answering')
  }
  answer(player: number, text = `回答${player}`, round = this.round.id) {
    const id = `answer-of-${player}-${this.round.id}`
    return submitAnswer(this.room, this.players[player]!, { id, round, text, now: this.now })
  }
  like(player: number, answerId: string, count: number) {
    return setLikes(this.room, this.players[player]!, { answerId, count, now: this.now })
  }
  get round() {
    return this.room.round!
  }
  get current() {
    return this.round.presented[this.round.position]!
  }
  self(player: number) {
    return toSelfState(this.room, this.players[player]!)
  }
  view() {
    return toRoomState(this.room, this.now)
  }
}
const accepted = { ok: true, outcome: 'accepted' }

test('AI側の枠は接続中の人数の半分で、1〜8人になる', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 15, 16, 17, 50].map(slotsFor), [1, 1, 1, 1, 2, 2, 7, 8, 8, 8])
})

test('質問と回答は100文字まで。回答の改行は5行までに詰める', () => {
  assert.equal(normalizeQuestion(' a\n b '), 'a b')
  assert.equal(normalizeQuestion('😀'.repeat(100)), '😀'.repeat(100))
  assert.equal(normalizeAnswer('1\r\n\n 2\n3'), '1\n2\n3')
  assert.equal(normalizeAnswer('1\n2\n3\n4\n5\n6'), '1\n2\n3\n4\n5 6')
  for (const bad of ['', ' \n ', '\u200b', 'あ'.repeat(101), 'x'.repeat(5000), 1, null, {}]) {
    assert.equal(normalizeQuestion(bad), null)
    assert.equal(normalizeAnswer(bad), null)
  }
})

test('同じ名前では参加できない。切断中の人の名前も使えず、退出すると空く', () => {
  assert.equal(nameKey('Ｔａｒｏ　１'), nameKey('taro 1'))
  assert.equal(nameKey('ﾀﾛｳ'), nameKey('タロウ'))
  assert.notEqual(nameKey('たろう'), nameKey('タロウ'))
  const game = new Game(0)
  game.join('Taro')
  detach(game.room, 'conn-0')
  const retry = () => addParticipant(game.room, { id: 'x', token: 'x', name: 'ｔａｒｏ\u200b', connectionId: 'x' })
  assert.deepEqual(retry(), rejected('name_taken'))
  kickParticipant(game.room, 'p0')
  assert.equal(retry().ok, true)
})

test('質問の投稿は1人3問まで。使うか消すと、また投稿できる', () => {
  const game = new Game(3)
  const post = (text: unknown, player = 0) => postQuestion(game.room, game.players[player]!, { id: `q-${player}-${text}`, text })
  assert.deepEqual(['a', 'b', 'c'].map((t) => post(t)), [OK, OK, OK])
  assert.deepEqual(post('a'), OK, '送り直しは二重に登録しない')
  assert.deepEqual(post('d'), rejected('too_many_questions'))
  assert.deepEqual(post('d', 1), OK)
  assert.deepEqual(post(' '), rejected('invalid_text'))
  assert.equal(game.self(0).questionsLeft, 0)
  assert.deepEqual(removeQuestion(game.room, 'q-0-a'), OK)
  assert.deepEqual(removeQuestion(game.room, 'q-0-a'), rejected('question_not_found'))
  assert.equal(game.self(0).questionsLeft, 1)
  startRound(game.room, { step: game.room.step, questionId: 'q-0-b', now: 0 }, timings)
  assert.equal(game.view().round?.question, 'b')
  assert.equal(game.self(0).questionsLeft, 2)
  kickParticipant(game.room, 'p0')
  assert.deepEqual(
    toHostState(game.room).questions.filter((q) => !q.preset).map((q) => q.text),
    ['d'],
  )
})

test('接続中の2人がそろうと始められ、10秒で回答、60秒で確認へ進む', () => {
  const game = new Game(2)
  detach(game.room, 'conn-1')
  const start = () => startRound(game.room, { step: game.room.step, questionId: 'preset-1', now: game.now }, timings)
  assert.deepEqual(start(), rejected('not_enough_players'))
  assert.ok(game.room.questions.some((q) => q.id === 'preset-1'), '始められなければ質問は残る')
  resumeParticipant(game.room, 'secret-1', 'conn-1b')
  assert.deepEqual(start(), OK)
  assert.equal(game.wait(9_999), false)
  assert.equal(game.view().remainingMs, 1)
  assert.equal(game.wait(1), true)
  assert.equal(game.room.phase, 'answering')
  assert.deepEqual(game.view().slots, { total: 1, left: 1 })
  assert.equal(game.wait(59_999), false)
  assert.equal(game.wait(1), true)
  assert.equal(game.room.phase, 'checking')
  assert.equal(game.wait(1e9), false, '司会を待つ段階は時間で進まない')
})

test('枠は先着順で、最後の1枠に同時に届いても1人だけが入る', () => {
  const game = new Game(6)
  game.begin()
  assert.deepEqual([0, 1, 2, 3].map((n) => game.answer(n)), [
    accepted,
    accepted,
    accepted,
    { ok: true, outcome: 'full' },
  ])
  assert.equal(game.room.phase, 'checking')
  assert.equal(game.self(2).round?.side, 'ai')
  assert.equal(game.self(3).round?.side, 'human')
})

test('回答は1人1回。同じ内容の送り直しは受け付け済みと返す', () => {
  const game = new Game(6)
  game.begin()
  assert.deepEqual(game.answer(0, 'x'), accepted)
  assert.deepEqual(game.answer(0, 'x'), accepted)
  assert.deepEqual(game.answer(0, 'y'), rejected('already_answered'))
  assert.equal(game.round.answers.length, 1)
})

test('締め切りの時刻ちょうどからは受け付けない。前のラウンドの回答も受け付けない', () => {
  const game = new Game(4)
  game.begin()
  const oldRound = game.round.id
  game.now += 59_999
  assert.deepEqual(game.answer(0), accepted)
  game.now += 1
  // タイマーより先に届いた場合
  assert.deepEqual(game.answer(1), { ok: true, outcome: 'closed' })
  game.wait(0)
  assert.deepEqual(game.answer(1), { ok: true, outcome: 'closed' })
  game.host('present')
  game.host('result')
  game.wait(timings.likeGraceMs)
  game.begin()
  assert.deepEqual(game.answer(1, 'x', oldRound), { ok: true, outcome: 'closed' })
  assert.equal(game.round.answers.length, 0)
})

test('人間側に回っても、枠が空いていれば回答に戻れる', () => {
  const game = new Game(4)
  game.begin()
  const side = (value: unknown, round: unknown = game.round.id) => setSide(game.room, game.players[0]!, { round, side: value })
  assert.deepEqual(side('human'), OK)
  assert.equal(game.self(0).round?.side, 'human')
  assert.deepEqual(side('undecided'), OK)
  assert.equal(game.self(0).round?.side, 'undecided')
  side('human')
  assert.deepEqual(game.answer(0), accepted)
  assert.equal(game.self(0).round?.side, 'ai')
  assert.deepEqual(side('human'), rejected('already_answered'))
  assert.deepEqual(side('ai'), rejected('invalid_request'))
  assert.deepEqual(side('human', 99), rejected('wrong_phase'))
})

/** 回答者を決めて発表まで進める。random が常に0なので、発表順は ids の並びで確かめる */
function presentingGame(count: number, answerers: number[]) {
  const game = new Game(count)
  game.begin()
  for (const n of answerers) assert.deepEqual(game.answer(n), accepted)
  if (game.room.phase === 'answering') game.host('close')
  assert.deepEqual(game.host('present'), OK)
  return game
}

test('いいねは人間側だけが、発表中の回答に10回まで押せる', () => {
  const game = presentingGame(6, [0, 1])
  const { id } = game.current
  const other = game.round.presented[1]!.id
  assert.deepEqual(game.like(2, id, 4), OK)
  assert.deepEqual(game.like(2, id, 4), OK)
  assert.deepEqual(game.like(2, id, 3), OK, '遅れて届いた小さい値は無視する')
  assert.equal(game.view().presenting?.likes, 4)
  assert.deepEqual(game.self(2).round?.likes, { answerId: id, count: 4 })
  for (const count of [11, 0, -1, 1.5, NaN, Infinity]) {
    assert.deepEqual(game.like(2, id, count), rejected('invalid_request'))
  }
  assert.deepEqual(game.like(2, other, 1), rejected('stale'))
  assert.deepEqual(game.like(0, id, 1), rejected('forbidden'))
  assert.deepEqual(game.like(1, id, 1), rejected('forbidden'))
  assert.equal(game.self(0).round?.likes, null)
  assert.equal(game.view().presenting?.likes, 4)
})

test('次へ進んだ直後だけ、前の回答に届きかけの「いいね」を受け付ける', () => {
  const game = presentingGame(6, [0, 1])
  const first = game.current.id
  assert.deepEqual(game.host('next'), OK)
  game.now += 999
  assert.deepEqual(game.like(2, first, 5), OK)
  game.now += 1
  assert.deepEqual(game.like(2, first, 6), rejected('stale'))
  const last = game.current.id
  assert.deepEqual(game.host('result'), OK)
  assert.equal(game.view().presenting?.closing, true)
  assert.deepEqual(game.like(3, last, 7), OK)
  assert.equal(game.wait(1_000), true)
  assert.deepEqual(game.view().result?.map((r) => [r.id, r.likes]), [
    [last, 7],
    [first, 5],
  ])
  assert.deepEqual(game.like(3, last, 8), rejected('wrong_phase'))
})

test('同じ画面から二重に届いた司会の操作では、1つしか進まない', () => {
  const game = presentingGame(8, [0, 1, 2])
  const { step } = game.room
  assert.deepEqual(game.host('result'), rejected('wrong_phase'), '最後の回答までは結果を出せない')
  assert.deepEqual(game.host('next', step), OK)
  assert.deepEqual(game.host('next', step), rejected('stale'))
  assert.equal(game.round.position, 1)
  game.host('next')
  assert.deepEqual(game.host('next'), rejected('wrong_phase'))
  const last = game.room.step
  assert.deepEqual(game.host('result', last), OK)
  assert.deepEqual(game.host('result', last), rejected('stale'))
  assert.deepEqual(game.host('result'), rejected('wrong_phase'))
  game.wait(1_000)
  const result = game.room.step
  const start = () => startRound(game.room, { step: result, questionId: 'preset-1', now: game.now }, timings)
  assert.deepEqual(start(), OK)
  assert.deepEqual(start(), rejected('stale'))
  assert.deepEqual(advanceByHost(game.room, { step: game.room.step, action: 'x', now: 0, random: Math.random }, timings), rejected('invalid_request'))
})

test('外した回答は発表も得点もされず、戻すと発表される', () => {
  const game = new Game(6)
  game.begin()
  for (const n of [0, 1, 2]) game.answer(n)
  const [a, b] = game.round.answers.map((x) => x.id) as [string, string]
  const exclude = (answerId: unknown, excluded: unknown) => setExcluded(game.room, { answerId, excluded })
  exclude(a, true)
  exclude(b, true)
  assert.equal(game.self(0).round?.answer?.turn, 'waiting', '確認中は本人に知らせない')
  assert.deepEqual(exclude(b, false), OK)
  assert.deepEqual(exclude('none', true), rejected('stale'))
  assert.deepEqual(exclude(a, 'yes'), rejected('invalid_request'))
  game.host('present')
  assert.deepEqual(exclude(b, true), rejected('wrong_phase'))
  assert.equal(game.view().presenting?.count, 2)
  assert.equal(game.self(0).round?.answer?.turn, 'withheld')
  assert.deepEqual(game.like(0, game.current.id, 1), rejected('forbidden'), '外された人もAI側のまま')
})

test('回答がない、またはすべて外されたら、発表せずに結果へ進む', () => {
  const none = new Game(3)
  none.begin()
  none.wait(60_000)
  assert.deepEqual(none.host('present'), OK)
  assert.equal(none.room.phase, 'result')
  assert.deepEqual(none.view().result, [])

  const excluded = new Game(3)
  excluded.begin()
  excluded.answer(0)
  setExcluded(excluded.room, { answerId: excluded.round.answers[0]!.id, excluded: true })
  excluded.host('present')
  assert.deepEqual(excluded.view().result, [])
  assert.equal(excluded.self(0).score, 0)
  excluded.begin()
  assert.equal(excluded.round.number, 2)
})

test('順位は同数なら同じで、次の順位をとばす', () => {
  const ranks = (values: number[]) => rankDescending(values, (v) => v).map((r) => r.rank)
  assert.deepEqual(ranks([5, 9, 9, 1]), [1, 1, 3, 4])
  assert.deepEqual(ranks([3, 2, 2, 1]), [1, 2, 2, 4])
  assert.deepEqual(ranks([]), [])
})

const answers = (...likes: Record<string, number>[]) =>
  likes.map((l, i) => ({ id: `a${i}`, authorId: `ai${i}`, likes: new Map(Object.entries(l)) }))
const pointsOf = (score: ReturnType<typeof scoreRound>) => Object.fromEntries(score.points)

test('1〜3位に3・2・1点、1位をいちばん推した人間に1点', () => {
  const score = scoreRound(answers({ h1: 10, h2: 5 }, { h1: 9 }, { h2: 6 }, { h2: 1 }), ['h1', 'h2', 'h3'])
  // h2 は3位の回答をいちばん多く推したので得点なし
  assert.deepEqual(pointsOf(score), { ai0: 3, ai1: 2, ai2: 1, h1: 1 })
  assert.deepEqual(score.answers.map((a) => [a.rank, a.points]), [[1, 3], [2, 2], [3, 1], [4, 0]])
})

test('同点の1位は全員3点で、次は3位。どちらかを推した人間にも1点', () => {
  const score = scoreRound(answers({ h1: 5 }, { h2: 5 }, { h3: 2 }), ['h1', 'h2', 'h3'])
  assert.deepEqual(pointsOf(score), { ai0: 3, ai1: 3, ai2: 1, h1: 1, h2: 1 })
})

test('「いいね」が0の回答は得点なし。全部に10回押した人間も得点なし', () => {
  const zero = scoreRound(answers({}, {}), ['h1'])
  assert.deepEqual(pointsOf(zero), {})
  assert.deepEqual(zero.answers.map((a) => a.rank), [null, null])
  const all = scoreRound(answers({ h1: 10, h2: 1 }, { h1: 10 }, {}), ['h1', 'h2'])
  assert.deepEqual(pointsOf(all), { ai0: 3, ai1: 2, h2: 1 })
})

test('切断しても回答・いいね・得点が残り、復帰すると元に戻る', () => {
  const game = presentingGame(6, [0])
  game.like(2, game.current.id, 6)
  for (const n of [0, 2]) detach(game.room, `conn-${n}`)
  resumeParticipant(game.room, 'secret-2', 'conn-2b')
  assert.deepEqual(game.self(2).round?.likes, { answerId: game.current.id, count: 6 })
  assert.equal(game.self(0).round?.answer?.turn, 'now')
  game.host('result')
  game.wait(1_000)
  resumeParticipant(game.room, 'secret-0', 'conn-0b')
  assert.deepEqual([game.self(0).score, game.self(0).round?.points], [3, 3])
  assert.equal(game.self(2).score, 1)
})

test('途中参加した人は、回答中なら回答でき、発表中なら人間側になる', () => {
  const game = new Game(4)
  game.begin()
  game.join('途中1')
  assert.deepEqual(game.view().slots, { total: 2, left: 2 }, '枠は回答を始めたときのまま')
  assert.deepEqual(game.answer(4), accepted)
  game.host('close')
  game.host('present')
  game.join('途中2')
  assert.equal(game.self(5).round?.side, 'human')
  assert.deepEqual(game.like(5, game.current.id, 1), OK)
})

test('退出した人の回答は、発表前なら消えて枠も空き、発表中なら名前を伏せて残る', () => {
  const early = new Game(4)
  early.begin()
  early.answer(0)
  kickParticipant(early.room, 'p0')
  assert.deepEqual(early.view().slots, { total: 2, left: 2 })
  early.answer(1)
  early.answer(2)
  kickParticipant(early.room, 'p1')
  assert.equal(toHostState(early.room).answers?.length, 1)

  const late = presentingGame(6, [0, 1])
  late.like(2, late.current.id, 3)
  const author = late.current.authorId
  kickParticipant(late.room, author)
  kickParticipant(late.room, 'p2')
  assert.deepEqual([late.view().presenting?.count, late.view().presenting?.likes], [2, 3])
  late.host('next')
  late.host('result')
  late.wait(1_000)
  assert.deepEqual(late.view().result?.map((r) => [r.author === null, r.likes, r.rank]), [
    [true, 3, 1],
    [false, 0, null],
  ])
})

test('総合結果のあと、同じ参加者で得点を0に戻して遊べる', () => {
  const game = presentingGame(4, [0])
  game.like(1, game.current.id, 1)
  assert.deepEqual(game.host('end'), rejected('wrong_phase'))
  game.host('result')
  game.wait(1_000)
  assert.deepEqual(game.host('end'), OK)
  assert.deepEqual(game.view().ranking, [
    { name: '参加者0', score: 3, rank: 1 },
    { name: '参加者1', score: 1, rank: 2 },
  ])
  assert.deepEqual([game.self(0).rank, game.self(3).rank], [1, 3])
  const oldRound = game.round.id
  assert.deepEqual(game.host('restart'), OK)
  assert.equal(game.room.phase, 'lobby')
  assert.equal(game.self(0).score, 0)
  game.begin()
  assert.equal(game.round.number, 1)
  assert.notEqual(game.round.id, oldRound)
})

test('結果が出るまで、書いた人が分かる情報を誰にも送らない', () => {
  const game = new Game(6)
  game.begin()
  game.answer(0)
  game.answer(1)
  const everyone = () => JSON.stringify([game.view(), toScreenState(game.room, game.now), toSelfState(game.room, game.players[3]!)])
  assert.doesNotMatch(everyone(), /回答\d|answer-of/, '発表前の回答は、本人と司会以外に送らない')
  game.host('close')
  assert.doesNotMatch(everyone(), /回答\d|answer-of/)
  const checking = toHostState(game.room)
  assert.equal(checking.answers?.length, 2)
  assert.ok(checking.answers.every((a) => !('author' in a)))
  game.host('present')
  assert.doesNotMatch(JSON.stringify([game.view(), toScreenState(game.room, 0)]), /参加者|"p\d"|secret/)
  assert.equal(toHostState(game.room).answers, undefined)
  assert.doesNotMatch(JSON.stringify(game.self(3)), /参加者[01]|"p[01]"/)
})

test('発表順は乱数で決まり、受け付け順のままにならない', () => {
  const game = presentingGame(6, [0, 1, 2])
  // random が0のときの並び
  assert.deepEqual(game.round.presented.map((a) => a.authorId), ['p1', 'p2', 'p0'])
})
