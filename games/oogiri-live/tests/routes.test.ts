import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pageUrl, parseRoute } from '../client/src/lib/routes.ts'

const parse = (base: string, url: string) => parseRoute(base, new URL(url, 'http://localhost'))

test('単独でもハブでも、作った URL から同じ画面と部屋コードに戻る', () => {
  for (const base of ['/', '/oogiri-live/']) {
    for (const page of ['admin', 'projector', 'player'] as const) {
      const url = pageUrl(base, page, 'ACDE')
      assert.equal(url, `${base}${page}?room=ACDE`)
      assert.deepEqual(parse(base, url), { page, code: 'ACDE', given: 'ACDE' })
    }
    assert.equal(parse(base, base), 'top')
  }
  assert.equal(parse('/oogiri-live/', '/oogiri-live'), 'top')
})

test('部屋コードは整えて受け取り、ないか正しくなければ null にする', () => {
  assert.deepEqual(parse('/', '/player/?room=ac%20de'), { page: 'player', code: 'ACDE', given: 'ac de' })
  assert.deepEqual(parse('/', '/player'), { page: 'player', code: null, given: '' })
  assert.deepEqual(parse('/', '/admin?room=ACDEFG'), { page: 'admin', code: null, given: 'ACDEFG' })
})

test('前の形の URL と、知らない URL は受け付けない', () => {
  for (const path of ['/host/ACDE', '/room/ACDE', '/screen/ACDE', '/player/ACDE', '/constructor']) {
    assert.equal(parse('/', path), null, path)
  }
  assert.equal(parse('/oogiri-live/', '/player?room=ACDE'), null)
})
