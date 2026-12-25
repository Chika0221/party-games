import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as settle } from 'node:timers/promises'
import { keepAwake } from '../client/src/lib/wakeLock.ts'

class FakeLock {
  released = false
  async release() {
    this.released = true
  }
}

class FakeDocument extends EventTarget {
  visibilityState: DocumentVisibilityState = 'visible'
  show(state: DocumentVisibilityState) {
    this.visibilityState = state
    this.dispatchEvent(new Event('visibilitychange'))
  }
}

function setup(request?: () => Promise<FakeLock>) {
  const doc = new FakeDocument()
  const locks: FakeLock[] = []
  const grant = async () => {
    const lock = new FakeLock()
    locks.push(lock)
    return lock
  }
  const wakeLock = { request: request ?? grant } as unknown as WakeLock
  const stop = keepAwake(doc as unknown as Document, wakeLock)
  return { doc, locks, stop, held: () => locks.filter((lock) => !lock.released).length }
}

test('画面を消さないようにし、やめると解除して取り直さない', async () => {
  const { doc, locks, stop, held } = setup()
  await settle()
  assert.equal(held(), 1)
  stop()
  assert.equal(held(), 0)
  doc.show('visible')
  await settle()
  assert.equal(locks.length, 1)
})

test('タブが隠れて解除されたら、表示に戻ったときに取り直す', async () => {
  const { doc, locks, stop, held } = setup()
  await settle()
  locks[0]!.released = true
  doc.show('hidden')
  await settle()
  assert.equal(held(), 0)
  doc.show('visible')
  await settle()
  assert.equal(held(), 1)
  stop()
  assert.equal(held(), 0)
})

test('取得を待つ間にやめたら、あとで取れたものも解除する', async () => {
  const { locks, stop, held } = setup()
  stop()
  await settle()
  assert.equal(locks.length, 1)
  assert.equal(held(), 0)
})

test('取得が重なっても、1つしか残さない', async () => {
  const { doc, locks, stop, held } = setup()
  doc.show('visible')
  await settle()
  assert.equal(locks.length, 2)
  assert.equal(held(), 1)
  stop()
  assert.equal(held(), 0)
})

test('断られても続けられ、次に表示されたときにもう一度試す', async () => {
  let calls = 0
  const { doc, stop } = setup(async () => {
    calls += 1
    throw new DOMException('denied', 'NotAllowedError')
  })
  await settle()
  doc.show('visible')
  await settle()
  assert.equal(calls, 2)
  stop()
})

test('対応していない環境では何もしない', () => {
  keepAwake(new FakeDocument() as unknown as Document, undefined)()
})
